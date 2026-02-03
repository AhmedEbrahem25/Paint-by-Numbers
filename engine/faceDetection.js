/**
 * Face Detection
 *
 * Detects faces and facial features in images
 */

import { rgbToLab } from './colorScience.js';

/**
 * Detect faces in image and create face masks
 *
 * @param {ImageData} imageData - Source image
 * @returns {Object} Face detection result
 */
export function detectFaces(imageData) {
  const { width, height, data } = imageData;
  const pixelCount = width * height;

  // Step 1: Skin tone detection
  const skinMask = detectSkinTones(data, width, height);

  // Step 2: Find connected skin regions
  const skinRegions = findSkinRegions(skinMask, width, height);

  // Step 3: Validate face regions using proportions and edge density
  const faceRegions = validateFaceRegions(skinRegions, data, width, height);

  // Step 4: Detect facial features within each face
  const facesWithFeatures = faceRegions.map(face =>
    detectFacialFeatures(face, data, width, height)
  );

  // Step 5: Create comprehensive face masks
  const faceMask = createFaceMask(facesWithFeatures, width, height);
  const featureMask = createFeatureMask(facesWithFeatures, width, height);

  return {
    hasFaces: facesWithFeatures.length > 0,
    faceCount: facesWithFeatures.length,
    faces: facesWithFeatures,
    faceMask,      // Boolean mask: true for any face region
    featureMask,   // Intensity mask: 0-255, higher = more important feature
    getRegionType: (x, y) => {
      const idx = y * width + x;
      if (featureMask[idx] > 200) return 'critical-feature'; // Eyes, nose, mouth
      if (featureMask[idx] > 100) return 'important-feature'; // Face boundary
      if (faceMask[idx]) return 'face';
      return 'background';
    }
  };
}

/**
 * Detect skin tones using YCbCr color space
 * Industry-standard skin detection thresholds
 */
function detectSkinTones(data, width, height) {
  const skinMask = new Uint8Array(width * height);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    // Convert RGB to YCbCr
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

    // Skin tone thresholds (empirically determined)
    const isSkin =
      y > 80 && y < 255 &&
      cb > 77 && cb < 127 &&
      cr > 133 && cr < 173;

    skinMask[i / 4] = isSkin ? 255 : 0;
  }

  // Apply morphological opening to remove noise
  return morphologicalOpen(skinMask, width, height, 2);
}

/**
 * Morphological opening (erosion followed by dilation)
 */
function morphologicalOpen(mask, width, height, radius) {
  const eroded = morphologicalErode(mask, width, height, radius);
  return morphologicalDilate(eroded, width, height, radius);
}

/**
 * Morphological erosion
 */
function morphologicalErode(mask, width, height, radius) {
  const result = new Uint8Array(width * height);

  for (let y = radius; y < height - radius; y++) {
    for (let x = radius; x < width - radius; x++) {
      const idx = y * width + x;

      // Check if all neighbors are skin
      let allSkin = true;
      for (let dy = -radius; dy <= radius && allSkin; dy++) {
        for (let dx = -radius; dx <= radius && allSkin; dx++) {
          const nIdx = (y + dy) * width + (x + dx);
          if (mask[nIdx] === 0) {
            allSkin = false;
          }
        }
      }

      result[idx] = allSkin ? 255 : 0;
    }
  }

  return result;
}

/**
 * Morphological dilation
 */
function morphologicalDilate(mask, width, height, radius) {
  const result = new Uint8Array(width * height);

  for (let y = radius; y < height - radius; y++) {
    for (let x = radius; x < width - radius; x++) {
      const idx = y * width + x;

      // Check if any neighbor is skin
      let anySkin = false;
      for (let dy = -radius; dy <= radius && !anySkin; dy++) {
        for (let dx = -radius; dx <= radius && !anySkin; dx++) {
          const nIdx = (y + dy) * width + (x + dx);
          if (mask[nIdx] > 0) {
            anySkin = true;
          }
        }
      }

      result[idx] = anySkin ? 255 : 0;
    }
  }

  return result;
}

/**
 * Find connected skin regions using flood fill
 */
function findSkinRegions(skinMask, width, height) {
  const labels = new Int32Array(width * height).fill(-1);
  const regions = [];
  let currentLabel = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;

      if (skinMask[idx] > 0 && labels[idx] === -1) {
        const region = floodFill(skinMask, labels, x, y, width, height, currentLabel);

        if (region.pixelCount > 500) { // Minimum size for potential face
          regions.push(region);
          currentLabel++;
        }
      }
    }
  }

  return regions;
}

/**
 * Flood fill to identify connected regions
 */
function floodFill(skinMask, labels, startX, startY, width, height, label) {
  const stack = [{ x: startX, y: startY }];
  const region = {
    label,
    minX: startX,
    maxX: startX,
    minY: startY,
    maxY: startY,
    pixelCount: 0,
    centerX: 0,
    centerY: 0
  };

  let sumX = 0, sumY = 0;

  while (stack.length > 0) {
    const { x, y } = stack.pop();
    const idx = y * width + x;

    if (x < 0 || x >= width || y < 0 || y >= height) continue;
    if (skinMask[idx] === 0 || labels[idx] !== -1) continue;

    labels[idx] = label;
    region.pixelCount++;
    sumX += x;
    sumY += y;

    region.minX = Math.min(region.minX, x);
    region.maxX = Math.max(region.maxX, x);
    region.minY = Math.min(region.minY, y);
    region.maxY = Math.max(region.maxY, y);

    // 4-connected neighbors
    stack.push({ x: x + 1, y });
    stack.push({ x: x - 1, y });
    stack.push({ x, y: y + 1 });
    stack.push({ x, y: y - 1 });
  }

  region.centerX = Math.floor(sumX / region.pixelCount);
  region.centerY = Math.floor(sumY / region.pixelCount);
  region.width = region.maxX - region.minX + 1;
  region.height = region.maxY - region.minY + 1;

  return region;
}

/**
 * Validate face regions using proportions and edge density
 */
function validateFaceRegions(skinRegions, data, width, height) {
  const faceRegions = [];

  for (const region of skinRegions) {
    const aspectRatio = region.width / region.height;

    // Face proportions: width/height typically 0.6 - 1.2
    if (aspectRatio < 0.5 || aspectRatio > 1.5) continue;

    // Check minimum size (at least 50x50 pixels)
    if (region.width < 50 || region.height < 50) continue;

    // Calculate edge density in region
    const edgeDensity = calculateEdgeDensity(data, width, height, region);

    // Faces have moderate to high edge density (eyes, nose, mouth, face outline)
    if (edgeDensity < 0.05 || edgeDensity > 0.4) continue;

    // Calculate texture variance
    const variance = calculateVariance(data, width, height, region);

    // Faces have moderate variance (not uniform, not too noisy)
    if (variance < 100 || variance > 2000) continue;

    faceRegions.push({
      ...region,
      edgeDensity,
      variance,
      aspectRatio
    });
  }

  return faceRegions;
}

/**
 * Calculate edge density using Sobel operator
 */
function calculateEdgeDensity(data, width, height, region) {
  let edgeCount = 0;
  let totalPixels = 0;

  for (let y = region.minY + 1; y < region.maxY - 1; y++) {
    for (let x = region.minX + 1; x < region.maxX - 1; x++) {
      const idx = (y * width + x) * 4;

      // Grayscale value
      const gray = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];

      // Sobel X
      const gx =
        -1 * getGray(data, x - 1, y - 1, width) + 1 * getGray(data, x + 1, y - 1, width) +
        -2 * getGray(data, x - 1, y, width)     + 2 * getGray(data, x + 1, y, width) +
        -1 * getGray(data, x - 1, y + 1, width) + 1 * getGray(data, x + 1, y + 1, width);

      // Sobel Y
      const gy =
        -1 * getGray(data, x - 1, y - 1, width) - 2 * getGray(data, x, y - 1, width) - 1 * getGray(data, x + 1, y - 1, width) +
        1 * getGray(data, x - 1, y + 1, width)  + 2 * getGray(data, x, y + 1, width)  + 1 * getGray(data, x + 1, y + 1, width);

      const magnitude = Math.sqrt(gx * gx + gy * gy);

      if (magnitude > 30) edgeCount++;
      totalPixels++;
    }
  }

  return edgeCount / totalPixels;
}

/**
 * Get grayscale value at position
 */
function getGray(data, x, y, width) {
  const idx = (y * width + x) * 4;
  return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
}

/**
 * Calculate intensity variance in region
 */
function calculateVariance(data, width, height, region) {
  const values = [];

  for (let y = region.minY; y <= region.maxY; y++) {
    for (let x = region.minX; x <= region.maxX; x++) {
      const idx = (y * width + x) * 4;
      const gray = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      values.push(gray);
    }
  }

  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / values.length;

  return variance;
}

/**
 * Detect facial features (eyes, nose, mouth, hair) within a face region
 * Enhanced with more detailed detection for eyes (pupils, iris, eyelids),
 * mouth (lips, teeth area), and hair region
 */
function detectFacialFeatures(face, data, width, height) {
  const faceWidth = face.width;
  const faceHeight = face.height;

  // Approximate facial feature locations (anthropometric proportions)
  const features = {
    // Eyes: upper third of face, 1/3 from sides
    leftEye: {
      x: face.minX + Math.floor(faceWidth * 0.3),
      y: face.minY + Math.floor(faceHeight * 0.35),
      radius: Math.floor(faceWidth * 0.08),
      type: 'eye'
    },
    rightEye: {
      x: face.minX + Math.floor(faceWidth * 0.7),
      y: face.minY + Math.floor(faceHeight * 0.35),
      radius: Math.floor(faceWidth * 0.08),
      type: 'eye'
    },
    // Enhanced eye details - pupils
    leftPupil: {
      x: face.minX + Math.floor(faceWidth * 0.3),
      y: face.minY + Math.floor(faceHeight * 0.35),
      radius: Math.floor(faceWidth * 0.025),
      type: 'pupil'
    },
    rightPupil: {
      x: face.minX + Math.floor(faceWidth * 0.7),
      y: face.minY + Math.floor(faceHeight * 0.35),
      radius: Math.floor(faceWidth * 0.025),
      type: 'pupil'
    },
    // Enhanced eye details - iris
    leftIris: {
      x: face.minX + Math.floor(faceWidth * 0.3),
      y: face.minY + Math.floor(faceHeight * 0.35),
      radius: Math.floor(faceWidth * 0.045),
      type: 'iris'
    },
    rightIris: {
      x: face.minX + Math.floor(faceWidth * 0.7),
      y: face.minY + Math.floor(faceHeight * 0.35),
      radius: Math.floor(faceWidth * 0.045),
      type: 'iris'
    },
    // Eyebrows
    leftEyebrow: {
      x: face.minX + Math.floor(faceWidth * 0.3),
      y: face.minY + Math.floor(faceHeight * 0.28),
      width: Math.floor(faceWidth * 0.18),
      height: Math.floor(faceHeight * 0.04),
      type: 'eyebrow'
    },
    rightEyebrow: {
      x: face.minX + Math.floor(faceWidth * 0.7),
      y: face.minY + Math.floor(faceHeight * 0.28),
      width: Math.floor(faceWidth * 0.18),
      height: Math.floor(faceHeight * 0.04),
      type: 'eyebrow'
    },
    // Nose: center, middle third
    nose: {
      x: face.centerX,
      y: face.minY + Math.floor(faceHeight * 0.55),
      radius: Math.floor(faceWidth * 0.1),
      type: 'nose'
    },
    // Nostrils
    leftNostril: {
      x: face.centerX - Math.floor(faceWidth * 0.05),
      y: face.minY + Math.floor(faceHeight * 0.58),
      radius: Math.floor(faceWidth * 0.025),
      type: 'nostril'
    },
    rightNostril: {
      x: face.centerX + Math.floor(faceWidth * 0.05),
      y: face.minY + Math.floor(faceHeight * 0.58),
      radius: Math.floor(faceWidth * 0.025),
      type: 'nostril'
    },
    // Mouth: center, lower third - enhanced
    mouth: {
      x: face.centerX,
      y: face.minY + Math.floor(faceHeight * 0.75),
      radius: Math.floor(faceWidth * 0.15),
      type: 'mouth'
    },
    // Upper lip
    upperLip: {
      x: face.centerX,
      y: face.minY + Math.floor(faceHeight * 0.72),
      width: Math.floor(faceWidth * 0.25),
      height: Math.floor(faceHeight * 0.035),
      type: 'lip'
    },
    // Lower lip
    lowerLip: {
      x: face.centerX,
      y: face.minY + Math.floor(faceHeight * 0.78),
      width: Math.floor(faceWidth * 0.22),
      height: Math.floor(faceHeight * 0.04),
      type: 'lip'
    },
    // Hair region - top of head extending above face
    hair: {
      x: face.centerX,
      y: Math.max(0, face.minY - Math.floor(faceHeight * 0.3)),
      width: Math.floor(faceWidth * 1.2),
      height: Math.floor(faceHeight * 0.4),
      type: 'hair'
    },
    // Forehead
    forehead: {
      x: face.centerX,
      y: face.minY + Math.floor(faceHeight * 0.1),
      width: Math.floor(faceWidth * 0.7),
      height: Math.floor(faceHeight * 0.15),
      type: 'forehead'
    },
    // Chin
    chin: {
      x: face.centerX,
      y: face.minY + Math.floor(faceHeight * 0.9),
      width: Math.floor(faceWidth * 0.35),
      height: Math.floor(faceHeight * 0.1),
      type: 'chin'
    }
  };

  // Refine feature locations using edge detection
  features.leftEye = refineFeatureLocation(features.leftEye, data, width, height, 'eye');
  features.rightEye = refineFeatureLocation(features.rightEye, data, width, height, 'eye');
  features.leftPupil = refineFeatureLocation(features.leftPupil, data, width, height, 'pupil');
  features.rightPupil = refineFeatureLocation(features.rightPupil, data, width, height, 'pupil');
  features.leftIris = refineFeatureLocation(features.leftIris, data, width, height, 'iris');
  features.rightIris = refineFeatureLocation(features.rightIris, data, width, height, 'iris');
  features.nose = refineFeatureLocation(features.nose, data, width, height, 'nose');
  features.mouth = refineFeatureLocation(features.mouth, data, width, height, 'mouth');
  features.hair = refineHairRegion(features.hair, data, width, height, face);

  return {
    ...face,
    features
  };
}

/**
 * Refine hair region detection using color and texture analysis
 */
function refineHairRegion(hairFeature, data, width, height, face) {
  const searchWidth = Math.floor(hairFeature.width);
  const searchHeight = Math.floor(hairFeature.height);
  const startX = Math.max(0, Math.floor(hairFeature.x - searchWidth / 2));
  const startY = Math.max(0, hairFeature.y);

  // Analyze color variance to detect hair (hair typically has different color than skin)
  let hairPixels = 0;
  let totalPixels = 0;
  let sumDarkness = 0;

  for (let dy = 0; dy < searchHeight && (startY + dy) < height; dy++) {
    for (let dx = 0; dx < searchWidth && (startX + dx) < width; dx++) {
      const x = startX + dx;
      const y = startY + dy;
      const idx = (y * width + x) * 4;

      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Calculate brightness
      const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
      sumDarkness += brightness;

      // Hair detection: typically darker than skin or has different color characteristics
      // Check if pixel is likely hair (non-skin tone and has texture)
      const y_val = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      // Not skin tone (inverse of skin detection)
      const isNotSkin = !(y_val > 80 && y_val < 255 && cb > 77 && cb < 127 && cr > 133 && cr < 173);

      if (isNotSkin || brightness < 100) {
        hairPixels++;
      }
      totalPixels++;
    }
  }

  const hairCoverage = totalPixels > 0 ? hairPixels / totalPixels : 0;
  const avgBrightness = totalPixels > 0 ? sumDarkness / totalPixels : 128;

  return {
    ...hairFeature,
    hairCoverage,
    avgBrightness,
    isLikelyHair: hairCoverage > 0.3
  };
}

/**
 * Refine feature location using local edge maxima
 */
function refineFeatureLocation(feature, data, width, height, featureType) {
  const searchRadius = feature.radius * 2;
  let maxEdge = 0;
  let bestX = feature.x;
  let bestY = feature.y;

  for (let dy = -searchRadius; dy <= searchRadius; dy += 2) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
      const x = feature.x + dx;
      const y = feature.y + dy;

      if (x < 1 || x >= width - 1 || y < 1 || y >= height - 1) continue;

      // Calculate edge strength
      const idx = (y * width + x) * 4;
      const gray = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];

      const gx =
        -1 * getGray(data, x - 1, y - 1, width) + 1 * getGray(data, x + 1, y - 1, width) +
        -2 * getGray(data, x - 1, y, width)     + 2 * getGray(data, x + 1, y, width) +
        -1 * getGray(data, x - 1, y + 1, width) + 1 * getGray(data, x + 1, y + 1, width);

      const gy =
        -1 * getGray(data, x - 1, y - 1, width) - 2 * getGray(data, x, y - 1, width) - 1 * getGray(data, x + 1, y - 1, width) +
        1 * getGray(data, x - 1, y + 1, width)  + 2 * getGray(data, x, y + 1, width)  + 1 * getGray(data, x + 1, y + 1, width);

      const magnitude = Math.sqrt(gx * gx + gy * gy);

      if (magnitude > maxEdge) {
        maxEdge = magnitude;
        bestX = x;
        bestY = y;
      }
    }
  }

  return {
    ...feature,
    x: bestX,
    y: bestY,
    edgeStrength: maxEdge
  };
}

/**
 * Create binary face mask
 */
function createFaceMask(faces, width, height) {
  const mask = new Uint8Array(width * height);

  for (const face of faces) {
    // Fill entire face bounding box with some expansion
    const padding = Math.floor(Math.min(face.width, face.height) * 0.1);

    for (let y = Math.max(0, face.minY - padding); y <= Math.min(height - 1, face.maxY + padding); y++) {
      for (let x = Math.max(0, face.minX - padding); x <= Math.min(width - 1, face.maxX + padding); x++) {
        const idx = y * width + x;
        mask[idx] = 1;
      }
    }
  }

  return mask;
}

/**
 * Create feature importance mask (0-255)
 * Higher values = more important features
 * Enhanced with detailed eye, mouth, and hair regions
 */
function createFeatureMask(faces, width, height) {
  const mask = new Uint8Array(width * height);

  for (const face of faces) {
    // Face boundary: importance 100
    drawRectangle(mask, width, height, face.minX, face.minY, face.maxX, face.maxY, 100);

    const features = face.features;

    // Hair region: importance 120 (important but less than facial features)
    if (features.hair && features.hair.isLikelyHair) {
      const hairStartX = Math.floor(features.hair.x - features.hair.width / 2);
      const hairStartY = features.hair.y;
      drawFilledRectangle(mask, width, height,
        hairStartX, hairStartY,
        hairStartX + features.hair.width, hairStartY + features.hair.height,
        120
      );
    }

    // Forehead: importance 130
    if (features.forehead) {
      const fhStartX = Math.floor(features.forehead.x - features.forehead.width / 2);
      const fhStartY = features.forehead.y;
      drawFilledRectangle(mask, width, height,
        fhStartX, fhStartY,
        fhStartX + features.forehead.width, fhStartY + features.forehead.height,
        130
      );
    }

    // Eyebrows: importance 200
    if (features.leftEyebrow) {
      const lebStartX = Math.floor(features.leftEyebrow.x - features.leftEyebrow.width / 2);
      drawFilledRectangle(mask, width, height,
        lebStartX, features.leftEyebrow.y,
        lebStartX + features.leftEyebrow.width, features.leftEyebrow.y + features.leftEyebrow.height,
        200
      );
    }
    if (features.rightEyebrow) {
      const rebStartX = Math.floor(features.rightEyebrow.x - features.rightEyebrow.width / 2);
      drawFilledRectangle(mask, width, height,
        rebStartX, features.rightEyebrow.y,
        rebStartX + features.rightEyebrow.width, features.rightEyebrow.y + features.rightEyebrow.height,
        200
      );
    }

    // Eyes (outer): importance 230
    if (features.leftEye) {
      drawCircle(mask, width, height, features.leftEye.x, features.leftEye.y, features.leftEye.radius * 1.5, 230);
    }
    if (features.rightEye) {
      drawCircle(mask, width, height, features.rightEye.x, features.rightEye.y, features.rightEye.radius * 1.5, 230);
    }

    // Iris: importance 245
    if (features.leftIris) {
      drawCircle(mask, width, height, features.leftIris.x, features.leftIris.y, features.leftIris.radius, 245);
    }
    if (features.rightIris) {
      drawCircle(mask, width, height, features.rightIris.x, features.rightIris.y, features.rightIris.radius, 245);
    }

    // Pupils: importance 255 (highest - most critical detail)
    if (features.leftPupil) {
      drawCircle(mask, width, height, features.leftPupil.x, features.leftPupil.y, features.leftPupil.radius, 255);
    }
    if (features.rightPupil) {
      drawCircle(mask, width, height, features.rightPupil.x, features.rightPupil.y, features.rightPupil.radius, 255);
    }

    // Nose: importance 220
    if (features.nose) {
      drawCircle(mask, width, height, features.nose.x, features.nose.y, features.nose.radius * 1.2, 220);
    }

    // Nostrils: importance 235
    if (features.leftNostril) {
      drawCircle(mask, width, height, features.leftNostril.x, features.leftNostril.y, features.leftNostril.radius, 235);
    }
    if (features.rightNostril) {
      drawCircle(mask, width, height, features.rightNostril.x, features.rightNostril.y, features.rightNostril.radius, 235);
    }

    // Mouth (overall): importance 225
    if (features.mouth) {
      drawCircle(mask, width, height, features.mouth.x, features.mouth.y, features.mouth.radius * 1.2, 225);
    }

    // Lips: importance 240 (more detailed than overall mouth)
    if (features.upperLip) {
      const ulStartX = Math.floor(features.upperLip.x - features.upperLip.width / 2);
      drawFilledRectangle(mask, width, height,
        ulStartX, features.upperLip.y,
        ulStartX + features.upperLip.width, features.upperLip.y + features.upperLip.height,
        240
      );
    }
    if (features.lowerLip) {
      const llStartX = Math.floor(features.lowerLip.x - features.lowerLip.width / 2);
      drawFilledRectangle(mask, width, height,
        llStartX, features.lowerLip.y,
        llStartX + features.lowerLip.width, features.lowerLip.y + features.lowerLip.height,
        240
      );
    }

    // Chin: importance 150
    if (features.chin) {
      const chinStartX = Math.floor(features.chin.x - features.chin.width / 2);
      drawFilledRectangle(mask, width, height,
        chinStartX, features.chin.y,
        chinStartX + features.chin.width, features.chin.y + features.chin.height,
        150
      );
    }
  }

  return mask;
}

/**
 * Draw filled rectangle in mask
 */
function drawFilledRectangle(mask, width, height, minX, minY, maxX, maxY, value) {
  minX = Math.max(0, Math.floor(minX));
  minY = Math.max(0, Math.floor(minY));
  maxX = Math.min(width - 1, Math.floor(maxX));
  maxY = Math.min(height - 1, Math.floor(maxY));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = y * width + x;
      mask[idx] = Math.max(mask[idx], value);
    }
  }
}

/**
 * Draw rectangle in mask
 */
function drawRectangle(mask, width, height, minX, minY, maxX, maxY, value) {
  const thickness = 3;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;

      // Only draw border
      if (x < minX + thickness || x > maxX - thickness ||
          y < minY + thickness || y > maxY - thickness) {
        const idx = y * width + x;
        mask[idx] = Math.max(mask[idx], value);
      }
    }
  }
}

/**
 * Draw filled circle in mask
 */
function drawCircle(mask, width, height, cx, cy, radius, value) {
  const r2 = radius * radius;

  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      if (x < 0 || x >= width || y < 0 || y >= height) continue;

      const dx = x - cx;
      const dy = y - cy;
      const dist2 = dx * dx + dy * dy;

      if (dist2 <= r2) {
        const idx = y * width + x;
        mask[idx] = Math.max(mask[idx], value);
      }
    }
  }
}

/**
 * Get adaptive processing parameters for a pixel
 * Enhanced with more granular control for eyes, mouth, and hair
 *
 * @param {number} x - X coordinate
 * @param {number} y - Y coordinate
 * @param {Object} faceDetection - Face detection result
 * @param {Object} baseParams - Base processing parameters
 * @returns {Object} Adjusted parameters for this pixel
 */
export function getAdaptiveParameters(x, y, faceDetection, baseParams) {
  if (!faceDetection.hasFaces) {
    return baseParams;
  }

  const idx = y * faceDetection.faceMask.length / faceDetection.faceMask.width + x;
  const featureImportance = faceDetection.featureMask[Math.floor(y * Math.sqrt(faceDetection.featureMask.length) + x)] || 0;
  const regionType = faceDetection.getRegionType(x, y);

  // Ultra-critical features (pupils, iris center) - importance 255
  if (featureImportance >= 250) {
    return {
      numColors: Math.floor(baseParams.numColors * 2.5),      // Maximum color detail
      minRegionSize: Math.floor(baseParams.minRegionSize * 0.2), // Very small regions OK
      smoothing: 0,                                            // No smoothing
      deltaEThreshold: baseParams.deltaEThreshold * 0.3,      // Very strict merging
      advancedMerging: false,
      featureType: 'pupil-iris'
    };
  }

  // Critical features (iris, lips, nostrils) - importance 235-249
  if (featureImportance >= 235) {
    return {
      numColors: Math.floor(baseParams.numColors * 2.2),
      minRegionSize: Math.floor(baseParams.minRegionSize * 0.25),
      smoothing: Math.max(1, baseParams.smoothing * 0.2),
      deltaEThreshold: baseParams.deltaEThreshold * 0.4,
      advancedMerging: false,
      featureType: 'critical-detail'
    };
  }

  // High-importance features (eyes, mouth overall) - importance 220-234
  if (featureImportance >= 220) {
    return {
      numColors: Math.floor(baseParams.numColors * 2.0),
      minRegionSize: Math.floor(baseParams.minRegionSize * 0.3),
      smoothing: Math.max(1, baseParams.smoothing * 0.3),
      deltaEThreshold: baseParams.deltaEThreshold * 0.5,
      advancedMerging: false,
      featureType: 'eye-mouth'
    };
  }

  // Important features (eyebrows, nose) - importance 200-219
  if (featureImportance >= 200) {
    return {
      numColors: Math.floor(baseParams.numColors * 1.7),
      minRegionSize: Math.floor(baseParams.minRegionSize * 0.4),
      smoothing: Math.max(2, baseParams.smoothing * 0.4),
      deltaEThreshold: baseParams.deltaEThreshold * 0.6,
      advancedMerging: false,
      featureType: 'eyebrow-nose'
    };
  }

  // Semi-important features (chin, forehead) - importance 130-199
  if (featureImportance >= 130) {
    return {
      numColors: Math.floor(baseParams.numColors * 1.4),
      minRegionSize: Math.floor(baseParams.minRegionSize * 0.6),
      smoothing: Math.max(2, baseParams.smoothing * 0.6),
      deltaEThreshold: baseParams.deltaEThreshold * 0.7,
      advancedMerging: true,
      featureType: 'face-detail'
    };
  }

  // Hair region - importance 120-129
  if (featureImportance >= 120) {
    return {
      numColors: Math.floor(baseParams.numColors * 1.3),
      minRegionSize: Math.floor(baseParams.minRegionSize * 0.8),
      smoothing: Math.max(2, baseParams.smoothing * 0.7),
      deltaEThreshold: baseParams.deltaEThreshold * 0.75,
      advancedMerging: true,
      featureType: 'hair'
    };
  }

  switch (regionType) {
    case 'critical-feature':
      return {
        numColors: Math.floor(baseParams.numColors * 2.0),
        minRegionSize: Math.floor(baseParams.minRegionSize * 0.3),
        smoothing: Math.max(1, baseParams.smoothing * 0.3),
        deltaEThreshold: baseParams.deltaEThreshold * 0.5,
        advancedMerging: false
      };

    case 'important-feature':
      return {
        numColors: Math.floor(baseParams.numColors * 1.5),
        minRegionSize: Math.floor(baseParams.minRegionSize * 0.5),
        smoothing: Math.max(2, baseParams.smoothing * 0.5),
        deltaEThreshold: baseParams.deltaEThreshold * 0.7,
        advancedMerging: false
      };

    case 'face':
      return {
        numColors: Math.floor(baseParams.numColors * 1.3),
        minRegionSize: Math.floor(baseParams.minRegionSize * 0.7),
        smoothing: Math.max(3, baseParams.smoothing * 0.7),
        deltaEThreshold: baseParams.deltaEThreshold * 0.8,
        advancedMerging: true
      };

    default: // background
      return baseParams;
  }
}

/**
 * Get detailed feature info for a specific pixel
 * Useful for UI display and debugging
 *
 * @param {number} x - X coordinate
 * @param {number} y - Y coordinate
 * @param {Object} faceDetection - Face detection result
 * @returns {Object} Detailed feature information
 */
export function getDetailedFeatureInfo(x, y, faceDetection) {
  if (!faceDetection.hasFaces) {
    return { isFeature: false, type: 'background' };
  }

  const width = Math.sqrt(faceDetection.featureMask.length);
  const idx = Math.floor(y * width + x);
  const importance = faceDetection.featureMask[idx] || 0;

  let featureType = 'background';
  let featureName = 'Background';

  if (importance >= 250) {
    featureType = 'pupil';
    featureName = 'Pupil (Critical)';
  } else if (importance >= 245) {
    featureType = 'iris';
    featureName = 'Iris';
  } else if (importance >= 240) {
    featureType = 'lip';
    featureName = 'Lip';
  } else if (importance >= 235) {
    featureType = 'nostril';
    featureName = 'Nostril';
  } else if (importance >= 230) {
    featureType = 'eye';
    featureName = 'Eye';
  } else if (importance >= 225) {
    featureType = 'mouth';
    featureName = 'Mouth';
  } else if (importance >= 220) {
    featureType = 'nose';
    featureName = 'Nose';
  } else if (importance >= 200) {
    featureType = 'eyebrow';
    featureName = 'Eyebrow';
  } else if (importance >= 150) {
    featureType = 'chin';
    featureName = 'Chin';
  } else if (importance >= 130) {
    featureType = 'forehead';
    featureName = 'Forehead';
  } else if (importance >= 120) {
    featureType = 'hair';
    featureName = 'Hair';
  } else if (importance >= 100) {
    featureType = 'face-boundary';
    featureName = 'Face Boundary';
  }

  return {
    isFeature: importance > 0,
    type: featureType,
    name: featureName,
    importance,
    isCritical: importance >= 230
  };
}
