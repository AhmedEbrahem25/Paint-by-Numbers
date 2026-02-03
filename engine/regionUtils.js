/**
 * Region Utilities
 *
 * Functions for managing regions: renumbering, removing unused colors,
 * splitting, merging, and regional processing.
 */

import { deltaE2000 } from './colorScience.js';

/**
 * Renumber all regions sequentially starting from 0
 * Removes gaps in region IDs and updates all related data structures
 *
 * @param {Object} processedData - The processed image data
 * @returns {Object} Updated processed data with sequential region IDs
 */
export function renumberRegions(processedData) {
  const { labels, width, height, regions, centroids, palette, assignments } = processedData;

  // Find all unique labels currently in use
  const usedLabels = new Set();
  for (let i = 0; i < labels.length; i++) {
    usedLabels.add(labels[i]);
  }

  // Create mapping from old label to new sequential label
  const labelMapping = new Map();
  let newLabel = 0;

  // Sort used labels for consistent ordering
  const sortedLabels = Array.from(usedLabels).sort((a, b) => a - b);
  for (const oldLabel of sortedLabels) {
    labelMapping.set(oldLabel, newLabel);
    newLabel++;
  }

  // Create new labels array with remapped values
  const newLabels = new Uint32Array(labels.length);
  for (let i = 0; i < labels.length; i++) {
    newLabels[i] = labelMapping.get(labels[i]);
  }

  // Rebuild regions array with new IDs
  const newRegions = [];
  for (const [oldLabel, newLabelId] of labelMapping) {
    const oldRegion = regions.find(r => r && r.id === oldLabel);
    if (oldRegion) {
      newRegions[newLabelId] = {
        ...oldRegion,
        id: newLabelId
      };
    }
  }

  // Update palette with new region references
  const newPalette = palette.map((color, idx) => ({
    ...color,
    id: idx + 1 // Palette IDs are 1-indexed for display
  }));

  return {
    ...processedData,
    labels: newLabels,
    regions: newRegions,
    palette: newPalette,
    numRegions: newRegions.filter(r => r && r.size > 0).length
  };
}

/**
 * Remove unused colors from the palette
 * Colors not used by any region are removed
 *
 * @param {Object} processedData - The processed image data
 * @returns {Object} Updated processed data with cleaned palette
 */
export function removeUnusedColors(processedData) {
  const { labels, regions, centroids, palette, assignments } = processedData;

  // Find all color indices actually used
  const usedColorIndices = new Set();
  for (const region of regions) {
    if (region && region.color !== undefined) {
      usedColorIndices.add(region.color);
    }
  }

  // Also check assignments directly
  for (let i = 0; i < assignments.length; i++) {
    usedColorIndices.add(assignments[i]);
  }

  // Create mapping from old color index to new index
  const colorMapping = new Map();
  let newColorIdx = 0;

  const sortedColorIndices = Array.from(usedColorIndices).sort((a, b) => a - b);
  for (const oldIdx of sortedColorIndices) {
    colorMapping.set(oldIdx, newColorIdx);
    newColorIdx++;
  }

  // Rebuild centroids with only used colors
  const newCentroids = [];
  for (const [oldIdx, newIdx] of colorMapping) {
    if (centroids[oldIdx]) {
      newCentroids[newIdx] = centroids[oldIdx];
    }
  }

  // Update assignments with new color indices
  const newAssignments = new Uint16Array(assignments.length);
  for (let i = 0; i < assignments.length; i++) {
    const oldColorIdx = assignments[i];
    newAssignments[i] = colorMapping.has(oldColorIdx) ? colorMapping.get(oldColorIdx) : 0;
  }

  // Update regions with new color references
  const newRegions = regions.map(region => {
    if (!region) return region;
    return {
      ...region,
      color: colorMapping.has(region.color) ? colorMapping.get(region.color) : 0
    };
  });

  // Rebuild palette
  const newPalette = [];
  for (const [oldIdx, newIdx] of colorMapping) {
    const oldPaletteEntry = palette.find(p =>
      p.rgb && centroids[oldIdx] &&
      p.rgb[0] === centroids[oldIdx][0] &&
      p.rgb[1] === centroids[oldIdx][1] &&
      p.rgb[2] === centroids[oldIdx][2]
    );

    if (oldPaletteEntry) {
      newPalette[newIdx] = {
        ...oldPaletteEntry,
        id: newIdx + 1
      };
    } else if (newCentroids[newIdx]) {
      // Create new palette entry
      const [r, g, b] = newCentroids[newIdx];
      newPalette[newIdx] = {
        id: newIdx + 1,
        rgb: [r, g, b],
        hex: '#' + [r, g, b].map(c => Math.round(c).toString(16).padStart(2, '0')).join(''),
        name: getColorName([r, g, b])
      };
    }
  }

  return {
    ...processedData,
    centroids: newCentroids,
    assignments: newAssignments,
    regions: newRegions,
    palette: newPalette.filter(p => p) // Remove undefined entries
  };
}

/**
 * Split a region along a path
 *
 * @param {Object} processedData - The processed image data
 * @param {number} regionId - Region to split
 * @param {Array<{x: number, y: number}>} path - Array of points defining the split line
 * @returns {Object} Updated processed data with split regions
 */
export function splitRegion(processedData, regionId, path) {
  const { labels, width, height, regions, centroids, assignments } = processedData;

  if (path.length < 2) {
    return processedData; // Need at least 2 points
  }

  // Create a mask for pixels on one side of the split line
  const splitMask = new Uint8Array(width * height);

  // Rasterize the split line using Bresenham's algorithm
  const linePixels = new Set();
  for (let i = 0; i < path.length - 1; i++) {
    const pixels = bresenhamLine(
      Math.floor(path[i].x), Math.floor(path[i].y),
      Math.floor(path[i + 1].x), Math.floor(path[i + 1].y)
    );
    pixels.forEach(p => linePixels.add(`${p.x},${p.y}`));
  }

  // Mark line pixels
  for (const pixel of linePixels) {
    const [x, y] = pixel.split(',').map(Number);
    if (x >= 0 && x < width && y >= 0 && y < height) {
      const idx = y * width + x;
      splitMask[idx] = 2; // Line marker
    }
  }

  // Find region bounding box
  const region = regions.find(r => r && r.id === regionId);
  if (!region) return processedData;

  // Flood fill from one side of the line to determine split
  const startPoint = findStartPointForSplit(labels, splitMask, width, height, regionId, path[0]);
  if (startPoint) {
    floodFillSide(splitMask, labels, width, height, regionId, startPoint.x, startPoint.y);
  }

  // Create new labels - pixels marked as 1 become new region
  const newLabels = new Uint32Array(labels);
  const newRegionId = Math.max(...regions.filter(r => r).map(r => r.id)) + 1;

  let newRegionPixelCount = 0;
  for (let i = 0; i < newLabels.length; i++) {
    if (labels[i] === regionId && splitMask[i] === 1) {
      newLabels[i] = newRegionId;
      newRegionPixelCount++;
    }
  }

  // Only create new region if it has pixels
  if (newRegionPixelCount === 0) {
    return processedData;
  }

  // Calculate stats for both regions
  const updatedRegions = calculateRegionStats(newLabels, width, height, assignments);

  return {
    ...processedData,
    labels: newLabels,
    regions: updatedRegions,
    numRegions: updatedRegions.filter(r => r && r.size > 0).length
  };
}

/**
 * Merge multiple regions into one
 *
 * @param {Object} processedData - The processed image data
 * @param {Array<number>} regionIds - Array of region IDs to merge
 * @param {number} targetColorIdx - Color index for merged region (optional)
 * @returns {Object} Updated processed data with merged regions
 */
export function mergeMultipleRegions(processedData, regionIds, targetColorIdx = null) {
  if (regionIds.length < 2) {
    return processedData;
  }

  const { labels, width, height, regions, centroids, assignments } = processedData;

  // Use the first region as the target
  const targetRegionId = regionIds[0];
  const newLabels = new Uint32Array(labels);

  // Merge all regions into target
  for (let i = 0; i < newLabels.length; i++) {
    if (regionIds.includes(newLabels[i])) {
      newLabels[i] = targetRegionId;
    }
  }

  // Update assignments if target color specified
  let newAssignments = assignments;
  if (targetColorIdx !== null) {
    newAssignments = new Uint16Array(assignments);
    for (let i = 0; i < newLabels.length; i++) {
      if (newLabels[i] === targetRegionId) {
        newAssignments[i] = targetColorIdx;
      }
    }
  }

  // Recalculate region stats
  const updatedRegions = calculateRegionStats(newLabels, width, height, newAssignments);

  return {
    ...processedData,
    labels: newLabels,
    assignments: newAssignments,
    regions: updatedRegions,
    numRegions: updatedRegions.filter(r => r && r.size > 0).length
  };
}

/**
 * Create regional processing mask
 * Allows different settings for different areas of the image
 *
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array<{type: string, points: Array, settings: Object}>} selections - Selection regions
 * @returns {Object} Processing mask and settings per pixel
 */
export function createRegionalProcessingMask(width, height, selections) {
  // Initialize with default settings (index 0)
  const mask = new Uint8Array(width * height);
  const settingsMap = [{ smoothing: 3, minRegionSize: 100, colorReduction: 1.0 }]; // Default at index 0

  for (let i = 0; i < selections.length; i++) {
    const selection = selections[i];
    settingsMap.push(selection.settings);
    const settingsIdx = i + 1;

    switch (selection.type) {
      case 'rectangle':
        fillRectangle(mask, width, height, selection.points, settingsIdx);
        break;
      case 'polygon':
      case 'lasso':
        fillPolygon(mask, width, height, selection.points, settingsIdx);
        break;
      case 'circle':
        fillCircle(mask, width, height, selection.points, settingsIdx);
        break;
    }
  }

  return { mask, settingsMap };
}

/**
 * Apply face-aware processing settings
 * Sets different smoothing for face vs non-face regions
 *
 * @param {Object} faceDetection - Face detection result
 * @param {Object} baseSettings - Base processing settings
 * @returns {Object} Settings with face-aware adjustments
 */
export function getFaceAwareSettings(faceDetection, baseSettings) {
  if (!faceDetection || !faceDetection.hasFaces) {
    return baseSettings;
  }

  return {
    ...baseSettings,
    faceSmoothing: 0, // No smoothing for faces
    faceMinRegionSize: Math.floor(baseSettings.minRegionSize * 0.3), // Smaller regions for faces
    backgroundSmoothing: baseSettings.smoothing,
    backgroundMinRegionSize: baseSettings.minRegionSize,
    faceMask: faceDetection.faceMask,
    featureMask: faceDetection.featureMask
  };
}

// Helper functions

function bresenhamLine(x0, y0, x1, y1) {
  const pixels = [];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    pixels.push({ x: x0, y: y0 });

    if (x0 === x1 && y0 === y1) break;

    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }

  return pixels;
}

function findStartPointForSplit(labels, splitMask, width, height, regionId, linePoint) {
  // Find a point in the region that's not on the line
  const searchRadius = 20;

  for (let dy = -searchRadius; dy <= searchRadius; dy++) {
    for (let dx = -searchRadius; dx <= searchRadius; dx++) {
      const x = Math.floor(linePoint.x) + dx;
      const y = Math.floor(linePoint.y) + dy;

      if (x < 0 || x >= width || y < 0 || y >= height) continue;

      const idx = y * width + x;
      if (labels[idx] === regionId && splitMask[idx] !== 2) {
        return { x, y };
      }
    }
  }

  return null;
}

function floodFillSide(splitMask, labels, width, height, regionId, startX, startY) {
  const stack = [{ x: startX, y: startY }];
  const visited = new Set();

  while (stack.length > 0) {
    const { x, y } = stack.pop();
    const key = `${x},${y}`;

    if (visited.has(key)) continue;
    if (x < 0 || x >= width || y < 0 || y >= height) continue;

    const idx = y * width + x;
    if (labels[idx] !== regionId) continue;
    if (splitMask[idx] === 2) continue; // Hit the line

    visited.add(key);
    splitMask[idx] = 1; // Mark as one side

    stack.push({ x: x + 1, y });
    stack.push({ x: x - 1, y });
    stack.push({ x, y: y + 1 });
    stack.push({ x, y: y - 1 });
  }
}

function calculateRegionStats(labels, width, height, assignments) {
  const regionMap = new Map();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];

      if (!regionMap.has(label)) {
        regionMap.set(label, {
          id: label,
          size: 0,
          minX: x,
          maxX: x,
          minY: y,
          maxY: y,
          centerX: 0,
          centerY: 0,
          color: assignments[idx],
          sumX: 0,
          sumY: 0
        });
      }

      const region = regionMap.get(label);
      region.size++;
      region.minX = Math.min(region.minX, x);
      region.maxX = Math.max(region.maxX, x);
      region.minY = Math.min(region.minY, y);
      region.maxY = Math.max(region.maxY, y);
      region.sumX += x;
      region.sumY += y;
    }
  }

  // Calculate centers
  const regions = [];
  for (const [label, region] of regionMap) {
    region.centerX = Math.floor(region.sumX / region.size);
    region.centerY = Math.floor(region.sumY / region.size);
    delete region.sumX;
    delete region.sumY;
    regions[label] = region;
  }

  return regions;
}

function fillRectangle(mask, width, height, points, value) {
  if (points.length < 2) return;

  const minX = Math.max(0, Math.min(points[0].x, points[1].x));
  const maxX = Math.min(width - 1, Math.max(points[0].x, points[1].x));
  const minY = Math.max(0, Math.min(points[0].y, points[1].y));
  const maxY = Math.min(height - 1, Math.max(points[0].y, points[1].y));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      mask[y * width + x] = value;
    }
  }
}

function fillPolygon(mask, width, height, points, value) {
  if (points.length < 3) return;

  // Find bounding box
  let minX = width, maxX = 0, minY = height, maxY = 0;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }

  minX = Math.max(0, Math.floor(minX));
  maxX = Math.min(width - 1, Math.ceil(maxX));
  minY = Math.max(0, Math.floor(minY));
  maxY = Math.min(height - 1, Math.ceil(maxY));

  // Scanline fill using ray casting
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (pointInPolygon(x, y, points)) {
        mask[y * width + x] = value;
      }
    }
  }
}

function fillCircle(mask, width, height, points, value) {
  if (points.length < 2) return;

  const cx = points[0].x;
  const cy = points[0].y;
  const radius = Math.sqrt(
    Math.pow(points[1].x - cx, 2) + Math.pow(points[1].y - cy, 2)
  );

  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius));

  const r2 = radius * radius;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        mask[y * width + x] = value;
      }
    }
  }
}

function pointInPolygon(x, y, polygon) {
  let inside = false;
  const n = polygon.length;

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y;
    const xj = polygon[j].x, yj = polygon[j].y;

    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
      inside = !inside;
    }
  }

  return inside;
}

function getColorName(rgb) {
  const [r, g, b] = rgb;
  const brightness = r * 0.299 + g * 0.587 + b * 0.114;

  if (brightness < 30) return 'Black';
  if (brightness > 240) return 'White';

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const saturation = max === 0 ? 0 : (max - min) / max;

  if (saturation < 0.2) {
    if (brightness < 85) return 'Dark Gray';
    if (brightness < 170) return 'Gray';
    return 'Light Gray';
  }

  if (r >= g && r >= b) {
    if (g > b) return brightness > 200 ? 'Light Yellow' : 'Orange';
    return brightness > 200 ? 'Pink' : 'Red';
  } else if (g >= r && g >= b) {
    if (b > r) return brightness > 200 ? 'Light Cyan' : 'Cyan';
    return brightness > 200 ? 'Light Green' : 'Green';
  } else {
    if (r > g) return brightness > 200 ? 'Light Magenta' : 'Magenta';
    return brightness > 200 ? 'Light Blue' : 'Blue';
  }
}

/**
 * Export region configuration to JSON
 *
 * @param {Object} processedData - The processed image data
 * @returns {Object} Exportable configuration object
 */
export function exportRegionConfig(processedData) {
  const { width, height, regions, palette, centroids, numRegions } = processedData;

  return {
    version: '1.0',
    exportDate: new Date().toISOString(),
    dimensions: { width, height },
    numRegions,
    palette: palette.map(p => ({
      id: p.id,
      name: p.name,
      hex: p.hex,
      rgb: p.rgb
    })),
    regions: regions.filter(r => r).map(r => ({
      id: r.id,
      size: r.size,
      color: r.color,
      bounds: {
        minX: r.minX,
        maxX: r.maxX,
        minY: r.minY,
        maxY: r.maxY
      },
      center: {
        x: r.centerX,
        y: r.centerY
      }
    })),
    centroids: centroids.map((c, idx) => ({
      index: idx,
      rgb: c ? Array.from(c) : null
    })).filter(c => c.rgb)
  };
}

/**
 * Download region configuration as JSON file
 *
 * @param {Object} processedData - The processed image data
 * @param {string} filename - Optional filename
 */
export function downloadRegionConfig(processedData, filename = null) {
  const config = exportRegionConfig(processedData);
  const json = JSON.stringify(config, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename || `region-config-${Date.now()}.json`;
  link.click();

  URL.revokeObjectURL(url);
}

/**
 * Import region configuration from JSON
 * Note: This updates palette and region metadata, not pixel labels
 *
 * @param {Object} processedData - The current processed image data
 * @param {Object} config - The imported configuration
 * @returns {Object} Updated processed data with imported settings
 */
export function importRegionConfig(processedData, config) {
  if (!config || config.version !== '1.0') {
    throw new Error('Invalid or unsupported configuration format');
  }

  // Validate dimensions match
  if (config.dimensions.width !== processedData.width ||
      config.dimensions.height !== processedData.height) {
    throw new Error('Configuration dimensions do not match current image');
  }

  // Update palette with imported colors
  const newPalette = config.palette.map(p => ({
    ...p,
    rgb: p.rgb,
    hex: p.hex
  }));

  // Update centroids
  const newCentroids = [];
  config.centroids.forEach(c => {
    if (c.rgb) {
      newCentroids[c.index] = c.rgb;
    }
  });

  return {
    ...processedData,
    palette: newPalette,
    centroids: newCentroids
  };
}

/**
 * Highlight multiple regions on canvas
 *
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Object} processedData - Processed image data
 * @param {Array<number>} regionIds - Array of region IDs to highlight
 * @param {string} color - Highlight color
 */
export function highlightMultipleRegions(ctx, processedData, regionIds, color = 'rgba(128, 0, 255, 0.4)') {
  const { width, height, labels } = processedData;
  const regionSet = new Set(regionIds);

  ctx.fillStyle = color;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;

      if (regionSet.has(labels[idx])) {
        // Check if edge pixel
        let isEdge = false;
        if (x > 0 && !regionSet.has(labels[idx - 1])) isEdge = true;
        if (x < width - 1 && !regionSet.has(labels[idx + 1])) isEdge = true;
        if (y > 0 && !regionSet.has(labels[idx - width])) isEdge = true;
        if (y < height - 1 && !regionSet.has(labels[idx + width])) isEdge = true;

        // Fill edge pixels with thicker highlight
        if (isEdge) {
          ctx.fillRect(x - 1, y - 1, 3, 3);
        }
      }
    }
  }

  // Also fill interior with lighter color
  ctx.fillStyle = color.replace('0.4', '0.15');
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (regionSet.has(labels[idx])) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

/**
 * Draw selection overlay on canvas
 *
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Object} selection - Selection object with type and points
 * @param {string} color - Selection color
 */
export function drawSelectionOverlay(ctx, selection, color = 'rgba(0, 255, 255, 0.3)') {
  if (!selection || !selection.points || selection.points.length < 1) return;

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color.replace('0.3', '0.8');
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);

  switch (selection.type) {
    case 'rectangle':
      if (selection.points.length >= 2) {
        const [p1, p2] = selection.points;
        const x = Math.min(p1.x, p2.x);
        const y = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x);
        const h = Math.abs(p2.y - p1.y);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      }
      break;

    case 'circle':
      if (selection.points.length >= 2) {
        const [center, edge] = selection.points;
        const radius = Math.sqrt(
          Math.pow(edge.x - center.x, 2) + Math.pow(edge.y - center.y, 2)
        );
        ctx.beginPath();
        ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;

    case 'lasso':
    case 'polygon':
      if (selection.points.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(selection.points[0].x, selection.points[0].y);
        for (let i = 1; i < selection.points.length; i++) {
          ctx.lineTo(selection.points[i].x, selection.points[i].y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      break;
  }

  ctx.restore();
}

/**
 * Draw split line preview on canvas
 *
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Array<{x: number, y: number}>} path - Split path points
 * @param {string} color - Line color
 */
export function drawSplitLinePreview(ctx, path, color = 'rgba(255, 0, 0, 0.8)') {
  if (!path || path.length < 2) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);

  for (let i = 1; i < path.length; i++) {
    ctx.lineTo(path[i].x, path[i].y);
  }

  ctx.stroke();

  // Draw dots at path points
  ctx.fillStyle = 'white';
  path.forEach(point => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}
