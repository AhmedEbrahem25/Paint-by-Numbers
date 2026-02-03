/**
 * Color Science Engine
 * 
 * Provides color space conversions (RGB ↔ LAB) and perceptual color distance
 * calculations using CIEDE2000 formula. All algorithms are production-grade
 * and optimized for batch operations.
 */

/**
 * Convert RGB to LAB color space
 * Uses D65 illuminant and 2° observer (standard for sRGB)
 * 
 * @param {number} r - Red channel (0-255)
 * @param {number} g - Green channel (0-255)
 * @param {number} b - Blue channel (0-255)
 * @returns {[number, number, number]} [L, a, b] in LAB color space
 */
export function rgbToLab(r, g, b) {
  // Normalize to [0, 1] and apply gamma correction
  let rNorm = r / 255;
  let gNorm = g / 255;
  let bNorm = b / 255;
  
  // sRGB to linear RGB (inverse gamma correction)
  rNorm = rNorm > 0.04045 
    ? Math.pow((rNorm + 0.055) / 1.055, 2.4) 
    : rNorm / 12.92;
  gNorm = gNorm > 0.04045 
    ? Math.pow((gNorm + 0.055) / 1.055, 2.4) 
    : gNorm / 12.92;
  bNorm = bNorm > 0.04045 
    ? Math.pow((bNorm + 0.055) / 1.055, 2.4) 
    : bNorm / 12.92;
  
  // Linear RGB to XYZ (D65 illuminant)
  let x = (rNorm * 0.4124564 + gNorm * 0.3575761 + bNorm * 0.1804375) * 100;
  let y = (rNorm * 0.2126729 + gNorm * 0.7151522 + bNorm * 0.0721750) * 100;
  let z = (rNorm * 0.0193339 + gNorm * 0.1191920 + bNorm * 0.9503041) * 100;
  
  // Normalize by reference white (D65)
  x /= 95.047;
  y /= 100.000;
  z /= 108.883;
  
  // XYZ to LAB
  const delta = 6/29;
  const deltaCube = delta * delta * delta;
  const factor = 1 / (3 * delta * delta);
  
  x = x > deltaCube ? Math.pow(x, 1/3) : factor * x + 16/116;
  y = y > deltaCube ? Math.pow(y, 1/3) : factor * y + 16/116;
  z = z > deltaCube ? Math.pow(z, 1/3) : factor * z + 16/116;
  
  const L = (116 * y) - 16;
  const a = 500 * (x - y);
  const bVal = 200 * (y - z);
  
  return [L, a, bVal];
}

/**
 * Convert LAB to RGB color space
 * 
 * @param {number} L - Lightness (0-100)
 * @param {number} a - Green-Red axis
 * @param {number} b - Blue-Yellow axis
 * @returns {[number, number, number]} [R, G, B] clamped to (0-255)
 */
export function labToRgb(L, a, b) {
  // LAB to XYZ
  let y = (L + 16) / 116;
  let x = a / 500 + y;
  let z = y - b / 200;
  
  const delta = 6/29;
  const deltaCube = delta * delta * delta;
  const factor = 3 * delta * delta;
  
  const y3 = y * y * y;
  const x3 = x * x * x;
  const z3 = z * z * z;
  
  y = y3 > deltaCube ? y3 : (y - 16/116) * factor;
  x = x3 > deltaCube ? x3 : (x - 16/116) * factor;
  z = z3 > deltaCube ? z3 : (z - 16/116) * factor;
  
  // Denormalize by reference white
  x *= 95.047;
  y *= 100.000;
  z *= 108.883;
  
  // Scale back to [0, 1]
  x /= 100;
  y /= 100;
  z /= 100;
  
  // XYZ to linear RGB
  let r = x * 3.2404542 + y * -1.5371385 + z * -0.4985314;
  let g = x * -0.9692660 + y * 1.8760108 + z * 0.0415560;
  let bVal = x * 0.0556434 + y * -0.2040259 + z * 1.0572252;
  
  // Linear RGB to sRGB (gamma correction)
  r = r > 0.0031308 ? 1.055 * Math.pow(r, 1/2.4) - 0.055 : 12.92 * r;
  g = g > 0.0031308 ? 1.055 * Math.pow(g, 1/2.4) - 0.055 : 12.92 * g;
  bVal = bVal > 0.0031308 ? 1.055 * Math.pow(bVal, 1/2.4) - 0.055 : 12.92 * bVal;
  
  // Clamp and convert to [0, 255]
  return [
    Math.max(0, Math.min(255, Math.round(r * 255))),
    Math.max(0, Math.min(255, Math.round(g * 255))),
    Math.max(0, Math.min(255, Math.round(bVal * 255)))
  ];
}

/**
 * Calculate perceptual color difference using CIEDE2000
 * 
 * This is the industry standard for perceptual color distance.
 * Returns a value where:
 * - dE < 1.0: Not perceptible by human eyes
 * - dE 1-2: Perceptible through close observation
 * - dE 2-10: Perceptible at a glance
 * - dE > 10: Colors are very different
 * 
 * @param {[number, number, number]} lab1 - First LAB color
 * @param {[number, number, number]} lab2 - Second LAB color
 * @returns {number} Perceptual distance
 */
export function deltaE2000(lab1, lab2) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  
  // Calculate chroma and hue
  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const avgC = (C1 + C2) / 2;
  
  // Calculate G factor for a' adjustment
  const G = 0.5 * (1 - Math.sqrt(Math.pow(avgC, 7) / (Math.pow(avgC, 7) + Math.pow(25, 7))));
  
  const a1Prime = (1 + G) * a1;
  const a2Prime = (1 + G) * a2;
  
  const C1Prime = Math.sqrt(a1Prime * a1Prime + b1 * b1);
  const C2Prime = Math.sqrt(a2Prime * a2Prime + b2 * b2);
  
  const h1Prime = Math.atan2(b1, a1Prime) * 180 / Math.PI;
  const h2Prime = Math.atan2(b2, a2Prime) * 180 / Math.PI;
  
  const h1 = h1Prime < 0 ? h1Prime + 360 : h1Prime;
  const h2 = h2Prime < 0 ? h2Prime + 360 : h2Prime;
  
  // Calculate differences
  const dL = L2 - L1;
  const dC = C2Prime - C1Prime;
  
  let dh;
  if (C1Prime * C2Prime === 0) {
    dh = 0;
  } else if (Math.abs(h2 - h1) <= 180) {
    dh = h2 - h1;
  } else if (h2 - h1 > 180) {
    dh = h2 - h1 - 360;
  } else {
    dh = h2 - h1 + 360;
  }
  
  const dH = 2 * Math.sqrt(C1Prime * C2Prime) * Math.sin(dh * Math.PI / 360);
  
  // Calculate averages
  const avgL = (L1 + L2) / 2;
  const avgCPrime = (C1Prime + C2Prime) / 2;
  
  let avgH;
  if (C1Prime * C2Prime === 0) {
    avgH = h1 + h2;
  } else if (Math.abs(h1 - h2) <= 180) {
    avgH = (h1 + h2) / 2;
  } else if (h1 + h2 < 360) {
    avgH = (h1 + h2 + 360) / 2;
  } else {
    avgH = (h1 + h2 - 360) / 2;
  }
  
  const T = 1 - 0.17 * Math.cos((avgH - 30) * Math.PI / 180) +
            0.24 * Math.cos(2 * avgH * Math.PI / 180) +
            0.32 * Math.cos((3 * avgH + 6) * Math.PI / 180) -
            0.20 * Math.cos((4 * avgH - 63) * Math.PI / 180);
  
  const SL = 1 + (0.015 * Math.pow(avgL - 50, 2)) / Math.sqrt(20 + Math.pow(avgL - 50, 2));
  const SC = 1 + 0.045 * avgCPrime;
  const SH = 1 + 0.015 * avgCPrime * T;
  
  const RT = -2 * Math.sqrt(Math.pow(avgCPrime, 7) / (Math.pow(avgCPrime, 7) + Math.pow(25, 7))) *
             Math.sin(60 * Math.PI / 180 * Math.exp(-Math.pow((avgH - 275) / 25, 2)));
  
  // Final calculation
  const kL = 1.0, kC = 1.0, kH = 1.0;
  
  const dE = Math.sqrt(
    Math.pow(dL / (kL * SL), 2) +
    Math.pow(dC / (kC * SC), 2) +
    Math.pow(dH / (kH * SH), 2) +
    RT * (dC / (kC * SC)) * (dH / (kH * SH))
  );
  
  return dE;
}

/**
 * Batch convert RGB pixels to LAB
 * Optimized for large arrays
 * 
 * @param {Array<[number, number, number]>} pixels - Array of RGB pixels
 * @returns {Array<[number, number, number]>} Array of LAB pixels
 */
export function batchRgbToLab(pixels) {
  const result = new Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) {
    result[i] = rgbToLab(pixels[i][0], pixels[i][1], pixels[i][2]);
  }
  return result;
}

/**
 * Find closest color from palette
 * 
 * @param {[number, number, number]} pixelLab - Pixel in LAB space
 * @param {Array<[number, number, number]>} paletteLab - Palette in LAB space
 * @returns {number} Index of closest color
 */
export function findClosestColor(pixelLab, paletteLab) {
  let minDist = Infinity;
  let bestIdx = 0;
  
  for (let i = 0; i < paletteLab.length; i++) {
    const dist = deltaE2000(pixelLab, paletteLab[i]);
    if (dist < minDist) {
      minDist = dist;
      bestIdx = i;
    }
  }
  
  return bestIdx;
}
