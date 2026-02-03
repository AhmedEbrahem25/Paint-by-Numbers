/**
 * Portrait Processing
 *
 * Handles portrait detection and processing:
 * - Face detection
 * - Facial feature mapping
 * - Priority mask generation
 */

import { rgbToLab, labToRgb, deltaE2000 } from './colorScience.js';
import { detectFaces } from './faceDetection.js';

/**
 * Facial zones with priorities
 */
const SEMANTIC_ZONES = {
  EYES: { priority: 10, name: 'eyes', colorPrecision: 3.5, minRegionSize: 10 },
  EYEBROWS: { priority: 9, name: 'eyebrows', colorPrecision: 3.0, minRegionSize: 15 },
  NOSE: { priority: 8, name: 'nose', colorPrecision: 2.8, minRegionSize: 20 },
  MOUTH: { priority: 9, name: 'mouth', colorPrecision: 3.2, minRegionSize: 15 },
  SKIN_HIGHLIGHT: { priority: 7, name: 'skin-highlight', colorPrecision: 2.5, minRegionSize: 30 },
  SKIN_MIDTONE: { priority: 6, name: 'skin-midtone', colorPrecision: 2.2, minRegionSize: 40 },
  SKIN_SHADOW: { priority: 7, name: 'skin-shadow', colorPrecision: 2.6, minRegionSize: 30 },
  HAIR: { priority: 5, name: 'hair', colorPrecision: 1.8, minRegionSize: 60 },
  BACKGROUND: { priority: 1, name: 'background', colorPrecision: 0.8, minRegionSize: 150 }
};

/**
 * Detect portraits in image
 *
 * @param {ImageData} imageData - Source image
 * @returns {Object} Portrait detection result
 */
export function detectPortraitWithLandmarks(imageData) {
  const { width, height, data } = imageData;

  // Step 1: Basic face detection
  const faceDetection = detectFaces(imageData);

  if (!faceDetection.hasFaces) {
    return {
      isPortrait: false,
      faces: [],
      semanticZones: new Map(),
      priorityMask: new Uint8Array(width * height)
    };
  }

  // Step 2: Enhance each face with semantic zones
  const enhancedFaces = faceDetection.faces.map(face =>
    createSemanticZones(face, data, width, height)
  );

  // Step 3: Create comprehensive semantic zone map
  const semanticZones = createSemanticZoneMap(enhancedFaces, width, height);

  // Step 4: Create priority mask for the entire image
  const priorityMask = createPriorityMask(semanticZones, width, height);

  return {
    isPortrait: true,
    faceCount: enhancedFaces.length,
    faces: enhancedFaces,
    semanticZones,
    priorityMask,
    getZone: (x, y) => {
      const idx = y * width + x;
      return semanticZones.get(idx) || SEMANTIC_ZONES.BACKGROUND;
    }
  };
}

/**
 * Create semantic zones for a face with detailed landmark mapping
 */
function createSemanticZones(face, data, width, height) {
  const zones = new Map();

  // Define zone regions based on facial proportions
  const faceWidth = face.width;
  const faceHeight = face.height;

  // EYES - Most critical zone
  const leftEyeRegion = {
    zone: SEMANTIC_ZONES.EYES,
    x: face.minX + Math.floor(faceWidth * 0.25),
    y: face.minY + Math.floor(faceHeight * 0.30),
    width: Math.floor(faceWidth * 0.15),
    height: Math.floor(faceHeight * 0.10),
    isLeftEye: true
  };

  const rightEyeRegion = {
    zone: SEMANTIC_ZONES.EYES,
    x: face.minX + Math.floor(faceWidth * 0.60),
    y: face.minY + Math.floor(faceHeight * 0.30),
    width: Math.floor(faceWidth * 0.15),
    height: Math.floor(faceHeight * 0.10),
    isRightEye: true
  };

  // EYEBROWS
  const leftBrowRegion = {
    zone: SEMANTIC_ZONES.EYEBROWS,
    x: face.minX + Math.floor(faceWidth * 0.23),
    y: face.minY + Math.floor(faceHeight * 0.22),
    width: Math.floor(faceWidth * 0.17),
    height: Math.floor(faceHeight * 0.06)
  };

  const rightBrowRegion = {
    zone: SEMANTIC_ZONES.EYEBROWS,
    x: face.minX + Math.floor(faceWidth * 0.60),
    y: face.minY + Math.floor(faceHeight * 0.22),
    width: Math.floor(faceWidth * 0.17),
    height: Math.floor(faceHeight * 0.06)
  };

  // NOSE
  const noseRegion = {
    zone: SEMANTIC_ZONES.NOSE,
    x: face.minX + Math.floor(faceWidth * 0.40),
    y: face.minY + Math.floor(faceHeight * 0.45),
    width: Math.floor(faceWidth * 0.20),
    height: Math.floor(faceHeight * 0.20)
  };

  // MOUTH
  const mouthRegion = {
    zone: SEMANTIC_ZONES.MOUTH,
    x: face.minX + Math.floor(faceWidth * 0.35),
    y: face.minY + Math.floor(faceHeight * 0.70),
    width: Math.floor(faceWidth * 0.30),
    height: Math.floor(faceHeight * 0.12)
  };

  // SKIN ZONES - Based on lighting analysis
  const { highlights, midtones, shadows } = analyzeSkinTones(face, data, width, height);

  const skinHighlightRegion = {
    zone: SEMANTIC_ZONES.SKIN_HIGHLIGHT,
    mask: highlights
  };

  const skinMidtoneRegion = {
    zone: SEMANTIC_ZONES.SKIN_MIDTONE,
    mask: midtones
  };

  const skinShadowRegion = {
    zone: SEMANTIC_ZONES.SKIN_SHADOW,
    mask: shadows
  };

  // HAIR - Top portion of face bounding box
  const hairRegion = {
    zone: SEMANTIC_ZONES.HAIR,
    x: face.minX,
    y: face.minY,
    width: faceWidth,
    height: Math.floor(faceHeight * 0.25)
  };

  return {
    ...face,
    semanticRegions: [
      leftEyeRegion,
      rightEyeRegion,
      leftBrowRegion,
      rightBrowRegion,
      noseRegion,
      mouthRegion,
      skinHighlightRegion,
      skinMidtoneRegion,
      skinShadowRegion,
      hairRegion
    ]
  };
}

/**
 * Analyze skin tones to separate highlights, midtones, and shadows
 */
function analyzeSkinTones(face, data, width, height) {
  const skinPixels = [];

  // Extract skin pixels within face region
  for (let y = face.minY; y <= face.maxY && y < height; y++) {
    for (let x = face.minX; x <= face.maxX && x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Check if skin tone (YCbCr)
      const yCbCr = rgbToYCbCr(r, g, b);
      if (isSkinTone(yCbCr)) {
        const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
        skinPixels.push({ x, y, brightness });
      }
    }
  }

  if (skinPixels.length === 0) {
    return {
      highlights: new Uint8Array(width * height),
      midtones: new Uint8Array(width * height),
      shadows: new Uint8Array(width * height)
    };
  }

  // Calculate brightness distribution
  const brightnesses = skinPixels.map(p => p.brightness).sort((a, b) => a - b);
  const p33 = brightnesses[Math.floor(brightnesses.length * 0.33)];
  const p66 = brightnesses[Math.floor(brightnesses.length * 0.66)];

  // Create masks
  const highlights = new Uint8Array(width * height);
  const midtones = new Uint8Array(width * height);
  const shadows = new Uint8Array(width * height);

  for (const pixel of skinPixels) {
    const idx = pixel.y * width + pixel.x;
    if (pixel.brightness >= p66) {
      highlights[idx] = 255;
    } else if (pixel.brightness >= p33) {
      midtones[idx] = 255;
    } else {
      shadows[idx] = 255;
    }
  }

  return { highlights, midtones, shadows };
}

/**
 * Convert RGB to YCbCr color space
 */
function rgbToYCbCr(r, g, b) {
  return {
    y: 0.299 * r + 0.587 * g + 0.114 * b,
    cb: 128 - 0.168736 * r - 0.331264 * g + 0.5 * b,
    cr: 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
  };
}

/**
 * Check if YCbCr values represent skin tone
 */
function isSkinTone(yCbCr) {
  return (
    yCbCr.y > 80 && yCbCr.y < 255 &&
    yCbCr.cb > 77 && yCbCr.cb < 127 &&
    yCbCr.cr > 133 && yCbCr.cr < 173
  );
}

/**
 * Create semantic zone map for entire image
 */
function createSemanticZoneMap(faces, width, height) {
  const zoneMap = new Map();

  for (const face of faces) {
    for (const region of face.semanticRegions) {
      if (region.mask) {
        // Mask-based zone (skin tones)
        for (let i = 0; i < region.mask.length; i++) {
          if (region.mask[i] > 0) {
            zoneMap.set(i, region.zone);
          }
        }
      } else {
        // Rectangle-based zone
        for (let y = region.y; y < region.y + region.height && y < height; y++) {
          for (let x = region.x; x < region.x + region.width && x < width; x++) {
            const idx = y * width + x;
            // Higher priority zones override lower priority
            const existingZone = zoneMap.get(idx);
            if (!existingZone || region.zone.priority > existingZone.priority) {
              zoneMap.set(idx, region.zone);
            }
          }
        }
      }
    }
  }

  return zoneMap;
}

/**
 * Create priority mask (0-255) for adaptive processing
 */
function createPriorityMask(semanticZones, width, height) {
  const priorityMask = new Uint8Array(width * height);

  for (let i = 0; i < priorityMask.length; i++) {
    const zone = semanticZones.get(i) || SEMANTIC_ZONES.BACKGROUND;
    // Map priority (1-10) to (25-255)
    priorityMask[i] = Math.floor(zone.priority * 23 + 25);
  }

  return priorityMask;
}

/**
 * Localized LAB color refinement per semantic zone
 *
 * @param {Array} pixels - RGB pixels
 * @param {Object} portraitData - Portrait detection result
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @returns {Object} Refined color assignments and centroids
 */
export function localizedLABRefinement(pixels, portraitData, totalColors, width, height, options = {}) {
  const { maxIterations = 50, seed = 12345 } = options;

  if (!portraitData.isPortrait) {
    // Not a portrait, use standard quantization
    return null;
  }

  // Step 1: Allocate colors per zone based on importance
  const zoneColorAllocation = allocateColorsToZones(totalColors, portraitData);

  // Step 2: Separate pixels by semantic zone
  const zonePixels = new Map();
  const zoneIndices = new Map();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixelIdx = y * width + x;
      const zone = portraitData.getZone(x, y);

      if (!zonePixels.has(zone.name)) {
        zonePixels.set(zone.name, []);
        zoneIndices.set(zone.name, []);
      }

      zonePixels.get(zone.name).push(pixels[pixelIdx]);
      zoneIndices.get(zone.name).push(pixelIdx);
    }
  }

  // Step 3: Perform zone-specific color quantization with LAB refinement
  const zoneClusters = new Map();
  let totalZoneColors = 0;

  for (const [zoneName, zonePixelArray] of zonePixels.entries()) {
    const zone = Object.values(SEMANTIC_ZONES).find(z => z.name === zoneName);
    const numColors = zoneColorAllocation.get(zoneName);

    if (zonePixelArray.length === 0 || numColors === 0) continue;

    // Convert to LAB
    const labPixels = zonePixelArray.map(rgb => {
      const [l, a, b] = rgbToLab(rgb[0], rgb[1], rgb[2]);
      return [l, a, b];
    });

    // K-means in LAB space with zone-specific precision
    const clusters = refineColorsInLABSpace(
      labPixels,
      Math.min(numColors, zonePixelArray.length),
      zone.colorPrecision,
      seed + totalZoneColors
    );

    zoneClusters.set(zoneName, {
      ...clusters,
      offset: totalZoneColors
    });

    totalZoneColors += clusters.centroids.length;
  }

  // Step 4: Merge results
  const combinedAssignments = new Uint16Array(pixels.length);
  const combinedCentroids = [];

  for (const [zoneName, cluster] of zoneClusters.entries()) {
    const indices = zoneIndices.get(zoneName);
    const offset = cluster.offset;

    // Add centroids
    combinedCentroids.push(...cluster.centroids);

    // Assign pixels
    for (let i = 0; i < indices.length; i++) {
      combinedAssignments[indices[i]] = cluster.assignments[i] + offset;
    }
  }

  return {
    assignments: combinedAssignments,
    labCentroids: combinedCentroids,
    zoneColorCounts: Array.from(zoneClusters.entries()).map(([zone, cluster]) => ({
      zone,
      colorCount: cluster.centroids.length
    }))
  };
}

/**
 * Allocate color budget to zones based on importance and pixel count
 */
function allocateColorsToZones(totalColors, portraitData) {
  const allocation = new Map();

  // Count pixels per zone
  const zoneCounts = new Map();
  for (const [idx, zone] of portraitData.semanticZones.entries()) {
    zoneCounts.set(zone.name, (zoneCounts.get(zone.name) || 0) + 1);
  }

  // Calculate weighted allocation
  let totalWeight = 0;
  const zoneWeights = new Map();

  for (const [zoneName, count] of zoneCounts.entries()) {
    const zone = Object.values(SEMANTIC_ZONES).find(z => z.name === zoneName);
    // Weight = priority * colorPrecision * sqrt(pixelCount)
    const weight = zone.priority * zone.colorPrecision * Math.sqrt(count);
    zoneWeights.set(zoneName, weight);
    totalWeight += weight;
  }

  // Allocate colors proportionally
  let allocatedColors = 0;
  for (const [zoneName, weight] of zoneWeights.entries()) {
    const colors = Math.max(1, Math.floor((weight / totalWeight) * totalColors));
    allocation.set(zoneName, colors);
    allocatedColors += colors;
  }

  // Distribute remaining colors to high-priority zones
  const remaining = totalColors - allocatedColors;
  if (remaining > 0) {
    const highPriority = ['eyes', 'mouth', 'eyebrows'];
    for (let i = 0; i < remaining; i++) {
      const zone = highPriority[i % highPriority.length];
      if (allocation.has(zone)) {
        allocation.set(zone, allocation.get(zone) + 1);
      }
    }
  }

  return allocation;
}

/**
 * Refine colors in LAB space with precision control
 */
function refineColorsInLABSpace(labPixels, k, precision, seed) {
  // K-means++ initialization
  const centroids = kMeansPlusPlusInitLAB(labPixels, k, seed);

  // Lloyd's algorithm with precision-based convergence
  const convergenceThreshold = 10.0 / precision; // Higher precision = stricter convergence
  let assignments = new Uint16Array(labPixels.length);
  let changed = true;
  let iteration = 0;
  const maxIterations = Math.floor(50 * precision); // More iterations for higher precision

  while (changed && iteration < maxIterations) {
    changed = false;

    // Assignment step
    for (let i = 0; i < labPixels.length; i++) {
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

    for (let i = 0; i < labPixels.length; i++) {
      const cluster = assignments[i];
      newCentroids[cluster][0] += labPixels[i][0];
      newCentroids[cluster][1] += labPixels[i][1];
      newCentroids[cluster][2] += labPixels[i][2];
      counts[cluster]++;
    }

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

    if (maxMove < convergenceThreshold) {
      break;
    }

    iteration++;
  }

  return { assignments, centroids };
}

/**
 * K-means++ initialization for LAB pixels
 */
function kMeansPlusPlusInitLAB(labPixels, k, seed) {
  const rng = new SeededRandom(seed);
  const centroids = [];

  // First centroid
  centroids.push([...labPixels[rng.nextInt(labPixels.length)]]);

  // Remaining centroids
  for (let i = 1; i < k; i++) {
    const distances = new Float32Array(labPixels.length);
    let totalDist = 0;

    for (let j = 0; j < labPixels.length; j++) {
      let minDist = Infinity;

      for (let c = 0; c < centroids.length; c++) {
        const dist = deltaE2000(labPixels[j], centroids[c]);
        if (dist < minDist) {
          minDist = dist;
        }
      }

      distances[j] = minDist * minDist;
      totalDist += distances[j];
    }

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
 * Seeded random number generator
 */
class SeededRandom {
  constructor(seed = 12345) {
    this.seed = seed >>> 0;
  }

  next() {
    this.seed = (1664525 * this.seed + 1013904223) >>> 0;
    return this.seed / 0x100000000;
  }

  nextInt(max) {
    return Math.floor(this.next() * max);
  }
}

/**
 * Controlled region entropy minimization
 *
 * Reduces noise while preserving semantic boundaries
 */
export function controlledEntropyMinimization(labels, width, height, portraitData, regions) {
  if (!portraitData.isPortrait) {
    return labels;
  }

  const minimized = new Uint32Array(labels);
  const { priorityMask } = portraitData;

  // Multi-pass entropy reduction
  const passes = 3;

  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const centerLabel = minimized[idx];
        const priority = priorityMask[idx];

        // Skip high-priority pixels (features)
        if (priority > 200) continue;

        // Count neighbor labels
        const neighborLabels = new Map();

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;

            const nIdx = (y + dy) * width + (x + dx);
            const nLabel = minimized[nIdx];

            neighborLabels.set(nLabel, (neighborLabels.get(nLabel) || 0) + 1);
          }
        }

        // Calculate entropy
        let entropy = 0;
        const total = 8;

        for (const count of neighborLabels.values()) {
          const p = count / total;
          entropy -= p * Math.log2(p);
        }

        // High entropy = noise, replace with majority neighbor
        // Threshold scales with priority (higher priority = higher threshold)
        const entropyThreshold = 1.5 + (priority / 255) * 1.0;

        if (entropy > entropyThreshold) {
          let maxCount = 0;
          let majorityLabel = centerLabel;

          for (const [label, count] of neighborLabels.entries()) {
            if (count > maxCount) {
              maxCount = count;
              majorityLabel = label;
            }
          }

          minimized[idx] = majorityLabel;
        }
      }
    }
  }

  return minimized;
}

/**
 * Hierarchical contour stratification
 *
 * Creates layered contours based on semantic importance
 */
export function hierarchicalContourStratification(labels, width, height, portraitData, regions) {
  if (!portraitData.isPortrait) {
    return null;
  }

  const layers = new Map();

  // Define contour layers by priority
  const LAYER_CRITICAL = 'critical'; // Eyes, mouth, nose details
  const LAYER_IMPORTANT = 'important'; // Eyebrows, face boundary
  const LAYER_SECONDARY = 'secondary'; // Skin tones, hair
  const LAYER_BACKGROUND = 'background'; // Everything else

  const { priorityMask } = portraitData;

  // Extract boundaries per layer
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      const priority = priorityMask[idx];

      // Check if boundary
      let isBoundary = false;
      if (x > 0 && labels[idx - 1] !== label) isBoundary = true;
      if (x < width - 1 && labels[idx + 1] !== label) isBoundary = true;
      if (y > 0 && labels[idx - width] !== label) isBoundary = true;
      if (y < height - 1 && labels[idx + width] !== label) isBoundary = true;

      if (!isBoundary) continue;

      // Classify into layer
      let layer;
      if (priority >= 230) {
        layer = LAYER_CRITICAL;
      } else if (priority >= 180) {
        layer = LAYER_IMPORTANT;
      } else if (priority >= 100) {
        layer = LAYER_SECONDARY;
      } else {
        layer = LAYER_BACKGROUND;
      }

      if (!layers.has(layer)) {
        layers.set(layer, []);
      }

      layers.get(layer).push({ x, y, label, priority });
    }
  }

  return {
    layers,
    renderOrder: [LAYER_BACKGROUND, LAYER_SECONDARY, LAYER_IMPORTANT, LAYER_CRITICAL],
    getLayer: (priority) => {
      if (priority >= 230) return LAYER_CRITICAL;
      if (priority >= 180) return LAYER_IMPORTANT;
      if (priority >= 100) return LAYER_SECONDARY;
      return LAYER_BACKGROUND;
    }
  };
}

/**
 * Perceptual abstraction constraints
 *
 * Ensures artistic quality and printability
 */
export function applyPerceptualConstraints(processedData, portraitData, settings) {
  if (!portraitData.isPortrait) {
    return processedData;
  }

  const constraints = {
    // Minimum region sizes per zone
    minRegionSizes: new Map([
      ['eyes', 15],
      ['eyebrows', 20],
      ['nose', 40],
      ['mouth', 30],
      ['skin-highlight', 60],
      ['skin-midtone', 80],
      ['skin-shadow', 60],
      ['hair', 100],
      ['background', 200]
    ]),

    // Maximum color count per zone (prevent over-segmentation)
    maxColorsPerZone: new Map([
      ['eyes', 8],
      ['eyebrows', 4],
      ['nose', 6],
      ['mouth', 6],
      ['skin-highlight', 5],
      ['skin-midtone', 6],
      ['skin-shadow', 5],
      ['hair', 8],
      ['background', 12]
    ]),

    // Minimum color separation (ΔE) within zones
    minColorSeparation: new Map([
      ['eyes', 8],
      ['eyebrows', 10],
      ['nose', 8],
      ['mouth', 8],
      ['skin-highlight', 6],
      ['skin-midtone', 5],
      ['skin-shadow', 6],
      ['hair', 7],
      ['background', 12]
    ])
  };

  return {
    ...processedData,
    perceptualConstraints: constraints,
    isPortraitOptimized: true,
    portraitQuality: calculatePortraitQuality(processedData, portraitData, constraints)
  };
}

/**
 * Calculate portrait quality score (0-100)
 */
function calculatePortraitQuality(processedData, portraitData, constraints) {
  let score = 100;

  // Check region size compliance
  const { regions, labels } = processedData;
  const { semanticZones } = portraitData;

  let violationCount = 0;
  let totalRegions = 0;

  for (const region of regions) {
    if (!region || region.size === 0) continue;

    totalRegions++;

    // Find dominant zone for this region
    let zonePixelCounts = new Map();

    for (let i = 0; i < labels.length; i++) {
      if (labels[i] === region.id) {
        const zone = semanticZones.get(i);
        if (zone) {
          zonePixelCounts.set(zone.name, (zonePixelCounts.get(zone.name) || 0) + 1);
        }
      }
    }

    // Get dominant zone
    let dominantZone = 'background';
    let maxCount = 0;

    for (const [zoneName, count] of zonePixelCounts.entries()) {
      if (count > maxCount) {
        maxCount = count;
        dominantZone = zoneName;
      }
    }

    // Check if region size meets minimum for its zone
    const minSize = constraints.minRegionSizes.get(dominantZone) || 100;
    if (region.size < minSize) {
      violationCount++;
    }
  }

  // Penalize violations
  if (totalRegions > 0) {
    const violationRate = violationCount / totalRegions;
    score -= violationRate * 30; // Max 30 point penalty
  }

  // Bonus for critical feature preservation
  const criticalFeatureScore = evaluateCriticalFeatures(processedData, portraitData);
  score += criticalFeatureScore * 0.2; // Max 20 point bonus

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Evaluate critical feature preservation
 */
function evaluateCriticalFeatures(processedData, portraitData) {
  const { labels } = processedData;
  const { priorityMask } = portraitData;

  // Count regions in critical zones
  const criticalRegions = new Set();

  for (let i = 0; i < labels.length; i++) {
    if (priorityMask[i] >= 230) {
      criticalRegions.add(labels[i]);
    }
  }

  // Score based on region count (want enough detail but not too much)
  const optimalCount = 20;
  const actualCount = criticalRegions.size;
  const deviation = Math.abs(actualCount - optimalCount);

  return Math.max(0, 100 - deviation * 5);
}
