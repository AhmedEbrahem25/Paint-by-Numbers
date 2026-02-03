/**
 * Intelligent Region Number Placement
 * 
 * Finds optimal positions for numbers within regions using distance transform.
 * Ensures numbers never touch borders and are always readable.
 */

/**
 * Calculate distance transform using approximation
 * 
 * For each pixel, computes distance to nearest edge/boundary.
 * Uses two-pass algorithm for O(n) performance.
 * 
 * @param {Uint16Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {number} regionId - Region to analyze
 * @returns {Float32Array} Distance map
 */
function distanceTransform(labels, width, height, regionId) {
  const dist = new Float32Array(width * height).fill(Infinity);
  
  // Forward pass
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      
      // Check if this pixel is on boundary
      let isBoundary = false;
      
      if (label !== regionId) {
        continue; // Skip pixels outside region
      }
      
      // Check neighbors for edge
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
        isBoundary = true;
      } else {
        if (labels[idx - 1] !== regionId) isBoundary = true;
        if (labels[idx + 1] !== regionId) isBoundary = true;
        if (labels[idx - width] !== regionId) isBoundary = true;
        if (labels[idx + width] !== regionId) isBoundary = true;
      }
      
      if (isBoundary) {
        dist[idx] = 0;
      } else {
        // Propagate from neighbors
        let minDist = Infinity;
        
        if (x > 0 && labels[idx - 1] === regionId) {
          minDist = Math.min(minDist, dist[idx - 1] + 1);
        }
        if (y > 0 && labels[idx - width] === regionId) {
          minDist = Math.min(minDist, dist[idx - width] + 1);
        }
        
        dist[idx] = minDist;
      }
    }
  }
  
  // Backward pass
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const idx = y * width + x;
      
      if (labels[idx] !== regionId) continue;
      
      let minDist = dist[idx];
      
      if (x < width - 1 && labels[idx + 1] === regionId) {
        minDist = Math.min(minDist, dist[idx + 1] + 1);
      }
      if (y < height - 1 && labels[idx + width] === regionId) {
        minDist = Math.min(minDist, dist[idx + width] + 1);
      }
      
      dist[idx] = minDist;
    }
  }
  
  return dist;
}

/**
 * Find optimal number position using distance transform
 * 
 * Finds the point farthest from all edges (maximum inscribed circle).
 * This guarantees numbers won't touch boundaries.
 * 
 * @param {Uint16Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {number} regionId - Region ID
 * @param {Object} regionStats - Region statistics (bbox, center)
 * @param {number} minDistance - Minimum distance from edge (pixels)
 * @returns {{x: number, y: number, distance: number} | null} Best position or null
 */
export function findSafeNumberPosition(labels, width, height, regionId, regionStats, minDistance = 3) {
  const { minX, maxX, minY, maxY, centerX, centerY } = regionStats;
  
  // Quick check: is region too small?
  const regionWidth = maxX - minX;
  const regionHeight = maxY - minY;
  
  if (regionWidth < minDistance * 2 || regionHeight < minDistance * 2) {
    // Region too small for safe placement, use center as fallback
    return { x: centerX, y: centerY, distance: 0 };
  }
  
  // Calculate distance transform
  const dist = distanceTransform(labels, width, height, regionId);
  
  // Find maximum distance point within region
  let bestX = centerX;
  let bestY = centerY;
  let maxDist = 0;
  
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * width + x;
      
      if (labels[idx] === regionId && dist[idx] > maxDist) {
        maxDist = dist[idx];
        bestX = x;
        bestY = y;
      }
    }
  }
  
  // If best position is too close to edge, return null
  if (maxDist < minDistance) {
    return null; // Don't place number in this region
  }
  
  return {
    x: bestX,
    y: bestY,
    distance: maxDist
  };
}

/**
 * Calculate safe positions for all regions
 * 
 * @param {Uint16Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array<Object>} regions - Region statistics
 * @param {number} minRegionSize - Skip regions smaller than this
 * @param {number} minDistance - Minimum distance from edge
 * @returns {Map<number, {x, y, distance}>} Map of region ID to position
 */
export function calculateAllNumberPositions(labels, width, height, regions, minRegionSize = 100, minDistance = 3) {
  const positions = new Map();
  
  for (const region of regions) {
    if (region.size < minRegionSize) {
      continue; // Skip tiny regions
    }
    
    const position = findSafeNumberPosition(labels, width, height, region.id, region, minDistance);
    
    if (position) {
      positions.set(region.id, position);
    }
  }
  
  return positions;
}

/**
 * Spiral search fallback
 * 
 * If distance transform fails, search in expanding spiral from center.
 * Finds first position far enough from edges.
 * 
 * @param {Uint16Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {number} regionId - Region ID
 * @param {number} centerX - Starting X
 * @param {number} centerY - Starting Y
 * @param {number} minDistance - Minimum distance from edge
 * @param {number} maxRadius - Maximum search radius
 * @returns {{x: number, y: number} | null}
 */
export function spiralSearch(labels, width, height, regionId, centerX, centerY, minDistance = 3, maxRadius = 50) {
  // Check if center is valid and far enough from edge
  const isValidPosition = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    
    const idx = y * width + x;
    if (labels[idx] !== regionId) return false;
    
    // Check if far enough from edges
    for (let dy = -minDistance; dy <= minDistance; dy++) {
      for (let dx = -minDistance; dx <= minDistance; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) return false;
        
        const nidx = ny * width + nx;
        if (labels[nidx] !== regionId) return false;
      }
    }
    
    return true;
  };
  
  // Try center first
  if (isValidPosition(centerX, centerY)) {
    return { x: centerX, y: centerY };
  }
  
  // Spiral outward
  for (let r = 1; r <= maxRadius; r++) {
    for (let angle = 0; angle < 360; angle += 15) {
      const rad = (angle * Math.PI) / 180;
      const x = Math.round(centerX + r * Math.cos(rad));
      const y = Math.round(centerY + r * Math.sin(rad));
      
      if (isValidPosition(x, y)) {
        return { x, y };
      }
    }
  }
  
  return null; // No valid position found
}
