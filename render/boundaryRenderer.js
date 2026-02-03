/**
 * Boundary Rendering
 *
 * Extracts and renders region boundaries
 */

import { traceContour, douglasPeucker } from '../engine/advancedSegmentation.js';

/**
 * Extract region boundaries
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array} regions - Region data
 * @param {number} simplificationEpsilon - Epsilon value
 * @returns {Map} Region contours
 */
export function extractRegionContours(labels, width, height, regions, simplificationEpsilon = 1.0) {
  const contours = new Map();

  for (const region of regions) {
    if (!region || region.size === 0) continue;

    // Extract raw contour
    const rawContour = traceContour(labels, width, height, region.id);

    if (rawContour.length < 3) continue;

    // Simplify using Douglas-Peucker
    const simplified = douglasPeucker(rawContour, simplificationEpsilon);

    contours.set(region.id, simplified);
  }

  return contours;
}

/**
 * Extract boundaries between regions as line segments
 * This is more efficient than full contour extraction for simple edge rendering
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @returns {Array<{x1: number, y1: number, x2: number, y2: number}>} Edge segments
 */
export function extractBoundarySegments(labels, width, height) {
  const segments = [];
  const segmentSet = new Set(); // Avoid duplicates

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];

      // Check right edge
      if (x < width - 1) {
        const rightLabel = labels[idx + 1];
        if (rightLabel !== label) {
          const key = `V${x + 1},${y}-${y + 1}`;
          if (!segmentSet.has(key)) {
            segments.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
            segmentSet.add(key);
          }
        }
      }

      // Check bottom edge
      if (y < height - 1) {
        const bottomLabel = labels[idx + width];
        if (bottomLabel !== label) {
          const key = `H${x},${y + 1}-${x + 1}`;
          if (!segmentSet.has(key)) {
            segments.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
            segmentSet.add(key);
          }
        }
      }
    }
  }

  return segments;
}

/**
 * Thin boundaries for cleaner edges
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @returns {Uint32Array} Edge mask
 */
export function morphologicalThinning(labels, width, height) {
  const edges = new Uint8Array(width * height);

  // First pass: detect all edges
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];

      let isEdge = false;

      if (x > 0 && labels[idx - 1] !== label) isEdge = true;
      if (x < width - 1 && labels[idx + 1] !== label) isEdge = true;
      if (y > 0 && labels[idx - width] !== label) isEdge = true;
      if (y < height - 1 && labels[idx + width] !== label) isEdge = true;

      edges[idx] = isEdge ? 255 : 0;
    }
  }

  // Thinning iterations (Zhang-Suen algorithm variant)
  let changed = true;
  let iterations = 0;
  const maxIterations = 3; // Limited for performance

  while (changed && iterations < maxIterations) {
    changed = false;
    const toRemove = [];

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;

        if (edges[idx] === 0) continue;

        // Get 8-connected neighbors
        const p2 = edges[idx - width];
        const p3 = edges[idx - width + 1];
        const p4 = edges[idx + 1];
        const p5 = edges[idx + width + 1];
        const p6 = edges[idx + width];
        const p7 = edges[idx + width - 1];
        const p8 = edges[idx - 1];
        const p9 = edges[idx - width - 1];

        // Count white neighbors
        const neighbors = (p2 > 0 ? 1 : 0) + (p3 > 0 ? 1 : 0) + (p4 > 0 ? 1 : 0) + (p5 > 0 ? 1 : 0) +
                         (p6 > 0 ? 1 : 0) + (p7 > 0 ? 1 : 0) + (p8 > 0 ? 1 : 0) + (p9 > 0 ? 1 : 0);

        // Thinning condition: not an endpoint, not a junction
        if (neighbors >= 2 && neighbors <= 6) {
          // Count 0->1 transitions
          const transitions =
            (p2 === 0 && p3 > 0 ? 1 : 0) + (p3 === 0 && p4 > 0 ? 1 : 0) +
            (p4 === 0 && p5 > 0 ? 1 : 0) + (p5 === 0 && p6 > 0 ? 1 : 0) +
            (p6 === 0 && p7 > 0 ? 1 : 0) + (p7 === 0 && p8 > 0 ? 1 : 0) +
            (p8 === 0 && p9 > 0 ? 1 : 0) + (p9 === 0 && p2 > 0 ? 1 : 0);

          if (transitions === 1) {
            // Additional conditions for removal
            if ((p2 === 0 || p4 === 0 || p6 === 0) && (p4 === 0 || p6 === 0 || p8 === 0)) {
              toRemove.push(idx);
              changed = true;
            }
          }
        }
      }
    }

    // Apply removals
    for (const idx of toRemove) {
      edges[idx] = 0;
    }

    iterations++;
  }

  return edges;
}

/**
 * Render boundaries with anti-aliasing and stroke width control
 *
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Object} options - Rendering options
 */
export function renderBoundariesEnhanced(ctx, labels, width, height, options = {}) {
  const {
    strokeWidth = 2.5,
    strokeColor = '#000000',
    antiAlias = true,
    useThinning = true,
    useSegments = true, // Use segment-based rendering (faster, cleaner)
    printMode = false
  } = options;

  // Adjust stroke width for print mode
  const actualStrokeWidth = printMode ? Math.max(strokeWidth, 3) : strokeWidth;

  // Enable anti-aliasing
  if (antiAlias) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  // Set line rendering properties
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = actualStrokeWidth;
  ctx.lineCap = 'round'; // Smooth line ends
  ctx.lineJoin = 'round'; // Smooth corners

  if (useSegments) {
    // Segment-based rendering (faster and cleaner)
    const segments = extractBoundarySegments(labels, width, height);

    ctx.beginPath();

    for (const seg of segments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }

    ctx.stroke();
  } else if (useThinning) {
    // Thinned edge rendering
    const edges = morphologicalThinning(labels, width, height);

    // Render thinned edges
    const imageData = ctx.createImageData(width, height);
    const data = imageData.data;

    for (let i = 0; i < edges.length; i++) {
      if (edges[i] > 0) {
        const pixelIdx = i * 4;
        data[pixelIdx] = 0;     // R
        data[pixelIdx + 1] = 0; // G
        data[pixelIdx + 2] = 0; // B
        data[pixelIdx + 3] = 255; // A
      }
    }

    ctx.putImageData(imageData, 0, 0);

    // Apply additional stroke for thickness
    if (actualStrokeWidth > 1) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = `blur(${actualStrokeWidth * 0.3}px)`;
      ctx.drawImage(ctx.canvas, 0, 0);
      ctx.filter = 'none';
    }
  } else {
    // Standard pixel-adjacency edge detection (fallback)
    const imageData = ctx.createImageData(width, height);
    const data = imageData.data;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const label = labels[idx];

        let isEdge = false;

        if (x > 0 && labels[idx - 1] !== label) isEdge = true;
        if (x < width - 1 && labels[idx + 1] !== label) isEdge = true;
        if (y > 0 && labels[idx - width] !== label) isEdge = true;
        if (y < height - 1 && labels[idx + width] !== label) isEdge = true;

        const pixelIdx = idx * 4;
        if (isEdge) {
          data[pixelIdx] = 0;
          data[pixelIdx + 1] = 0;
          data[pixelIdx + 2] = 0;
          data[pixelIdx + 3] = 255;
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }
}

/**
 * Render contour-based boundaries (for SVG export or high-quality rendering)
 *
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array} regions - Region statistics
 * @param {Object} options - Rendering options
 */
export function renderContoursEnhanced(ctx, labels, width, height, regions, options = {}) {
  const {
    strokeWidth = 2.5,
    strokeColor = '#000000',
    simplificationEpsilon = 1.0,
    fillRegions = false,
    antiAlias = true,
    printMode = false
  } = options;

  // Extract and simplify contours
  const contours = extractRegionContours(labels, width, height, regions, simplificationEpsilon);

  // Adjust stroke width for print mode
  const actualStrokeWidth = printMode ? Math.max(strokeWidth, 3) : strokeWidth;

  // Enable anti-aliasing
  if (antiAlias) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  // Set rendering properties
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = actualStrokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Render each contour
  for (const [regionId, contour] of contours) {
    if (contour.length < 2) continue;

    ctx.beginPath();
    ctx.moveTo(contour[0].x, contour[0].y);

    for (let i = 1; i < contour.length; i++) {
      ctx.lineTo(contour[i].x, contour[i].y);
    }

    // Close the path
    ctx.closePath();

    if (fillRegions) {
      ctx.fill();
    }

    ctx.stroke();
  }
}

/**
 * Export contours for SVG generation
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array} regions - Region statistics
 * @param {number} simplificationEpsilon - Simplification tolerance
 * @returns {Map<number, Array<{x: number, y: number}>>} Simplified contours
 */
export function exportContoursForSVG(labels, width, height, regions, simplificationEpsilon = 1.5) {
  return extractRegionContours(labels, width, height, regions, simplificationEpsilon);
}
