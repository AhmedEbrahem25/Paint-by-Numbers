/**
 * Image Filters
 * 
 * Production-grade image filters for preprocessing and artistic effects.
 * All filters are optimized for large images and use separable convolutions
 * where possible.
 */

/**
 * Bilateral Filter
 * 
 * Edge-preserving smoothing filter. Blurs uniform regions while maintaining
 * sharp edges. Essential for reducing noise before color quantization.
 * 
 * Algorithm:
 * - For each pixel, sample neighborhood
 * - Weight neighbors by spatial distance (Gaussian)
 * - Weight neighbors by color similarity (Gaussian in color space)
 * - Combined weight = spatial_weight × range_weight
 * 
 * Time complexity: O(n × r²) where r = kernel radius
 * 
 * @param {ImageData} imageData - Input image
 * @param {number} spatialSigma - Spatial Gaussian sigma (typical: 5-10)
 * @param {number} rangeSigma - Range Gaussian sigma (typical: 0.05-0.2)
 * @returns {ImageData} Filtered image
 */
export function bilateralFilter(imageData, spatialSigma = 7, rangeSigma = 0.1) {
  const { width, height, data } = imageData;
  const output = new Uint8ClampedArray(data.length);
  
  const kernelRadius = Math.ceil(spatialSigma * 2);
  const twoSpatialSigmaSq = 2 * spatialSigma * spatialSigma;
  const twoRangeSigmaSq = 2 * rangeSigma * rangeSigma * 255 * 255; // Scale for RGB range
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      
      let sumR = 0, sumG = 0, sumB = 0, totalWeight = 0;
      
      const centerR = data[idx];
      const centerG = data[idx + 1];
      const centerB = data[idx + 2];
      
      for (let ky = -kernelRadius; ky <= kernelRadius; ky++) {
        const ny = y + ky;
        if (ny < 0 || ny >= height) continue;
        
        for (let kx = -kernelRadius; kx <= kernelRadius; kx++) {
          const nx = x + kx;
          if (nx < 0 || nx >= width) continue;
          
          const nidx = (ny * width + nx) * 4;
          
          // Spatial weight (Gaussian of distance)
          const spatialDist = kx * kx + ky * ky;
          const spatialWeight = Math.exp(-spatialDist / twoSpatialSigmaSq);
          
          // Range weight (Gaussian of color difference)
          const dr = data[nidx] - centerR;
          const dg = data[nidx + 1] - centerG;
          const db = data[nidx + 2] - centerB;
          const colorDist = dr * dr + dg * dg + db * db;
          const rangeWeight = Math.exp(-colorDist / twoRangeSigmaSq);
          
          const weight = spatialWeight * rangeWeight;
          
          sumR += data[nidx] * weight;
          sumG += data[nidx + 1] * weight;
          sumB += data[nidx + 2] * weight;
          totalWeight += weight;
        }
      }
      
      output[idx] = sumR / totalWeight;
      output[idx + 1] = sumG / totalWeight;
      output[idx + 2] = sumB / totalWeight;
      output[idx + 3] = data[idx + 3]; // Preserve alpha
    }
  }
  
  return new ImageData(output, width, height);
}

/**
 * Oil Painting Effect
 * 
 * Creates painterly effect by finding most common color in neighborhood.
 * 
 * Algorithm:
 * - For each pixel, sample circular neighborhood
 * - Quantize colors to ~20 levels per channel (creates paint-like values)
 * - Find dominant quantized color via histogram
 * - Apply dominant color (creates brush stroke effect)
 * 
 * @param {ImageData} imageData - Input image
 * @param {number} intensity - Effect strength (10-100)
 * @returns {ImageData} Oil-painted image
 */
export function oilPaintingFilter(imageData, intensity) {
  const { width, height, data } = imageData;
  const output = new Uint8ClampedArray(data.length);
  
  // Map intensity to brush size
  const radius = Math.max(1, Math.floor(intensity / 15));
  const quantizationLevel = 20; // 20 levels per channel = ~8000 total colors
  
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      
      // Histogram of quantized colors in neighborhood
      const histogram = new Map();
      
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          
          // Circular neighborhood
          if (dx * dx + dy * dy > radius * radius) continue;
          
          const nidx = (ny * width + nx) * 4;
          
          // Quantize color
          const qR = Math.floor(data[nidx] / quantizationLevel);
          const qG = Math.floor(data[nidx + 1] / quantizationLevel);
          const qB = Math.floor(data[nidx + 2] / quantizationLevel);
          const key = `${qR},${qG},${qB}`;
          
          // Build histogram
          const current = histogram.get(key) || { count: 0, r: 0, g: 0, b: 0 };
          current.count++;
          current.r += data[nidx];
          current.g += data[nidx + 1];
          current.b += data[nidx + 2];
          histogram.set(key, current);
        }
      }
      
      // Find most common color
      let maxCount = 0;
      let dominantColor = { r: data[idx], g: data[idx + 1], b: data[idx + 2] };
      
      for (const entry of histogram.values()) {
        if (entry.count > maxCount) {
          maxCount = entry.count;
          dominantColor = {
            r: entry.r / entry.count,
            g: entry.g / entry.count,
            b: entry.b / entry.count
          };
        }
      }
      
      output[idx] = dominantColor.r;
      output[idx + 1] = dominantColor.g;
      output[idx + 2] = dominantColor.b;
      output[idx + 3] = data[idx + 3];
    }
  }
  
  return new ImageData(output, width, height);
}

/**
 * Watercolor Effect
 * 
 * Creates soft, flowing watercolor appearance.
 * 
 * Algorithm:
 * - Apply Gaussian blur (simulates color bleeding)
 * - Reduce contrast (creates dreamy effect)
 * - Slightly increase brightness in highlights
 * - Use larger kernel for higher intensity
 * 
 * @param {ImageData} imageData - Input image
 * @param {number} intensity - Effect strength (10-100)
 * @returns {ImageData} Watercolor image
 */
export function watercolorFilter(imageData, intensity) {
  const { width, height, data } = imageData;
  const output = new Uint8ClampedArray(data.length);
  
  const blurRadius = Math.max(1, Math.floor(intensity / 12));
  const contrastReduction = 0.85 - (intensity / 1000); // 0.75-0.85
  
  // Gaussian blur
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      
      let sumR = 0, sumG = 0, sumB = 0, totalWeight = 0;
      
      for (let dy = -blurRadius; dy <= blurRadius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        
        for (let dx = -blurRadius; dx <= blurRadius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          
          const nidx = (ny * width + nx) * 4;
          
          // Gaussian weight
          const dist = dx * dx + dy * dy;
          const weight = Math.exp(-dist / (2 * blurRadius * blurRadius));
          
          sumR += data[nidx] * weight;
          sumG += data[nidx + 1] * weight;
          sumB += data[nidx + 2] * weight;
          totalWeight += weight;
        }
      }
      
      // Blurred color
      let r = sumR / totalWeight;
      let g = sumG / totalWeight;
      let b = sumB / totalWeight;
      
      // Reduce contrast (move toward midpoint 128)
      r = 128 + (r - 128) * contrastReduction;
      g = 128 + (g - 128) * contrastReduction;
      b = 128 + (b - 128) * contrastReduction;
      
      // Slight brightness boost in highlights
      if (r > 150) r = Math.min(255, r * 1.05);
      if (g > 150) g = Math.min(255, g * 1.05);
      if (b > 150) b = Math.min(255, b * 1.05);
      
      output[idx] = r;
      output[idx + 1] = g;
      output[idx + 2] = b;
      output[idx + 3] = data[idx + 3];
    }
  }
  
  return new ImageData(output, width, height);
}

/**
 * Sketch Effect (Sobel Edge Detection)
 * 
 * Creates pencil sketch appearance using edge detection.
 * 
 * Algorithm:
 * - Convert to grayscale
 * - Apply Sobel operator (gradient in x and y)
 * - Calculate gradient magnitude
 * - Threshold based on intensity
 * - Invert (white background, black lines)
 * 
 * @param {ImageData} imageData - Input image
 * @param {number} intensity - Edge sensitivity (10-100)
 * @returns {ImageData} Sketch image
 */
export function sketchFilter(imageData, intensity) {
  const { width, height, data } = imageData;
  const output = new Uint8ClampedArray(data.length);
  
  // Convert intensity to threshold (lower intensity = more edges)
  const threshold = 150 - intensity;
  
  // Sobel kernels
  const sobelX = [
    [-1, 0, 1],
    [-2, 0, 2],
    [-1, 0, 1]
  ];
  
  const sobelY = [
    [-1, -2, -1],
    [ 0,  0,  0],
    [ 1,  2,  1]
  ];
  
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      
      let gx = 0, gy = 0;
      
      // Apply Sobel kernels
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const nidx = ((y + ky) * width + (x + kx)) * 4;
          
          // Grayscale value
          const gray = 0.299 * data[nidx] + 0.587 * data[nidx + 1] + 0.114 * data[nidx + 2];
          
          gx += gray * sobelX[ky + 1][kx + 1];
          gy += gray * sobelY[ky + 1][kx + 1];
        }
      }
      
      // Gradient magnitude
      const magnitude = Math.sqrt(gx * gx + gy * gy);
      
      // Threshold and invert
      const edgeValue = magnitude > threshold ? 0 : 255;
      
      output[idx] = edgeValue;
      output[idx + 1] = edgeValue;
      output[idx + 2] = edgeValue;
      output[idx + 3] = 255;
    }
  }
  
  // Handle borders (set to white)
  for (let x = 0; x < width; x++) {
    // Top and bottom rows
    for (const y of [0, height - 1]) {
      const idx = (y * width + x) * 4;
      output[idx] = output[idx + 1] = output[idx + 2] = 255;
      output[idx + 3] = 255;
    }
  }
  
  for (let y = 0; y < height; y++) {
    // Left and right columns
    for (const x of [0, width - 1]) {
      const idx = (y * width + x) * 4;
      output[idx] = output[idx + 1] = output[idx + 2] = 255;
      output[idx + 3] = 255;
    }
  }
  
  return new ImageData(output, width, height);
}

/**
 * Contrast enhancement
 *
 * @param {ImageData} imageData - Input image
 * @param {number} factor - Enhancement factor (1.0 = no change)
 * @returns {ImageData} Enhanced image
 */
export function enhanceContrast(imageData, factor) {
  const { width, height, data } = imageData;
  const output = new Uint8ClampedArray(data.length);

  for (let i = 0; i < data.length; i += 4) {
    // Apply contrast formula: newVal = (oldVal - 128) * factor + 128
    output[i] = Math.max(0, Math.min(255, (data[i] - 128) * factor + 128));
    output[i + 1] = Math.max(0, Math.min(255, (data[i + 1] - 128) * factor + 128));
    output[i + 2] = Math.max(0, Math.min(255, (data[i + 2] - 128) * factor + 128));
    output[i + 3] = data[i + 3];
  }

  return new ImageData(output, width, height);
}

/**
 * Morphological closing (dilation followed by erosion)
 * Smooths region boundaries by filling small gaps and removing noise
 *
 * @param {Uint32Array} labels - Region labels
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @param {number} iterations - Number of iterations (default: 1)
 * @returns {Uint32Array} Smoothed labels
 */
export function smoothBoundaries(labels, width, height, iterations = 1) {
  let current = new Uint32Array(labels);

  for (let iter = 0; iter < iterations; iter++) {
    // Dilation: expand regions
    const dilated = new Uint32Array(current);

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const centerLabel = current[idx];

        // Count neighbor labels
        const neighborLabels = new Map();

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;

            const nIdx = (y + dy) * width + (x + dx);
            const nLabel = current[nIdx];

            neighborLabels.set(nLabel, (neighborLabels.get(nLabel) || 0) + 1);
          }
        }

        // Find most common neighbor
        let maxCount = 0;
        let mostCommon = centerLabel;

        for (const [label, count] of neighborLabels) {
          if (count > maxCount) {
            maxCount = count;
            mostCommon = label;
          }
        }

        dilated[idx] = mostCommon;
      }
    }

    // Erosion: shrink regions back
    const eroded = new Uint32Array(dilated);

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        const centerLabel = dilated[idx];

        // Check if all neighbors have the same label
        let allSame = true;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;

            const nIdx = (y + dy) * width + (x + dx);
            if (dilated[nIdx] !== centerLabel) {
              allSame = false;
              break;
            }
          }
          if (!allSame) break;
        }

        eroded[idx] = allSame ? centerLabel : dilated[idx];
      }
    }

    current = eroded;
  }

  return current;
}
