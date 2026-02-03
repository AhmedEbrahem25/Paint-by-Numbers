/**
 * Canvas Renderers
 *
 * Produces different views of the paint-by-numbers artwork.
 * All renderers optimize for large canvases and avoid blocking.
 */

import { calculateAllNumberPositions, spiralSearch } from '../engine/numberPlacement.js';
import { renderBoundariesEnhanced } from './boundaryRenderer.js';

/**
 * Render numbered canvas view
 * 
 * White background with black outlines and numbers for each region.
 * Numbers are intelligently positioned using distance transform to avoid
 * collisions with borders.
 * 
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Object} processedData - Processed image data
 * @param {Object} options - Rendering options
 */
export function renderNumberedView(ctx, processedData, options = {}) {
  const {
    width,
    height,
    labels,
    regions,
    palette
  } = processedData;

  const {
    lineWidth = 2.5,
    fontSize = 14,
    numberBackground = true,
    minRegionSizeForNumber = 100,
    minDistanceFromEdge = 3,
    printSafe = true
  } = options;
  
  ctx.canvas.width = width;
  ctx.canvas.height = height;

  // White background
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);

  // Draw boundaries using enhanced rendering
  renderBoundariesEnhanced(ctx, labels, width, height, {
    strokeWidth: lineWidth,
    strokeColor: '#000000',
    antiAlias: true,
    useSegments: true, // Use fast segment-based rendering
    printMode: printSafe
  });
  
  // Calculate safe number positions using distance transform
  const numberPositions = calculateAllNumberPositions(
    labels,
    width,
    height,
    regions,
    minRegionSizeForNumber,
    minDistanceFromEdge
  );
  
  // Draw numbers
  ctx.font = `bold ${fontSize}px Arial`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  regions.forEach(region => {
    if (!region || region.size < minRegionSizeForNumber) return;
    
    // Get safe position
    let position = numberPositions.get(region.id);
    
    // Fallback to spiral search if distance transform didn't find position
    if (!position) {
      position = spiralSearch(
        labels,
        width,
        height,
        region.id,
        region.centerX,
        region.centerY,
        minDistanceFromEdge
      );
    }
    
    // Skip if no valid position found
    if (!position) return;
    
    // Find palette ID for this region's color
    const paletteColor = palette.find(p => {
      const idx = regions.findIndex(r => r === region);
      return p.rgb && processedData.centroids[region.color] &&
             p.rgb[0] === processedData.centroids[region.color][0] &&
             p.rgb[1] === processedData.centroids[region.color][1] &&
             p.rgb[2] === processedData.centroids[region.color][2];
    });
    
    const number = paletteColor ? paletteColor.id : region.id + 1;
    const text = number.toString();
    
    const x = position.x;
    const y = position.y;
    
    if (numberBackground) {
      // White background rectangle
      const metrics = ctx.measureText(text);
      const padding = 3;
      const bgWidth = metrics.width + padding * 2;
      const bgHeight = fontSize + padding * 2;
      
      ctx.fillStyle = 'white';
      ctx.fillRect(
        x - bgWidth / 2,
        y - bgHeight / 2,
        bgWidth,
        bgHeight
      );
    }
    
    // Black text
    ctx.fillStyle = 'black';
    ctx.fillText(text, x, y);
  });
}

/**
 * Render colored canvas view
 * 
 * Shows the final colored artwork without numbers.
 * 
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Object} processedData - Processed image data
 */
export function renderColoredView(ctx, processedData) {
  const {
    width,
    height,
    labels,
    centroids
  } = processedData;

  if (!width || !height || !labels || !centroids) {
    throw new Error('Invalid processed data for colored view');
  }

  ctx.canvas.width = width;
  ctx.canvas.height = height;

  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      const color = centroids[label];

      const pixelIdx = idx * 4;

      // Safety check for undefined color
      if (color && color.length >= 3) {
        data[pixelIdx] = color[0];
        data[pixelIdx + 1] = color[1];
        data[pixelIdx + 2] = color[2];
        data[pixelIdx + 3] = 255;
      } else {
        // Fallback to gray if color not found
        data[pixelIdx] = 128;
        data[pixelIdx + 1] = 128;
        data[pixelIdx + 2] = 128;
        data[pixelIdx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Render with colored regions and black outlines
 *
 * Hybrid view showing colors with clear boundaries.
 *
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Object} processedData - Processed image data
 * @param {number} lineWidth - Outline width
 */
export function renderColoredWithOutlines(ctx, processedData, lineWidth = 1) {
  const { width, height, labels, centroids } = processedData;

  if (!width || !height || !labels || !centroids) {
    throw new Error('Invalid processed data for outlined view');
  }

  ctx.canvas.width = width;
  ctx.canvas.height = height;

  // First, render the colored regions
  const imageData = ctx.createImageData(width, height);
  const data = imageData.data;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      const color = centroids[label];

      const pixelIdx = idx * 4;

      // Safety check for undefined color
      if (color && color.length >= 3) {
        data[pixelIdx] = color[0];
        data[pixelIdx + 1] = color[1];
        data[pixelIdx + 2] = color[2];
        data[pixelIdx + 3] = 255;
      } else {
        // Fallback to gray if color not found
        data[pixelIdx] = 128;
        data[pixelIdx + 1] = 128;
        data[pixelIdx + 2] = 128;
        data[pixelIdx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  // Then, draw enhanced boundaries on top
  renderBoundariesEnhanced(ctx, labels, width, height, {
    strokeWidth: Math.max(lineWidth, 1.5),
    strokeColor: '#000000',
    antiAlias: true,
    useSegments: true,
    printMode: false
  });
}

/**
 * Highlight a specific region
 * 
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Object} processedData - Processed image data
 * @param {number} regionId - Region to highlight
 * @param {string} color - Highlight color
 */
export function highlightRegion(ctx, processedData, regionId, color = 'rgba(0, 255, 0, 0.5)') {
  const { width, height, labels } = processedData;
  
  ctx.fillStyle = color;
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      
      if (labels[idx] === regionId) {
        // Check if edge
        let isEdge = false;
        if (x > 0 && labels[idx - 1] !== regionId) isEdge = true;
        if (x < width - 1 && labels[idx + 1] !== regionId) isEdge = true;
        if (y > 0 && labels[idx - width] !== regionId) isEdge = true;
        if (y < height - 1 && labels[idx + width] !== regionId) isEdge = true;
        
        if (isEdge) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
}
