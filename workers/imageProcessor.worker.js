/**
 * Image Processing Web Worker
 * 
 * Handles all CPU-intensive image processing off the main thread.
 * Supports progress updates and cancellation.
 */

import { rgbToLab, labToRgb, deltaE2000 } from '../engine/colorScience.js';
import { kMeansCluster, miniBatchKMeans, localizedFaceAwareQuantization } from '../engine/clustering.js';
import { detectFaces } from '../engine/faceDetection.js';
import {
  detectPortraitWithLandmarks,
  localizedLABRefinement,
  controlledEntropyMinimization,
  hierarchicalContourStratification,
  applyPerceptualConstraints
} from '../engine/portraitPipeline.js';
import {
  calculateRegionStats,
  connectedComponentLabeling,
  removeMicroRegions,
  mergeAdjacentSimilarRegions
} from '../engine/regions.js';
import {
  buildAdjacencyGraph,
  hierarchicalRegionMerge,
  adaptiveMicroRegionRemoval
} from '../engine/advancedSegmentation.js';
import {
  bilateralFilter,
  oilPaintingFilter,
  watercolorFilter,
  sketchFilter,
  enhanceContrast,
  smoothBoundaries
} from '../engine/filters.js';

let currentTask = null;
let cancelFlag = false;

/**
 * Message protocol:
 * 
 * FROM MAIN -> WORKER:
 * { type: 'process', data: {...} }
 * { type: 'cancel' }
 * 
 * FROM WORKER -> MAIN:
 * { type: 'progress', step: string, progress: number }
 * { type: 'complete', result: {...} }
 * { type: 'error', error: string }
 * { type: 'cancelled' }
 */

self.onmessage = async function(e) {
  const { type, data } = e.data;
  
  if (type === 'cancel') {
    cancelFlag = true;
    currentTask = null;
    
    self.postMessage({
      type: 'cancelled'
    });
    return;
  }
  
  if (type === 'process') {
    currentTask = data.taskId;
    cancelFlag = false;
    
    try {
      const result = await processImage(data);
      
      // Only send result if not cancelled
      if (currentTask === data.taskId && !cancelFlag) {
        self.postMessage({
          type: 'complete',
          result
        });
      }
    } catch (error) {
      // Don't send errors if task was cancelled
      if (!cancelFlag) {
        self.postMessage({
          type: 'error',
          error: error.message
        });
      }
    } finally {
      // Clean up memory
      if (cancelFlag) {
        currentTask = null;
      }
    }
  }
};

/**
 * Check if processing should be cancelled
 * Throws error to immediately stop processing
 */
function checkCancellation() {
  if (cancelFlag) {
    throw new Error('CANCELLED');
  }
}

/**
 * Create a mask for a regional config based on its type and points
 * Returns a Uint8Array where 255 = inside region, 0 = outside
 */
function createRegionMask(config, width, height) {
  const mask = new Uint8Array(width * height);

  if (!config.points || config.points.length < 2) return mask;

  const points = config.points;

  if (config.type === 'rectangle') {
    const x1 = Math.min(points[0].x, points[1].x);
    const y1 = Math.min(points[0].y, points[1].y);
    const x2 = Math.max(points[0].x, points[1].x);
    const y2 = Math.max(points[0].y, points[1].y);

    for (let y = Math.max(0, Math.floor(y1)); y <= Math.min(height - 1, Math.floor(y2)); y++) {
      for (let x = Math.max(0, Math.floor(x1)); x <= Math.min(width - 1, Math.floor(x2)); x++) {
        mask[y * width + x] = 255;
      }
    }
  } else if (config.type === 'circle') {
    const centerX = points[0].x;
    const centerY = points[0].y;
    const radius = Math.sqrt(Math.pow(points[1].x - centerX, 2) + Math.pow(points[1].y - centerY, 2));

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dist = Math.sqrt(Math.pow(x - centerX, 2) + Math.pow(y - centerY, 2));
        if (dist <= radius) {
          mask[y * width + x] = 255;
        }
      }
    }
  } else if (config.type === 'lasso' && points.length > 2) {
    // Point-in-polygon test using ray casting
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const xi = points[i].x, yi = points[i].y;
          const xj = points[j].x, yj = points[j].y;

          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
            inside = !inside;
          }
        }
        if (inside) {
          mask[y * width + x] = 255;
        }
      }
    }
  }

  return mask;
}

/**
 * Create a combined priority mask from regional configs
 * Returns regionIndex at each pixel (0 = no region, 1+ = region index by priority)
 */
function createPriorityMask(regionalConfigs, width, height) {
  // Priority mask: each pixel stores the region ID that "owns" it
  // Higher priority regions override lower priority
  const priorityMask = new Uint8Array(width * height);
  const regionMasks = [];

  // Create masks for each region
  for (let i = 0; i < regionalConfigs.length; i++) {
    const mask = createRegionMask(regionalConfigs[i], width, height);
    regionMasks.push(mask);
  }

  // Apply masks in priority order (lowest priority first, so higher priority overwrites)
  // Configs are already sorted by priority
  for (let i = 0; i < regionalConfigs.length; i++) {
    const mask = regionMasks[i];
    for (let j = 0; j < width * height; j++) {
      if (mask[j] === 255) {
        priorityMask[j] = i + 1; // 1-indexed region ID
      }
    }
  }

  return { priorityMask, regionMasks };
}

/**
 * Get the settings for a specific pixel based on regional configs
 * Returns the region's settings or global settings if not in any region
 */
function getSettingsForPixel(x, y, width, priorityMask, regionalConfigs, globalSettings) {
  const idx = y * width + x;
  const regionIdx = priorityMask[idx];

  if (regionIdx > 0 && regionalConfigs[regionIdx - 1]) {
    const regionConfig = regionalConfigs[regionIdx - 1];
    return regionConfig.settings || globalSettings;
  }

  return globalSettings;
}

/**
 * Get effective minRegionSize for a region based on majority of its pixels
 */
function getRegionMinSize(regionPixels, width, priorityMask, regionalConfigs, globalMinSize) {
  // Count which regional config covers most pixels of this region
  const configCounts = new Map();
  configCounts.set(0, 0); // Global settings

  for (const pixel of regionPixels) {
    const regionIdx = priorityMask[pixel];
    configCounts.set(regionIdx, (configCounts.get(regionIdx) || 0) + 1);
  }

  // Find dominant config
  let maxCount = 0;
  let dominantIdx = 0;
  for (const [idx, count] of configCounts) {
    if (count > maxCount) {
      maxCount = count;
      dominantIdx = idx;
    }
  }

  // Return appropriate minRegionSize
  if (dominantIdx > 0 && regionalConfigs[dominantIdx - 1]) {
    const config = regionalConfigs[dominantIdx - 1];
    return config.settings?.minRegionSize || globalMinSize;
  }

  return globalMinSize;
}

/**
 * Regional-aware micro-region removal
 * Uses different minRegionSize thresholds based on which regional config covers each region
 */
function removeMicroRegionsRegional(labels, regions, width, height, labCentroids, priorityMask, regionalConfigs, globalMinSize) {
  const result = new Uint32Array(labels);
  const numPixels = width * height;

  // Calculate dominant regional config for each region
  const regionDominantConfig = new Map();
  const regionPixels = new Map();

  // Collect pixels per region
  for (let i = 0; i < numPixels; i++) {
    const label = labels[i];
    if (!regionPixels.has(label)) {
      regionPixels.set(label, []);
    }
    regionPixels.get(label).push(i);
  }

  // Determine minRegionSize for each region based on dominant config
  for (const [label, pixels] of regionPixels) {
    const minSize = getRegionMinSize(pixels, width, priorityMask, regionalConfigs, globalMinSize);
    regionDominantConfig.set(label, minSize);
  }

  // Mark regions for removal based on their per-region minSize
  const toRemove = new Set();
  for (let i = 0; i < regions.length; i++) {
    const region = regions[i];
    if (!region || region.size === 0) continue;

    const minSize = regionDominantConfig.get(i) || globalMinSize;
    if (region.size < minSize) {
      toRemove.add(i);
    }
  }

  if (toRemove.size === 0) return result;

  // Merge removed regions into nearest similar neighbor
  for (const labelToRemove of toRemove) {
    const region = regions[labelToRemove];
    if (!region) continue;

    const regionColor = labCentroids[region.color];
    if (!regionColor) continue;

    // Find best neighbor
    let bestNeighbor = -1;
    let bestDelta = Infinity;

    // Scan border pixels
    const pixels = regionPixels.get(labelToRemove) || [];
    const neighbors = new Set();

    for (const idx of pixels) {
      const x = idx % width;
      const y = Math.floor(idx / width);

      // Check 4-connected neighbors
      const neighborPositions = [
        [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]
      ];

      for (const [nx, ny] of neighborPositions) {
        if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
          const neighborLabel = result[ny * width + nx];
          if (neighborLabel !== labelToRemove && !toRemove.has(neighborLabel)) {
            neighbors.add(neighborLabel);
          }
        }
      }
    }

    // Find most similar neighbor
    for (const neighborLabel of neighbors) {
      const neighborRegion = regions[neighborLabel];
      if (!neighborRegion) continue;

      const neighborColor = labCentroids[neighborRegion.color];
      if (!neighborColor) continue;

      const delta = deltaE2000(
        regionColor[0], regionColor[1], regionColor[2],
        neighborColor[0], neighborColor[1], neighborColor[2]
      );

      if (delta < bestDelta) {
        bestDelta = delta;
        bestNeighbor = neighborLabel;
      }
    }

    // Merge into best neighbor
    if (bestNeighbor >= 0) {
      for (const idx of pixels) {
        result[idx] = bestNeighbor;
      }
    }
  }

  return result;
}

/**
 * Main processing function
 */
async function processImage(config) {
  const {
    imageData,
    settings,
    artisticStyle,
    styleIntensity,
    roi,
    applySmoothing,
    faceAware = false,  // Enable face-aware processing
    portraitMode = false,  // Enable professional portrait pipeline
    regionalConfigs = null  // NEW: Regional processing configs
  } = config;
  
  sendProgress('Initializing...', 0);
  checkCancellation();
  
  // Memory pressure detection
  const pixelCount = imageData.width * imageData.height;
  const LARGE_IMAGE_THRESHOLD = 2000000; // 2MP
  const VERY_LARGE_IMAGE_THRESHOLD = 5000000; // 5MP
  const EXTREME_IMAGE_THRESHOLD = 10000000; // 10MP
  
  const isLarge = pixelCount > LARGE_IMAGE_THRESHOLD;
  const isVeryLarge = pixelCount > VERY_LARGE_IMAGE_THRESHOLD;
  const isExtreme = pixelCount > EXTREME_IMAGE_THRESHOLD;
  
  // Safety check for extreme images
  if (isExtreme) {
    throw new Error(
      `Image too large (${(pixelCount / 1000000).toFixed(1)}MP). ` +
      `Maximum supported: 10MP. Please resize to ${Math.floor(Math.sqrt(EXTREME_IMAGE_THRESHOLD))}×${Math.floor(Math.sqrt(EXTREME_IMAGE_THRESHOLD))} or smaller.`
    );
  }
  
  // Automatic optimization for large images
  const optimizedSettings = { ...settings };

  if (isVeryLarge) {
    // Aggressive optimization for very large images
    optimizedSettings.smoothing = Math.min(settings.smoothing, 5);
    optimizedSettings.minRegionSize = Math.max(settings.minRegionSize, 200);
    sendProgress('Large image detected - using optimized processing...', 5);
  } else if (isLarge) {
    // Moderate optimization
    optimizedSettings.smoothing = Math.min(settings.smoothing, 8);
    optimizedSettings.minRegionSize = Math.max(settings.minRegionSize, 100);
  }

  // NEW: Regional processing setup
  let priorityMaskData = null;
  let hasRegionalConfigs = regionalConfigs && regionalConfigs.length > 0;

  if (hasRegionalConfigs) {
    sendProgress(`Setting up ${regionalConfigs.length} regional config(s)...`, 5);
    checkCancellation();
    priorityMaskData = createPriorityMask(regionalConfigs, imageData.width, imageData.height);

    // Calculate coverage
    let coveredPixels = 0;
    for (let i = 0; i < priorityMaskData.priorityMask.length; i++) {
      if (priorityMaskData.priorityMask[i] > 0) coveredPixels++;
    }
    const coverage = ((coveredPixels / pixelCount) * 100).toFixed(1);
    sendProgress(`Regional configs cover ${coverage}% of image`, 6);
  }

  let processed = imageData;
  
  // Step 1: Apply artistic style
  if (artisticStyle && artisticStyle !== 'none') {
    sendProgress(`Applying ${artisticStyle} style...`, 10);
    checkCancellation();
    
    switch (artisticStyle) {
      case 'oil':
        processed = oilPaintingFilter(processed, styleIntensity);
        break;
      case 'watercolor':
        processed = watercolorFilter(processed, styleIntensity);
        break;
      case 'sketch':
        processed = sketchFilter(processed, styleIntensity);
        break;
    }
  }
  
  checkCancellation();
  
  // Step 2: Apply bilateral smoothing (AGGRESSIVE for sky/water noise reduction)
  if (applySmoothing && optimizedSettings.smoothing > 0) {
    sendProgress('Smoothing image...', 20);
    checkCancellation();

    // More aggressive smoothing for sky/water noise
    const kernelRadius = isVeryLarge ? Math.min(optimizedSettings.smoothing, 5) : optimizedSettings.smoothing;
    const rangeSigma = 0.15; // Increased from 0.1 for better noise reduction

    processed = bilateralFilter(
      processed,
      kernelRadius,
      rangeSigma
    );
  }
  
  checkCancellation();
  
  // Step 3: Contrast enhancement
  if (optimizedSettings.contrastEnhancement !== 1.0) {
    sendProgress('Enhancing contrast...', 25);
    checkCancellation();
    processed = enhanceContrast(processed, optimizedSettings.contrastEnhancement);
  }
  
  checkCancellation();

  // Step 4: Portrait/Face detection (if enabled)
  let faceDetection = null;
  let portraitData = null;

  if (portraitMode) {
    // Professional portrait detection with semantic landmarks
    sendProgress('Analyzing portrait composition...', 25);
    checkCancellation();
    portraitData = detectPortraitWithLandmarks(processed);

    if (portraitData.isPortrait) {
      sendProgress(`Portrait detected: ${portraitData.faceCount} face(s) with semantic zones`, 28);
    } else {
      sendProgress('No portrait detected, using standard processing', 28);
    }
  } else if (faceAware) {
    // Standard face detection
    sendProgress('Detecting faces...', 27);
    checkCancellation();
    faceDetection = detectFaces(processed);

    if (faceDetection.hasFaces) {
      sendProgress(`Found ${faceDetection.faceCount} face(s), preserving details...`, 29);
    }
  }

  // Step 5: Extract pixels
  sendProgress('Extracting pixel data...', 30);
  checkCancellation();
  const pixels = extractPixels(processed, roi);
  
  // Step 6: Color quantization (portrait-aware, face-aware, or standard)
  sendProgress('Quantizing colors...', 35);
  checkCancellation();

  let clusterResult;

  if (portraitMode && portraitData && portraitData.isPortrait) {
    // Professional portrait pipeline: Localized LAB refinement
    sendProgress('Applying portrait-optimized color refinement...', 35);
    checkCancellation();

    clusterResult = localizedLABRefinement(
      pixels,
      portraitData,
      optimizedSettings.numColors,
      processed.width,
      processed.height,
      {
        maxIterations: isVeryLarge ? 60 : 100,
        seed: 12345
      }
    );

    if (clusterResult) {
      sendProgress('Portrait color refinement complete', 65);
    } else {
      // Fallback to standard if portrait detection failed
      sendProgress('Using standard quantization...', 35);
      const useMiniБatch = isLarge && pixels.length > LARGE_IMAGE_THRESHOLD;
      const clusterFunc = useMiniБatch ? miniBatchKMeans : kMeansCluster;

      clusterResult = clusterFunc(pixels, optimizedSettings.numColors, {
        maxIterations: isVeryLarge ? 60 : 100,
        onProgress: (iter, max) => {
          checkCancellation();
          const progress = 35 + (iter / max) * 30;
          sendProgress(`Clustering colors (${iter}/${max})...`, progress);
        }
      });
    }
  } else if (faceAware && faceDetection && faceDetection.hasFaces) {
    // Face-aware localized quantization
    sendProgress('Applying face-aware quantization...', 35);
    clusterResult = localizedFaceAwareQuantization(
      pixels,
      faceDetection,
      optimizedSettings.numColors,
      processed.width,
      processed.height,
      {
        maxIterations: isVeryLarge ? 60 : 100,
        onProgress: (iter, max, step) => {
          checkCancellation();
          const progress = 35 + (iter / max) * 30; // 35-65%
          sendProgress(step || `Clustering colors (${iter}/${max})...`, progress);
        }
      }
    );
  } else {
    // Standard quantization
    const useMiniБatch = isLarge && pixels.length > LARGE_IMAGE_THRESHOLD;
    const clusterFunc = useMiniБatch ? miniBatchKMeans : kMeansCluster;

    clusterResult = clusterFunc(pixels, optimizedSettings.numColors, {
      maxIterations: isVeryLarge ? 60 : 100,
      onProgress: (iter, max) => {
        checkCancellation();
        const progress = 35 + (iter / max) * 30; // 35-65%
        sendProgress(`Clustering colors (${iter}/${max})...`, progress);
      }
    });
  }

  checkCancellation();
  const { assignments: pixelAssignments, labCentroids } = clusterResult;
  
  // Step 6: Map pixels to image
  sendProgress('Building color map...', 70);
  checkCancellation();
  const { width, height } = processed;
  const fullAssignments = new Uint16Array(width * height);
  
  if (roi) {
    // ROI processing: high detail inside, simplified outside
    fullAssignments.fill(0); // Default color for outside ROI
    
    let pixelIdx = 0;
    for (let y = roi.y; y < roi.y + roi.height; y++) {
      for (let x = roi.x; x < roi.x + roi.width; x++) {
        const imgIdx = y * width + x;
        fullAssignments[imgIdx] = pixelAssignments[pixelIdx++];
      }
    }
    
    // Process background with fewer colors
    const bgPixels = extractPixelsOutsideROI(processed, roi);
    const bgColors = Math.max(3, Math.floor(settings.numColors / 3));
    const bgResult = kMeansCluster(bgPixels, bgColors, { maxIterations: 60 });
    
    // Map background
    let bgIdx = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x < roi.x || x >= roi.x + roi.width || y < roi.y || y >= roi.y + roi.height) {
          fullAssignments[y * width + x] = bgResult.assignments[bgIdx++] + settings.numColors;
        }
      }
    }
  } else {
    // Full image processing
    fullAssignments.set(pixelAssignments);
  }
  
  // Step 7: Connected component labeling
  sendProgress('Identifying regions...', 75);
  checkCancellation();
  const { labels, numRegions } = connectedComponentLabeling(fullAssignments, width, height);
  
  // Step 8: Calculate region statistics
  sendProgress('Analyzing regions...', 80);
  checkCancellation();
  let regions = calculateRegionStats(labels, width, height, fullAssignments);
  
  // Step 9: Micro-region removal (OPTIMIZED - with regional awareness)
  sendProgress('Removing micro-regions...', 83);
  checkCancellation();

  let cleanedLabels;

  if (hasRegionalConfigs && priorityMaskData) {
    // Use regional-aware micro-region removal
    sendProgress('Applying per-region micro-region removal...', 83);
    cleanedLabels = removeMicroRegionsRegional(
      labels,
      regions,
      width,
      height,
      labCentroids,
      priorityMaskData.priorityMask,
      regionalConfigs,
      optimizedSettings.minRegionSize
    );
  } else {
    // Standard micro-region removal
    cleanedLabels = removeMicroRegions(
      labels,
      regions,
      optimizedSettings.minRegionSize,
      width,
      height,
      labCentroids
    );
  }

  checkCancellation();
  regions = calculateRegionStats(cleanedLabels, width, height, fullAssignments);

  // Step 10: Perceptual region merging (OPTIMIZED with face preservation)
  if (optimizedSettings.advancedMerging) {
    sendProgress('Merging similar regions...', 86);
    checkCancellation();

    // Create face protection mask if face-aware mode is enabled
    const protectedMask = (faceAware && faceDetection && faceDetection.hasFaces)
      ? createFaceProtectionMask(cleanedLabels, width, height, faceDetection)
      : null;

    try {
      // Use fast hierarchical merge for small/medium images
      // Use standard merge for large images
      if (isVeryLarge) {
        // Standard merge for large images (faster)
        cleanedLabels = mergeAdjacentSimilarRegionsProtected(
          cleanedLabels,
          regions,
          width,
          height,
          labCentroids,
          optimizedSettings.deltaEThreshold * 1.5,
          protectedMask
        );
      } else {
        // Hierarchical merge for small/medium images (better quality)
        cleanedLabels = hierarchicalRegionMergeProtected(
          cleanedLabels,
          regions,
          width,
          height,
          labCentroids,
          optimizedSettings.deltaEThreshold * 1.5,
          protectedMask
        );
      }

      checkCancellation();
      regions = calculateRegionStats(cleanedLabels, width, height, fullAssignments);
    } catch (error) {
      // Fallback to standard merge if hierarchical fails
      console.warn('Hierarchical merge failed, using standard merge:', error);
      cleanedLabels = mergeAdjacentSimilarRegionsProtected(
        cleanedLabels,
        regions,
        width,
        height,
        labCentroids,
        optimizedSettings.deltaEThreshold * 1.5,
        protectedMask
      );
      checkCancellation();
      regions = calculateRegionStats(cleanedLabels, width, height, fullAssignments);
    }
  }

  // Step 11: Portrait-specific entropy minimization (if enabled)
  if (portraitMode && portraitData && portraitData.isPortrait) {
    sendProgress('Minimizing region entropy...', 87);
    checkCancellation();

    cleanedLabels = controlledEntropyMinimization(
      cleanedLabels,
      width,
      height,
      portraitData,
      regions
    );

    checkCancellation();
    regions = calculateRegionStats(cleanedLabels, width, height, fullAssignments);
  }

  // Step 12: Final cleanup
  sendProgress('Final cleanup...', 89);
  checkCancellation();

  cleanedLabels = removeMicroRegions(
    cleanedLabels,
    regions,
    Math.floor(optimizedSettings.minRegionSize * 1.2),
    width,
    height,
    labCentroids
  );

  checkCancellation();
  regions = calculateRegionStats(cleanedLabels, width, height, fullAssignments);

  // Step 12: Boundary smoothing
  sendProgress('Smoothing boundaries...', 92);
  checkCancellation();
  cleanedLabels = smoothBoundaries(cleanedLabels, width, height, 1); // Reduced to 1 iteration

  checkCancellation();
  regions = calculateRegionStats(cleanedLabels, width, height, fullAssignments);

  // Step 13: Convert centroids to RGB and build proper color mapping
  sendProgress('Finalizing palette...', 95);
  checkCancellation();

  // Find unique labels and map them to colors
  const uniqueLabels = new Set(cleanedLabels);
  const labelToColorMap = new Map();

  // Build mapping from labels to their colors
  for (const label of uniqueLabels) {
    const region = regions[label];
    if (region && region.color !== undefined && labCentroids[region.color]) {
      const labColor = labCentroids[region.color];
      const rgbColor = labToRgb(labColor[0], labColor[1], labColor[2]);
      labelToColorMap.set(label, rgbColor);
    }
  }

  // Create dense centroids array (indexed by label)
  const maxLabel = Math.max(...uniqueLabels);
  const rgbCentroids = new Array(maxLabel + 1);

  for (let i = 0; i <= maxLabel; i++) {
    if (labelToColorMap.has(i)) {
      rgbCentroids[i] = labelToColorMap.get(i);
    } else {
      // Fallback color (gray) for missing labels
      rgbCentroids[i] = [128, 128, 128];
    }
  }

  // Build palette with metadata (only for actual colors)
  const palette = [];
  let colorId = 1;

  for (const [label, color] of labelToColorMap.entries()) {
    const hex = '#' + color.map(c =>
      Math.round(c).toString(16).padStart(2, '0')
    ).join('');

    const brightness = (color[0] * 0.299 + color[1] * 0.587 + color[2] * 0.114);

    palette.push({
      id: colorId++,
      label: label,
      rgb: color,
      hex,
      brightness,
      name: getColorName(color)
    });
  }

  // Sort by brightness
  palette.sort((a, b) => b.brightness - a.brightness);
  palette.forEach((p, i) => p.id = i + 1);

  // Portrait-specific processing (if enabled)
  let contourLayers = null;
  let portraitQuality = null;
  let processedDataForConstraints = {
    labels: cleanedLabels,
    assignments: fullAssignments,
    centroids: rgbCentroids,
    labCentroids,
    palette,
    regions,
    numRegions: regions.length,
    width,
    height
  };

  if (portraitMode && portraitData && portraitData.isPortrait) {
    sendProgress('Applying portrait constraints...', 95);
    checkCancellation();

    // Hierarchical contour stratification
    contourLayers = hierarchicalContourStratification(
      cleanedLabels,
      width,
      height,
      portraitData,
      regions
    );

    // Apply perceptual abstraction constraints
    const enhancedData = applyPerceptualConstraints(
      processedDataForConstraints,
      portraitData,
      optimizedSettings
    );

    portraitQuality = enhancedData.portraitQuality;
    processedDataForConstraints = enhancedData;

    sendProgress(`Portrait optimization complete (Quality: ${portraitQuality}/100)`, 98);
  }

  // Add regional processing summary
  let regionalProcessingInfo = null;
  if (hasRegionalConfigs && priorityMaskData) {
    sendProgress('Finalizing regional processing...', 99);

    // Calculate stats per regional config
    const regionStats = regionalConfigs.map((config, idx) => {
      let pixelCount = 0;
      for (let i = 0; i < priorityMaskData.priorityMask.length; i++) {
        if (priorityMaskData.priorityMask[i] === idx + 1) {
          pixelCount++;
        }
      }
      const totalPixels = width * height;
      return {
        id: config.id,
        name: config.name,
        type: config.type,
        priority: config.priority,
        pixelCount,
        coveragePercent: ((pixelCount / totalPixels) * 100).toFixed(1),
        settings: config.settings
      };
    });

    regionalProcessingInfo = {
      configCount: regionalConfigs.length,
      totalCoveredPixels: priorityMaskData.priorityMask.filter(v => v > 0).length,
      coveragePercent: ((priorityMaskData.priorityMask.filter(v => v > 0).length / (width * height)) * 100).toFixed(1),
      regions: regionStats
    };
  }

  sendProgress('Complete!', 100);

  return {
    ...processedDataForConstraints,
    portraitMode,
    portraitData: portraitMode ? {
      isPortrait: portraitData?.isPortrait || false,
      faceCount: portraitData?.faceCount || 0,
      quality: portraitQuality
    } : null,
    contourLayers,
    // NEW: Regional processing info
    regionalProcessing: regionalProcessingInfo
  };
}

/**
 * Create face protection mask
 * Marks regions that should not be merged (face features)
 */
function createFaceProtectionMask(labels, width, height, faceDetection) {
  const protectionLevel = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const regionType = faceDetection.getRegionType(x, y);

      // Protection levels:
      // 255 = critical features (eyes, nose, mouth) - NO merging
      // 200 = important features - very limited merging
      // 100 = face boundary - limited merging
      // 0 = background - normal merging

      switch (regionType) {
        case 'critical-feature':
          protectionLevel[idx] = 255;
          break;
        case 'important-feature':
          protectionLevel[idx] = 200;
          break;
        case 'face':
          protectionLevel[idx] = 100;
          break;
        default:
          protectionLevel[idx] = 0;
      }
    }
  }

  return protectionLevel;
}

/**
 * Face-protected hierarchical region merging
 * Prevents merging of regions within protected areas
 */
function hierarchicalRegionMergeProtected(labels, regions, width, height, labCentroids, deltaEThreshold, protectedMask = null) {
  if (!protectedMask) {
    // No protection, use standard merge
    return hierarchicalRegionMerge(labels, regions, width, height, labCentroids, deltaEThreshold);
  }

  // Calculate protection level for each region
  const regionProtection = new Uint8Array(regions.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      const protection = protectedMask[idx];

      // Region gets the maximum protection level of any pixel
      if (protection > regionProtection[label]) {
        regionProtection[label] = protection;
      }
    }
  }

  // Build adjacency graph (same as standard)
  const adjacency = buildAdjacencyGraph(labels, width, height, regions.length);
  const candidates = [];

  // Generate merge candidates, respecting protection levels
  for (const [i, neighbors] of adjacency.entries()) {
    if (!regions[i] || regions[i].size === 0) continue;

    const colorA = labCentroids[regions[i].color];
    if (!colorA) continue;

    // Skip critical features (255)
    if (regionProtection[i] === 255) continue;

    const neighborArray = Array.from(neighbors);

    for (const j of neighborArray) {
      if (j <= i) continue;
      if (!regions[j] || regions[j].size === 0) continue;

      // Skip critical features
      if (regionProtection[j] === 255) continue;

      const colorB = labCentroids[regions[j].color];
      if (!colorB) continue;

      try {
        const deltaE = deltaE2000(
          colorA[0], colorA[1], colorA[2],
          colorB[0], colorB[1], colorB[2]
        );

        // Adjust threshold based on protection level
        const maxProtection = Math.max(regionProtection[i], regionProtection[j]);
        let adjustedThreshold = deltaEThreshold;

        if (maxProtection >= 200) {
          adjustedThreshold *= 0.3; // Very strict merging for important features
        } else if (maxProtection >= 100) {
          adjustedThreshold *= 0.6; // Strict merging for face regions
        }

        if (deltaE < adjustedThreshold) {
          candidates.push({
            regionA: i,
            regionB: j,
            deltaE: deltaE,
            priority: deltaE
          });
        }
      } catch (error) {
        continue;
      }
    }
  }

  // Sort and apply merges (same as standard)
  candidates.sort((a, b) => a.priority - b.priority);
  const maxMerges = Math.min(candidates.length, 500);

  const parent = new Uint32Array(regions.length);
  for (let i = 0; i < regions.length; i++) {
    parent[i] = i;
  }

  const find = (x) => {
    let root = x;
    while (parent[root] !== root) {
      root = parent[root];
    }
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

  for (let i = 0; i < maxMerges; i++) {
    union(candidates[i].regionA, candidates[i].regionB);
  }

  const mergedLabels = new Uint32Array(labels);
  for (let i = 0; i < mergedLabels.length; i++) {
    mergedLabels[i] = find(mergedLabels[i]);
  }

  return mergedLabels;
}

/**
 * Face-protected standard region merging
 */
function mergeAdjacentSimilarRegionsProtected(labels, regions, width, height, labCentroids, deltaEThreshold, protectedMask = null) {
  if (!protectedMask) {
    // No protection, use standard merge
    return mergeAdjacentSimilarRegions(labels, regions, width, height, labCentroids, deltaEThreshold);
  }

  // Calculate protection level for each region
  const regionProtection = new Uint8Array(regions.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const label = labels[idx];
      const protection = protectedMask[idx];

      if (protection > regionProtection[label]) {
        regionProtection[label] = protection;
      }
    }
  }

  // Use standard merge but skip protected regions
  const mergedLabels = new Uint32Array(labels);

  // Simple adjacency-based merging with protection
  let changed = true;
  let iterations = 0;
  const maxIterations = 20;

  while (changed && iterations < maxIterations) {
    changed = false;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width - 1; x++) {
        const idx = y * width + x;
        const label1 = mergedLabels[idx];
        const label2 = mergedLabels[idx + 1];

        if (label1 === label2) continue;

        // Skip if either is critically protected
        if (regionProtection[label1] === 255 || regionProtection[label2] === 255) continue;

        const color1 = labCentroids[regions[label1].color];
        const color2 = labCentroids[regions[label2].color];

        if (!color1 || !color2) continue;

        const deltaE = deltaE2000(
          color1[0], color1[1], color1[2],
          color2[0], color2[1], color2[2]
        );

        // Adjust threshold based on protection
        const maxProtection = Math.max(regionProtection[label1], regionProtection[label2]);
        let adjustedThreshold = deltaEThreshold;

        if (maxProtection >= 200) {
          adjustedThreshold *= 0.3;
        } else if (maxProtection >= 100) {
          adjustedThreshold *= 0.6;
        }

        if (deltaE < adjustedThreshold) {
          mergedLabels[idx + 1] = label1;
          changed = true;
        }
      }
    }

    iterations++;
  }

  return mergedLabels;
}

/**
 * Extract pixels from image, optionally within ROI
 */
function extractPixels(imageData, roi = null) {
  const { width, height, data } = imageData;
  const pixels = [];
  
  if (roi) {
    for (let y = roi.y; y < Math.min(roi.y + roi.height, height); y++) {
      for (let x = roi.x; x < Math.min(roi.x + roi.width, width); x++) {
        const idx = (y * width + x) * 4;
        pixels.push([data[idx], data[idx + 1], data[idx + 2]]);
      }
    }
  } else {
    for (let i = 0; i < data.length; i += 4) {
      pixels.push([data[i], data[i + 1], data[i + 2]]);
    }
  }
  
  return pixels;
}

/**
 * Extract pixels outside ROI
 */
function extractPixelsOutsideROI(imageData, roi) {
  const { width, height, data } = imageData;
  const pixels = [];
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < roi.x || x >= roi.x + roi.width || y < roi.y || y >= roi.y + roi.height) {
        const idx = (y * width + x) * 4;
        pixels.push([data[idx], data[idx + 1], data[idx + 2]]);
      }
    }
  }
  
  return pixels;
}

/**
 * Send progress update to main thread
 */
function sendProgress(step, progress) {
  self.postMessage({
    type: 'progress',
    step,
    progress: Math.round(progress)
  });
}

/**
 * Basic color naming
 */
function getColorName(rgb) {
  const [r, g, b] = rgb;
  const brightness = (r * 0.299 + g * 0.587 + b * 0.114);
  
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
  
  // Determine hue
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
