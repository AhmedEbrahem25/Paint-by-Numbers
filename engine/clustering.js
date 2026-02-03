/**
 * Advanced K-Means++ Clustering
 * 
 * Production-grade color quantization using k-means++ initialization
 * and LAB color space for perceptually uniform clustering.
 * Optimized for large image datasets (millions of pixels).
 */

import { deltaE2000, batchRgbToLab } from './colorScience.js';

/**
 * Seeded Random Number Generator (Linear Congruential Generator)
 * 
 * Ensures deterministic output for same inputs.
 * Uses parameters from Numerical Recipes (a = 1664525, c = 1013904223, m = 2^32).
 */
class SeededRandom {
  constructor(seed = 12345) {
    this.seed = seed >>> 0; // Ensure 32-bit unsigned integer
  }
  
  next() {
    this.seed = (1664525 * this.seed + 1013904223) >>> 0;
    return this.seed / 0x100000000; // Return [0, 1)
  }
  
  nextInt(max) {
    return Math.floor(this.next() * max);
  }
}

/**
 * K-Means++ initialization
 * 
 * Selects initial centroids with probability proportional to
 * squared distance from nearest existing centroid.
 * This gives much better initialization than random selection.
 * 
 * Now deterministic with seeded random.
 * 
 * Time complexity: O(k * n) where k = clusters, n = pixels
 * 
 * @param {Array<[number, number, number]>} labPixels - Pixels in LAB space
 * @param {number} k - Number of clusters
 * @param {number} seed - Random seed for reproducibility
 * @returns {Array<[number, number, number]>} Initial centroids
 */
function kMeansPlusPlusInit(labPixels, k, seed = 12345) {
  if (labPixels.length === 0) {
    throw new Error('Cannot initialize k-means with empty pixel array');
  }
  
  if (k > labPixels.length) {
    throw new Error(`Cannot create ${k} clusters from ${labPixels.length} pixels`);
  }
  
  const rng = new SeededRandom(seed);
  const centroids = [];
  
  // First centroid: seeded random
  const firstIdx = rng.nextInt(labPixels.length);
  centroids.push([...labPixels[firstIdx]]);
  
  // Remaining centroids: weighted by distance²
  for (let i = 1; i < k; i++) {
    // Calculate D²(x) for each point
    const distances = new Float32Array(labPixels.length);
    let totalDist = 0;
    
    for (let j = 0; j < labPixels.length; j++) {
      let minDist = Infinity;
      
      // Find distance to nearest centroid
      for (let c = 0; c < centroids.length; c++) {
        const dist = deltaE2000(labPixels[j], centroids[c]);
        if (dist < minDist) {
          minDist = dist;
        }
      }
      
      distances[j] = minDist * minDist;
      totalDist += distances[j];
    }
    
    // Select next centroid with weighted probability (seeded)
    let target = rng.next() * totalDist;
    
    for (let j = 0; j < distances.length; j++) {
      target -= distances[j];
      if (target <= 0) {
        centroids.push([...labPixels[j]]);
        break;
      }
    }
  }
  
  return centroids;
}

/**
 * Lloyd's algorithm for k-means clustering
 *
 * Iteratively:
 * 1. Assign each pixel to nearest centroid
 * 2. Recalculate centroids as mean of assigned pixels
 * 3. Repeat until convergence or max iterations
 *
 * Uses early stopping if centroids move less than threshold.
 *
 * @param {Array<[number, number, number]>} labPixels - Pixels in LAB space
 * @param {Array<[number, number, number]>} centroids - Initial centroids
 * @param {number} maxIterations - Maximum iterations
 * @param {Function} onProgress - Progress callback (iteration, totalIterations)
 * @returns {{assignments: Uint16Array, centroids: Array}} Final clustering
 */
function lloydKMeans(labPixels, centroids, maxIterations = 100, onProgress = null) {
  const k = centroids.length;
  const n = labPixels.length;

  // Use Uint16Array for memory efficiency (supports up to 65k colors)
  let assignments = new Uint16Array(n);
  let changed = true;
  let iteration = 0;

  const convergenceThreshold = 0.005; // Stop if centroids move < 0.5% avg (more precise)
  
  while (changed && iteration < maxIterations) {
    changed = false;
    
    // Assignment step
    for (let i = 0; i < n; i++) {
      let minDist = Infinity;
      let bestCluster = assignments[i];
      
      for (let j = 0; j < k; j++) {
        const dist = deltaE2000(labPixels[i], centroids[j]);
        if (dist < minDist) {
          minDist = dist;
          bestCluster = j;
        }
      }
      
      if (assignments[i] !== bestCluster) {
        changed = true;
        assignments[i] = bestCluster;
      }
    }
    
    // Update step
    const newCentroids = Array(k).fill(null).map(() => [0, 0, 0]);
    const counts = new Uint32Array(k);
    
    for (let i = 0; i < n; i++) {
      const cluster = assignments[i];
      newCentroids[cluster][0] += labPixels[i][0];
      newCentroids[cluster][1] += labPixels[i][1];
      newCentroids[cluster][2] += labPixels[i][2];
      counts[cluster]++;
    }
    
    // Check convergence
    let maxMove = 0;
    
    for (let j = 0; j < k; j++) {
      if (counts[j] > 0) {
        const oldCentroid = centroids[j];
        const newCentroid = [
          newCentroids[j][0] / counts[j],
          newCentroids[j][1] / counts[j],
          newCentroids[j][2] / counts[j]
        ];
        
        const move = deltaE2000(oldCentroid, newCentroid);
        maxMove = Math.max(maxMove, move);
        
        centroids[j] = newCentroid;
      }
    }
    
    iteration++;
    
    if (onProgress) {
      onProgress(iteration, maxIterations);
    }
    
    // Early stopping if centroids stabilized
    if (maxMove < convergenceThreshold) {
      break;
    }
  }
  
  return { assignments, centroids, iterations: iteration };
}

/**
 * Main k-means clustering function
 * 
 * Performs full k-means++ clustering on RGB pixels.
 * Handles color space conversion internally.
 * 
 * @param {Array<[number, number, number]>} pixels - RGB pixels
 * @param {number} k - Number of clusters
 * @param {Object} options - Configuration options
 * @returns {{assignments: Uint16Array, centroids: Array, labCentroids: Array}}
 */
export function kMeansCluster(pixels, k, options = {}) {
  const {
    maxIterations = 100,
    onProgress = null,
    seed = 12345 // Deterministic seed for consistent results
  } = options;
  
  // Convert to LAB for perceptual clustering
  const labPixels = batchRgbToLab(pixels);
  
  // Initialize centroids with deterministic seed
  let labCentroids = kMeansPlusPlusInit(labPixels, k, seed);
  
  // Run Lloyd's algorithm
  const { assignments, centroids, iterations } = lloydKMeans(
    labPixels,
    labCentroids,
    maxIterations,
    onProgress
  );
  
  return {
    assignments,
    labCentroids: centroids,
    iterations
  };
}

/**
 * Mini-batch k-means for very large images
 * 
 * Uses random sampling to speed up clustering for images > 2MP.
 * Maintains quality while reducing computation time.
 * 
 * @param {Array<[number, number, number]>} pixels - RGB pixels
 * @param {number} k - Number of clusters
 * @param {Object} options - Configuration
 * @returns {{assignments: Uint16Array, labCentroids: Array}}
 */
export function miniBatchKMeans(pixels, k, options = {}) {
  const {
    batchSize = 10000,
    maxIterations = 100,
    onProgress = null,
    seed = 12345 // Deterministic seed
  } = options;
  
  const rng = new SeededRandom(seed);
  const labPixels = batchRgbToLab(pixels);
  const n = labPixels.length;
  
  // Initialize with deterministic seed
  let centroids = kMeansPlusPlusInit(labPixels, k, seed);
  const counts = new Float32Array(k).fill(0);
  
  for (let iter = 0; iter < maxIterations; iter++) {
    // Sample random batch (deterministic)
    const batchIndices = [];
    for (let i = 0; i < Math.min(batchSize, n); i++) {
      batchIndices.push(rng.nextInt(n));
    }
    
    // Update centroids with batch
    for (const idx of batchIndices) {
      const pixel = labPixels[idx];
      
      // Find nearest centroid
      let minDist = Infinity;
      let nearest = 0;
      for (let j = 0; j < k; j++) {
        const dist = deltaE2000(pixel, centroids[j]);
        if (dist < minDist) {
          minDist = dist;
          nearest = j;
        }
      }
      
      // Update centroid (online mean)
      counts[nearest]++;
      const eta = 1 / counts[nearest];
      centroids[nearest][0] += eta * (pixel[0] - centroids[nearest][0]);
      centroids[nearest][1] += eta * (pixel[1] - centroids[nearest][1]);
      centroids[nearest][2] += eta * (pixel[2] - centroids[nearest][2]);
    }
    
    if (onProgress) {
      onProgress(iter + 1, maxIterations);
    }
  }
  
  // Final assignment
  const assignments = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    let minDist = Infinity;
    let best = 0;
    for (let j = 0; j < k; j++) {
      const dist = deltaE2000(labPixels[i], centroids[j]);
      if (dist < minDist) {
        minDist = dist;
        best = j;
      }
    }
    assignments[i] = best;
  }
  
  return {
    assignments,
    labCentroids: centroids
  };
}

/**
 * Face-aware localized color quantization
 *
 * Performs separate clustering for face and background regions,
 * allocating more colors to faces for high-fidelity preservation.
 *
 * @param {Array<[number, number, number]>} pixels - RGB pixels
 * @param {Object} faceDetection - Face detection result
 * @param {number} totalColors - Total color budget
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {Object} options - Configuration options
 * @returns {{assignments: Uint16Array, labCentroids: Array}}
 */
export function localizedFaceAwareQuantization(pixels, faceDetection, totalColors, width, height, options = {}) {
  const {
    maxIterations = 100,
    onProgress = null,
    seed = 12345
  } = options;

  if (!faceDetection.hasFaces) {
    // No faces, use standard quantization
    return kMeansCluster(pixels, totalColors, options);
  }

  // Allocate colors: 60% to faces, 40% to background
  const faceColorCount = Math.max(Math.floor(totalColors * 0.6), totalColors / 2);
  const bgColorCount = totalColors - faceColorCount;

  // Separate face and background pixels
  const facePixels = [];
  const bgPixels = [];
  const faceIndices = [];
  const bgIndices = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixelIdx = y * width + x;
      const regionType = faceDetection.getRegionType(x, y);

      if (regionType !== 'background') {
        facePixels.push(pixels[pixelIdx]);
        faceIndices.push(pixelIdx);
      } else {
        bgPixels.push(pixels[pixelIdx]);
        bgIndices.push(pixelIdx);
      }
    }
  }

  // Cluster face and background separately
  let faceClusters, bgClusters;

  if (facePixels.length > 0) {
    faceClusters = kMeansCluster(facePixels, Math.min(faceColorCount, facePixels.length), {
      maxIterations,
      onProgress: onProgress ? (iter, max) => onProgress(iter, max * 2, 'Clustering face regions') : null,
      seed: seed
    });
  }

  if (bgPixels.length > 0) {
    bgClusters = kMeansCluster(bgPixels, Math.min(bgColorCount, bgPixels.length), {
      maxIterations,
      onProgress: onProgress ? (iter, max) => onProgress(iter + maxIterations, max * 2, 'Clustering background') : null,
      seed: seed + 1
    });
  }

  // Merge results
  const combinedAssignments = new Uint16Array(pixels.length);
  const combinedCentroids = [];

  // Add face centroids first
  if (faceClusters) {
    combinedCentroids.push(...faceClusters.labCentroids);

    for (let i = 0; i < faceIndices.length; i++) {
      combinedAssignments[faceIndices[i]] = faceClusters.assignments[i];
    }
  }

  // Add background centroids (offset by face color count)
  if (bgClusters) {
    const offset = faceClusters ? faceClusters.labCentroids.length : 0;
    combinedCentroids.push(...bgClusters.labCentroids);

    for (let i = 0; i < bgIndices.length; i++) {
      combinedAssignments[bgIndices[i]] = bgClusters.assignments[i] + offset;
    }
  }

  return {
    assignments: combinedAssignments,
    labCentroids: combinedCentroids,
    faceColorCount: faceClusters ? faceClusters.labCentroids.length : 0,
    bgColorCount: bgClusters ? bgClusters.labCentroids.length : 0
  };
}
