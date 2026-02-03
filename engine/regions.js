/**
 * Region Processing & Cleanup
 * 
 * Implements flood-fill labeling, micro-region removal, and region merging.
 * Critical for creating clean, paintable regions.
 */

import { deltaE2000 } from './colorScience.js';

/**
 * Union-Find data structure for efficient region merging
 * 
 * Supports path compression and union by rank for near O(1) operations.
 */
class UnionFind {
  constructor(size) {
    this.parent = new Uint32Array(size);
    this.rank = new Uint8Array(size);
    
    for (let i = 0; i < size; i++) {
      this.parent[i] = i;
      this.rank[i] = 0;
    }
  }
  
  find(x) {
    // Iterative path compression to avoid stack overflow
    let root = x;
    while (this.parent[root] !== root) {
      root = this.parent[root];
    }

    // Path compression: make all nodes point directly to root
    while (this.parent[x] !== root) {
      const next = this.parent[x];
      this.parent[x] = root;
      x = next;
    }

    return root;
  }
  
  union(x, y) {
    const rootX = this.find(x);
    const rootY = this.find(y);
    
    if (rootX === rootY) return;
    
    // Union by rank
    if (this.rank[rootX] < this.rank[rootY]) {
      this.parent[rootX] = rootY;
    } else if (this.rank[rootX] > this.rank[rootY]) {
      this.parent[rootY] = rootX;
    } else {
      this.parent[rootY] = rootX;
      this.rank[rootX]++;
    }
  }
}

/**
 * Two-pass connected component labeling
 * 
 * Labels regions where adjacent pixels have the same color assignment.
 * Uses 4-connectivity (up, down, left, right).
 * 
 * @param {Uint16Array} assignments - Color assignments for each pixel
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @returns {{labels: Uint32Array, numRegions: number}}
 */
export function connectedComponentLabeling(assignments, width, height) {
  const n = width * height;
  const labels = new Uint32Array(n);
  const uf = new UnionFind(n);
  
  let nextLabel = 0;
  
  // First pass: assign provisional labels
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const color = assignments[idx];
      
      const neighbors = [];
      
      // Check left neighbor
      if (x > 0) {
        const leftIdx = idx - 1;
        if (assignments[leftIdx] === color) {
          neighbors.push(labels[leftIdx]);
        }
      }
      
      // Check top neighbor
      if (y > 0) {
        const topIdx = idx - width;
        if (assignments[topIdx] === color) {
          neighbors.push(labels[topIdx]);
        }
      }
      
      if (neighbors.length === 0) {
        // New region
        labels[idx] = nextLabel++;
      } else {
        // Use minimum neighbor label
        const minLabel = Math.min(...neighbors);
        labels[idx] = minLabel;
        
        // Union all neighbors
        for (const neighborLabel of neighbors) {
          uf.union(minLabel, neighborLabel);
        }
      }
    }
  }
  
  // Second pass: resolve equivalences
  const labelMap = new Map();
  let finalLabel = 0;
  
  for (let i = 0; i < n; i++) {
    const root = uf.find(labels[i]);
    
    if (!labelMap.has(root)) {
      labelMap.set(root, finalLabel++);
    }
    
    labels[i] = labelMap.get(root);
  }
  
  return {
    labels,
    numRegions: finalLabel
  };
}

/**
 * Calculate region statistics
 * 
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Uint16Array} assignments - Color assignments
 * @returns {Array<Object>} Region statistics
 */
export function calculateRegionStats(labels, width, height, assignments) {
  // Find max label without spreading array (avoids stack overflow on large images)
  let maxLabel = 0;
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] > maxLabel) {
      maxLabel = labels[i];
    }
  }

  const regions = Array(maxLabel + 1).fill(null).map((_, id) => ({
    id,
    size: 0,
    color: null,
    centerX: 0,
    centerY: 0,
    minX: width,
    minY: height,
    maxX: 0,
    maxY: 0
  }));
  
  // Accumulate statistics
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      const region = regions[label];
      
      region.size++;
      region.centerX += x;
      region.centerY += y;
      region.color = assignments[idx];
      
      region.minX = Math.min(region.minX, x);
      region.minY = Math.min(region.minY, y);
      region.maxX = Math.max(region.maxX, x);
      region.maxY = Math.max(region.maxY, y);
    }
  }
  
  // Calculate centers and bounding boxes
  for (const region of regions) {
    if (region.size > 0) {
      region.centerX = Math.floor(region.centerX / region.size);
      region.centerY = Math.floor(region.centerY / region.size);
      region.width = region.maxX - region.minX + 1;
      region.height = region.maxY - region.minY + 1;
    }
  }
  
  return regions;
}

/**
 * Remove micro-regions smaller than threshold
 * 
 * Strategy: Flood small regions into neighboring larger regions
 * with the most similar color.
 * 
 * @param {Uint32Array} labels - Region labels
 * @param {Array<Object>} regions - Region statistics
 * @param {number} minSize - Minimum region size
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array<[number, number, number]>} labCentroids - Color centroids in LAB
 * @returns {Uint32Array} Cleaned labels
 */
export function removeMicroRegions(labels, regions, minSize, width, height, labCentroids) {
  const cleaned = new Uint32Array(labels);
  
  // Find regions to remove
  const smallRegions = regions.filter(r => r.size > 0 && r.size < minSize);
  
  for (const small of smallRegions) {
    // Find neighboring regions
    const neighbors = new Set();
    
    for (let y = small.minY; y <= small.maxY; y++) {
      for (let x = small.minX; x <= small.maxX; x++) {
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
              
              if (nLabel !== small.id && regions[nLabel].size >= minSize) {
                neighbors.add(nLabel);
              }
            }
          }
        }
      }
    }
    
    if (neighbors.size === 0) continue;
    
    // Find most similar neighbor by color
    let bestNeighbor = null;
    let minDist = Infinity;
    
    const smallColor = labCentroids[small.color];
    
    for (const neighborId of neighbors) {
      const neighborColor = labCentroids[regions[neighborId].color];
      const dist = deltaE2000(smallColor, neighborColor);
      
      if (dist < minDist) {
        minDist = dist;
        bestNeighbor = neighborId;
      }
    }
    
    // Merge small region into best neighbor
    if (bestNeighbor !== null) {
      for (let i = 0; i < cleaned.length; i++) {
        if (cleaned[i] === small.id) {
          cleaned[i] = bestNeighbor;
        }
      }
    }
  }
  
  // Relabel consecutively
  return relabelConsecutive(cleaned);
}

/**
 * Relabel regions to consecutive integers starting from 0
 * 
 * @param {Uint32Array} labels - Sparse labels
 * @returns {Uint32Array} Dense consecutive labels
 */
export function relabelConsecutive(labels) {
  const mapping = new Map();
  let nextId = 0;
  
  const result = new Uint32Array(labels.length);
  
  for (let i = 0; i < labels.length; i++) {
    const oldLabel = labels[i];
    
    if (!mapping.has(oldLabel)) {
      mapping.set(oldLabel, nextId++);
    }
    
    result[i] = mapping.get(oldLabel);
  }
  
  return result;
}

/**
 * Merge adjacent regions with similar colors
 * 
 * Uses delta-E threshold to determine color similarity.
 * 
 * @param {Uint32Array} labels - Region labels
 * @param {Array<Object>} regions - Region statistics
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Array<[number, number, number]>} labCentroids - Color centroids
 * @param {number} colorThreshold - Max deltaE for merging (default: 5.0)
 * @returns {Uint32Array} Merged labels
 */
export function mergeAdjacentSimilarRegions(labels, regions, width, height, labCentroids, colorThreshold = 5.0) {
  const uf = new UnionFind(regions.length);
  
  // Build adjacency map
  const adjacency = new Map();
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      
      // Check right and down neighbors only (avoid duplicates)
      const checks = [
        { nx: x + 1, ny: y },
        { nx: x, ny: y + 1 }
      ];
      
      for (const { nx, ny } of checks) {
        if (nx < width && ny < height) {
          const nIdx = ny * width + nx;
          const nLabel = labels[nIdx];
          
          if (nLabel !== label) {
            const key = label < nLabel ? `${label}-${nLabel}` : `${nLabel}-${label}`;
            adjacency.set(key, { a: label, b: nLabel });
          }
        }
      }
    }
  }
  
  // Merge adjacent regions with similar colors
  for (const { a, b } of adjacency.values()) {
    const colorA = labCentroids[regions[a].color];
    const colorB = labCentroids[regions[b].color];
    
    const deltaE = deltaE2000(colorA, colorB);
    
    if (deltaE < colorThreshold) {
      uf.union(a, b);
    }
  }
  
  // Apply merges
  const merged = new Uint32Array(labels.length);
  
  for (let i = 0; i < labels.length; i++) {
    merged[i] = uf.find(labels[i]);
  }
  
  return relabelConsecutive(merged);
}
