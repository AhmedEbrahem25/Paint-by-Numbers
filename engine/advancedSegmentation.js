/**
 * Advanced Image Segmentation
 *
 * Professional-grade algorithms for paint-by-numbers generation:
 * - Adjacency graph construction
 * - Hierarchical region merging (CIEDE2000)
 * - Douglas-Peucker boundary simplification
 * - Adaptive micro-region suppression
 * - Maximal inscribed circle label placement
 */

import { deltaE2000 } from './colorScience.js';

/**
 * Build adjacency graph for regions
 * Maps each region to its neighboring regions
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {number} numRegions - Total number of regions
 * @returns {Map<number, Set<number>>} Adjacency graph
 */
export function buildAdjacencyGraph(labels, width, height, numRegions) {
  const adjacency = new Map();

  // Scan image and record adjacencies (build on-the-fly)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];

      // Ensure this label has a Set
      if (!adjacency.has(label)) {
        adjacency.set(label, new Set());
      }

      // Check right neighbor
      if (x < width - 1) {
        const rightLabel = labels[idx + 1];
        if (rightLabel !== label) {
          if (!adjacency.has(rightLabel)) {
            adjacency.set(rightLabel, new Set());
          }
          adjacency.get(label).add(rightLabel);
          adjacency.get(rightLabel).add(label);
        }
      }

      // Check bottom neighbor
      if (y < height - 1) {
        const bottomLabel = labels[idx + width];
        if (bottomLabel !== label) {
          if (!adjacency.has(bottomLabel)) {
            adjacency.set(bottomLabel, new Set());
          }
          adjacency.get(label).add(bottomLabel);
          adjacency.get(bottomLabel).add(label);
        }
      }
    }
  }

  return adjacency;
}

/**
 * Hierarchical region merging using adjacency graph
 * Merges regions based on perceptual color similarity (CIEDE2000)
 *
 * @param {Uint32Array} labels - Region labels
 * @param {Array} regions - Region statistics
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array} labCentroids - LAB color centroids
 * @param {number} deltaEThreshold - Color difference threshold
 * @returns {Uint32Array} Merged labels
 */
export function hierarchicalRegionMerge(labels, regions, width, height, labCentroids, deltaEThreshold) {
  const mergedLabels = new Uint32Array(labels);
  const numRegions = regions.length;

  // Build initial adjacency graph
  const adjacency = buildAdjacencyGraph(mergedLabels, width, height, numRegions);

  // Create merge candidates (region pairs with color similarity)
  const candidates = [];

  // Iterate over adjacency map entries
  for (const [i, neighbors] of adjacency.entries()) {
    if (!regions[i] || regions[i].size === 0) continue;

    const colorA = labCentroids[regions[i].color];
    if (!colorA) continue;

    // Convert Set to Array for safe iteration
    const neighborArray = Array.from(neighbors);

    for (const j of neighborArray) {
      if (j <= i) continue; // Only process each pair once
      if (!regions[j] || regions[j].size === 0) continue;

      const colorB = labCentroids[regions[j].color];
      if (!colorB) continue;

      try {
        const deltaE = deltaE2000(
          colorA[0], colorA[1], colorA[2],
          colorB[0], colorB[1], colorB[2]
        );

        if (deltaE < deltaEThreshold) {
          candidates.push({
            regionA: i,
            regionB: j,
            deltaE: deltaE,
            priority: deltaE
          });
        }
      } catch (error) {
        // Skip if deltaE calculation fails
        continue;
      }
    }
  }

  // Sort by priority (most similar colors first)
  candidates.sort((a, b) => a.priority - b.priority);

  // Limit merges for performance (max 500 merges)
  const maxMerges = Math.min(candidates.length, 500);

  // Union-Find for tracking merged regions
  const parent = new Uint32Array(numRegions);
  for (let i = 0; i < numRegions; i++) {
    parent[i] = i;
  }

  const find = (x) => {
    let root = x;
    while (parent[root] !== root) {
      root = parent[root];
    }
    // Path compression
    while (parent[x] !== root) {
      const next = parent[x];
      parent[x] = root;
      x = next;
    }
    return root;
  };

  const union = (x, y) => {
    const rootX = find(x);
    const rootY = find(y);
    if (rootX !== rootY) {
      parent[rootY] = rootX;
      return true;
    }
    return false;
  };

  // Merge regions (limited for performance)
  let mergeCount = 0;
  for (let i = 0; i < maxMerges; i++) {
    if (union(candidates[i].regionA, candidates[i].regionB)) {
      mergeCount++;
    }
  }

  // Apply merges to label array
  for (let i = 0; i < mergedLabels.length; i++) {
    mergedLabels[i] = find(mergedLabels[i]);
  }

  return mergedLabels;
}

/**
 * Douglas-Peucker algorithm for contour simplification
 * Simplifies region boundaries while preserving shape
 *
 * @param {Array<{x: number, y: number}>} points - Contour points
 * @param {number} epsilon - Simplification tolerance
 * @returns {Array<{x: number, y: number}>} Simplified contour
 */
export function douglasPeucker(points, epsilon) {
  if (points.length < 3) return points;

  // Find point with maximum distance from line segment
  let maxDist = 0;
  let maxIndex = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const dist = perpendicularDistance(points[i], start, end);
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }

  // If max distance is greater than epsilon, recursively simplify
  if (maxDist > epsilon) {
    const leftPoints = douglasPeucker(points.slice(0, maxIndex + 1), epsilon);
    const rightPoints = douglasPeucker(points.slice(maxIndex), epsilon);

    // Combine results (remove duplicate middle point)
    return leftPoints.slice(0, -1).concat(rightPoints);
  } else {
    // All points between start and end can be removed
    return [start, end];
  }
}

/**
 * Calculate perpendicular distance from point to line segment
 */
function perpendicularDistance(point, lineStart, lineEnd) {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;

  if (dx === 0 && dy === 0) {
    return Math.sqrt(
      Math.pow(point.x - lineStart.x, 2) +
      Math.pow(point.y - lineStart.y, 2)
    );
  }

  const numerator = Math.abs(
    dy * point.x - dx * point.y + lineEnd.x * lineStart.y - lineEnd.y * lineStart.x
  );
  const denominator = Math.sqrt(dx * dx + dy * dy);

  return numerator / denominator;
}

/**
 * Extract region contour using boundary tracing
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {number} regionId - Target region ID
 * @returns {Array<{x: number, y: number}>} Contour points
 */
export function traceContour(labels, width, height, regionId) {
  // Find starting point on boundary
  let startX = -1, startY = -1;

  outerLoop:
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (labels[idx] === regionId) {
        // Check if on boundary
        const isBoundary =
          x === 0 || x === width - 1 || y === 0 || y === height - 1 ||
          labels[idx - 1] !== regionId ||
          labels[idx + 1] !== regionId ||
          labels[idx - width] !== regionId ||
          labels[idx + width] !== regionId;

        if (isBoundary) {
          startX = x;
          startY = y;
          break outerLoop;
        }
      }
    }
  }

  if (startX === -1) return [];

  const contour = [];
  const visited = new Set();

  // Simple boundary following
  let x = startX, y = startY;
  const directions = [
    {dx: 1, dy: 0},   // Right
    {dx: 1, dy: 1},   // Bottom-right
    {dx: 0, dy: 1},   // Bottom
    {dx: -1, dy: 1},  // Bottom-left
    {dx: -1, dy: 0},  // Left
    {dx: -1, dy: -1}, // Top-left
    {dx: 0, dy: -1},  // Top
    {dx: 1, dy: -1}   // Top-right
  ];

  let dir = 0;
  let steps = 0;
  const maxSteps = width * height; // Safety limit

  do {
    contour.push({x, y});
    visited.add(`${x},${y}`);

    // Try to find next boundary point
    let found = false;
    for (let i = 0; i < 8; i++) {
      const checkDir = (dir + i) % 8;
      const nx = x + directions[checkDir].dx;
      const ny = y + directions[checkDir].dy;

      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        const nIdx = ny * width + nx;
        if (labels[nIdx] === regionId) {
          // Check if it's on boundary
          const onBoundary =
            nx === 0 || nx === width - 1 || ny === 0 || ny === height - 1 ||
            (nx > 0 && labels[nIdx - 1] !== regionId) ||
            (nx < width - 1 && labels[nIdx + 1] !== regionId) ||
            (ny > 0 && labels[nIdx - width] !== regionId) ||
            (ny < height - 1 && labels[nIdx + width] !== regionId);

          if (onBoundary) {
            x = nx;
            y = ny;
            dir = checkDir;
            found = true;
            break;
          }
        }
      }
    }

    if (!found) break;
    steps++;

  } while ((x !== startX || y !== startY) && steps < maxSteps);

  return contour;
}

/**
 * Adaptive micro-region removal
 * Uses region size distribution to determine optimal threshold
 *
 * @param {Uint32Array} labels - Region labels
 * @param {Array} regions - Region statistics
 * @param {number} baseMinSize - Base minimum size
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array} labCentroids - LAB color centroids
 * @returns {Uint32Array} Cleaned labels
 */
export function adaptiveMicroRegionRemoval(labels, regions, baseMinSize, width, height, labCentroids) {
  // Calculate region size statistics
  const sizes = regions.filter(r => r && r.size > 0).map(r => r.size);
  if (sizes.length === 0) return new Uint32Array(labels);

  sizes.sort((a, b) => a - b);

  // Calculate adaptive threshold using percentiles
  const p25 = sizes[Math.floor(sizes.length * 0.25)];
  const median = sizes[Math.floor(sizes.length * 0.5)];

  // Adaptive threshold: smaller for uniform images, larger for complex images
  const adaptiveThreshold = Math.max(
    baseMinSize,
    Math.min(p25, median * 0.3)
  );

  const cleaned = new Uint32Array(labels);

  // Find regions to remove
  const smallRegions = regions.filter(r =>
    r && r.size > 0 && r.size < adaptiveThreshold
  );

  // Merge each small region with most similar neighbor
  for (const small of smallRegions) {
    const neighbors = new Map(); // neighborLabel -> border length

    // Find neighbors and count shared border
    for (let y = small.minY; y <= small.maxY && y < height; y++) {
      for (let x = small.minX; x <= small.maxX && x < width; x++) {
        const idx = y * width + x;

        if (labels[idx] === small.id) {
          // Check 4-connected neighbors
          const checks = [
            { nx: x - 1, ny: y },
            { nx: x + 1, ny: y },
            { nx: x, ny: y - 1 },
            { nx: x, ny: y + 1 }
          ];

          for (const { nx, ny } of checks) {
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              const nIdx = ny * width + nx;
              const nLabel = labels[nIdx];

              if (nLabel !== small.id && regions[nLabel] && regions[nLabel].size >= adaptiveThreshold) {
                neighbors.set(nLabel, (neighbors.get(nLabel) || 0) + 1);
              }
            }
          }
        }
      }
    }

    if (neighbors.size === 0) continue;

    // Find most similar neighbor by color
    let bestNeighbor = null;
    let bestScore = Infinity;

    const smallColor = labCentroids[small.color];
    if (!smallColor) continue;

    for (const [neighborLabel, borderLength] of neighbors) {
      const neighborColor = labCentroids[regions[neighborLabel].color];
      if (!neighborColor) continue;

      const deltaE = deltaE2000(
        smallColor[0], smallColor[1], smallColor[2],
        neighborColor[0], neighborColor[1], neighborColor[2]
      );

      // Score: prefer similar colors and longer shared borders
      const score = deltaE / Math.log(borderLength + 2);

      if (score < bestScore) {
        bestScore = score;
        bestNeighbor = neighborLabel;
      }
    }

    // Merge with best neighbor
    if (bestNeighbor !== null) {
      for (let i = 0; i < cleaned.length; i++) {
        if (cleaned[i] === small.id) {
          cleaned[i] = bestNeighbor;
        }
      }
    }
  }

  return cleaned;
}

/**
 * Calculate maximal inscribed circle for label placement
 * Uses distance transform to find best position
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {number} regionId - Target region ID
 * @param {Object} region - Region statistics
 * @returns {{x: number, y: number, radius: number} | null} Circle center and radius
 */
export function calculateMaximalInscribedCircle(labels, width, height, regionId, region) {
  if (!region || region.size === 0) return null;

  // Distance transform: calculate distance to nearest boundary
  const distances = new Float32Array(width * height);
  distances.fill(-1);

  // Initialize with region pixels
  for (let y = region.minY; y <= region.maxY && y < height; y++) {
    for (let x = region.minX; x <= region.maxX && x < width; x++) {
      const idx = y * width + x;
      if (labels[idx] === regionId) {
        // Check if on boundary
        const isBoundary =
          x === region.minX || x === region.maxX ||
          y === region.minY || y === region.maxY ||
          (x > 0 && labels[idx - 1] !== regionId) ||
          (x < width - 1 && labels[idx + 1] !== regionId) ||
          (y > 0 && labels[idx - width] !== regionId) ||
          (y < height - 1 && labels[idx + width] !== regionId);

        distances[idx] = isBoundary ? 0 : Infinity;
      }
    }
  }

  // Multi-pass distance transform (Chamfer distance)
  // Forward pass
  for (let y = region.minY; y <= region.maxY && y < height; y++) {
    for (let x = region.minX; x <= region.maxX && x < width; x++) {
      const idx = y * width + x;
      if (labels[idx] !== regionId) continue;

      let minDist = distances[idx];

      if (x > region.minX && labels[idx - 1] === regionId) {
        minDist = Math.min(minDist, distances[idx - 1] + 1);
      }
      if (y > region.minY && labels[idx - width] === regionId) {
        minDist = Math.min(minDist, distances[idx - width] + 1);
      }

      distances[idx] = minDist;
    }
  }

  // Backward pass
  for (let y = region.maxY; y >= region.minY && y >= 0; y--) {
    for (let x = region.maxX; x >= region.minX && x >= 0; x--) {
      const idx = y * width + x;
      if (labels[idx] !== regionId) continue;

      let minDist = distances[idx];

      if (x < region.maxX && x < width - 1 && labels[idx + 1] === regionId) {
        minDist = Math.min(minDist, distances[idx + 1] + 1);
      }
      if (y < region.maxY && y < height - 1 && labels[idx + width] === regionId) {
        minDist = Math.min(minDist, distances[idx + width] + 1);
      }

      distances[idx] = minDist;
    }
  }

  // Find maximum distance (center of maximal inscribed circle)
  let maxDist = 0;
  let bestX = Math.floor((region.minX + region.maxX) / 2);
  let bestY = Math.floor((region.minY + region.maxY) / 2);

  for (let y = region.minY; y <= region.maxY && y < height; y++) {
    for (let x = region.minX; x <= region.maxX && x < width; x++) {
      const idx = y * width + x;
      if (labels[idx] === regionId && distances[idx] > maxDist) {
        maxDist = distances[idx];
        bestX = x;
        bestY = y;
      }
    }
  }

  return { x: bestX, y: bestY, radius: maxDist };
}
