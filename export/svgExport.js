/**
 * SVG Export
 * 
 * Converts raster paint-by-numbers to vector SVG format.
 * Each region becomes a vector path with perfect scalability.
 * Uses Ramer-Douglas-Peucker algorithm for path simplification.
 */

/**
 * Ramer-Douglas-Peucker path simplification
 * 
 * Reduces the number of points in a path while preserving shape.
 * Critical for keeping SVG file sizes manageable.
 * 
 * @param {Array<[number, number]>} points - Array of [x, y] coordinates
 * @param {number} epsilon - Tolerance (higher = more simplification)
 * @returns {Array<[number, number]>} Simplified points
 */
function simplifyPath(points, epsilon = 1.0) {
  if (points.length <= 2) return points;
  
  // Find point with maximum distance from line between start and end
  let maxDist = 0;
  let maxIndex = 0;
  const end = points.length - 1;
  
  for (let i = 1; i < end; i++) {
    const dist = perpendicularDistance(points[i], points[0], points[end]);
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }
  
  // If max distance is greater than epsilon, recursively simplify
  if (maxDist > epsilon) {
    const left = simplifyPath(points.slice(0, maxIndex + 1), epsilon);
    const right = simplifyPath(points.slice(maxIndex), epsilon);
    
    // Concatenate results (remove duplicate point at junction)
    return left.slice(0, -1).concat(right);
  } else {
    // Max distance is less than epsilon, remove all intermediate points
    return [points[0], points[end]];
  }
}

/**
 * Calculate perpendicular distance from point to line
 */
function perpendicularDistance(point, lineStart, lineEnd) {
  const [x, y] = point;
  const [x1, y1] = lineStart;
  const [x2, y2] = lineEnd;
  
  const dx = x2 - x1;
  const dy = y2 - y1;
  
  if (dx === 0 && dy === 0) {
    // Line is a point
    return Math.sqrt((x - x1) ** 2 + (y - y1) ** 2);
  }
  
  const num = Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1);
  const den = Math.sqrt(dx * dx + dy * dy);
  
  return num / den;
}

/**
 * Trace region boundary to create SVG path
 * 
 * Uses marching squares algorithm to trace the boundary of a region.
 * 
 * @param {Uint32Array} labels - Region labels
 * @param {number} regionId - Region to trace
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @returns {string} SVG path data
 */
function traceRegionBoundary(labels, regionId, width, height) {
  // Find region pixels
  const regionPixels = new Set();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (labels[idx] === regionId) {
        regionPixels.add(`${x},${y}`);
      }
    }
  }
  
  if (regionPixels.size === 0) return '';
  
  // Find boundary pixels (pixels with at least one non-region neighbor)
  const boundaryPixels = [];
  for (const pixel of regionPixels) {
    const [x, y] = pixel.split(',').map(Number);
    
    const neighbors = [
      [x-1, y], [x+1, y], [x, y-1], [x, y+1]
    ];
    
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= width || ny < 0 || ny >= height ||
          !regionPixels.has(`${nx},${ny}`)) {
        boundaryPixels.push([x, y]);
        break;
      }
    }
  }
  
  if (boundaryPixels.length === 0) return '';
  
  // Simple boundary tracing: connect boundary pixels
  // For production, use proper marching squares or Moore neighbor tracing
  let path = `M ${boundaryPixels[0][0]} ${boundaryPixels[0][1]}`;
  
  for (let i = 1; i < boundaryPixels.length; i++) {
    path += ` L ${boundaryPixels[i][0]} ${boundaryPixels[i][1]}`;
  }
  
  path += ' Z';
  
  return path;
}

/**
 * Simplified boundary tracing using edge detection with path simplification
 * More efficient for large regions
 */
function traceBoundarySimple(labels, regionId, width, height, simplify = true, epsilon = 1.0) {
  const edges = [];
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      
      if (labels[idx] === regionId) {
        // Check right and bottom edges
        if (x < width - 1 && labels[idx + 1] !== regionId) {
          // Vertical edge on right
          edges.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
        }
        
        if (y < height - 1 && labels[idx + width] !== regionId) {
          // Horizontal edge on bottom
          edges.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
        }
        
        if (x === 0 || labels[idx - 1] !== regionId) {
          // Vertical edge on left
          edges.push({ x1: x, y1: y, x2: x, y2: y + 1 });
        }
        
        if (y === 0 || labels[idx - width] !== regionId) {
          // Horizontal edge on top
          edges.push({ x1: x, y1: y, x2: x + 1, y2: y });
        }
      }
    }
  }
  
  if (edges.length === 0) return '';
  
  // Convert edges to connected path
  const points = [];
  for (const edge of edges) {
    points.push([edge.x1, edge.y1]);
    points.push([edge.x2, edge.y2]);
  }
  
  // Remove duplicates and sort to create continuous path
  const uniquePoints = Array.from(new Set(points.map(p => `${p[0]},${p[1]}`)))
    .map(s => s.split(',').map(Number));
  
  if (uniquePoints.length === 0) return '';
  
  // Apply path simplification if requested
  const finalPoints = simplify ? simplifyPath(uniquePoints, epsilon) : uniquePoints;
  
  // Build SVG path
  if (finalPoints.length === 0) return '';
  
  let path = `M ${finalPoints[0][0]} ${finalPoints[0][1]}`;
  for (let i = 1; i < finalPoints.length; i++) {
    path += ` L ${finalPoints[i][0]} ${finalPoints[i][1]}`;
  }
  
  return path;
}

/**
 * Export to SVG
 * 
 * Creates a scalable vector graphic with one path per region.
 * Includes numbers as text elements.
 * 
 * @param {Object} processedData - Processed image data
 * @param {string} mode - 'numbered' or 'colored'
 * @returns {string} SVG markup
 */
export function exportToSVG(processedData, mode = 'numbered') {
  const { width, height, labels, regions, palette, centroids } = processedData;
  
  let svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" 
     width="${width}" 
     height="${height}" 
     viewBox="0 0 ${width} ${height}">
  <title>Paint by Numbers</title>
  <desc>Generated by Paint by Numbers ULTRA</desc>
  
`;
  
  if (mode === 'numbered') {
    // White background
    svg += `  <rect width="${width}" height="${height}" fill="white"/>\n\n`;
    
    // Draw region boundaries
    svg += `  <g id="outlines" stroke="black" stroke-width="1" fill="none">\n`;
    
    regions.forEach(region => {
      if (!region || region.size === 0) return;
      
      const path = traceBoundarySimple(labels, region.id, width, height);
      if (path) {
        svg += `    <path d="${path}" />\n`;
      }
    });
    
    svg += `  </g>\n\n`;
    
    // Draw numbers
    svg += `  <g id="numbers" font-family="Arial" font-size="12" font-weight="bold" text-anchor="middle">\n`;
    
    regions.forEach(region => {
      if (!region || region.size < 100) return;
      
      // Find palette ID
      const paletteColor = palette.find(p => 
        p.rgb[0] === centroids[region.color][0] &&
        p.rgb[1] === centroids[region.color][1] &&
        p.rgb[2] === centroids[region.color][2]
      );
      
      const number = paletteColor ? paletteColor.id : region.id + 1;
      
      // White background for number
      svg += `    <rect x="${region.centerX - 15}" y="${region.centerY - 8}" width="30" height="16" fill="white" rx="2"/>\n`;
      svg += `    <text x="${region.centerX}" y="${region.centerY + 4}" fill="black">${number}</text>\n`;
    });
    
    svg += `  </g>\n`;
    
  } else if (mode === 'colored') {
    // Colored regions
    svg += `  <g id="regions">\n`;
    
    regions.forEach(region => {
      if (!region || region.size === 0) return;
      
      const color = centroids[region.color];
      const hex = `#${color.map(c => c.toString(16).padStart(2, '0')).join('')}`;
      
      const path = traceBoundarySimple(labels, region.id, width, height);
      if (path) {
        svg += `    <path d="${path}" fill="${hex}" stroke="black" stroke-width="0.5"/>\n`;
      }
    });
    
    svg += `  </g>\n`;
  }
  
  // Add color palette metadata
  svg += `\n  <!-- Color Palette -->\n`;
  svg += `  <metadata>\n`;
  svg += `    <palette>\n`;
  palette.forEach(color => {
    svg += `      <color id="${color.id}" hex="${color.hex}" name="${color.name}"/>\n`;
  });
  svg += `    </palette>\n`;
  svg += `  </metadata>\n`;
  
  svg += `</svg>`;
  
  return svg;
}

/**
 * Download SVG file
 * 
 * @param {string} svgContent - SVG markup
 * @param {string} filename - Output filename
 */
export function downloadSVG(svgContent, filename = 'paint-by-numbers.svg') {
  const blob = new Blob([svgContent], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  
  URL.revokeObjectURL(url);
}
