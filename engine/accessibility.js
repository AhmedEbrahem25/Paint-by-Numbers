/**
 * Accessibility & Print Safety
 * 
 * Print safety settings and color handling
 */

/**
 * Print safety settings
 */
export const PRINT_SAFETY = {
  minFontSize: 8,           // Minimum readable font size (points)
  recommendedFontSize: 10,  // Recommended font size
  maxFontSize: 24,          // Maximum font size
  minLineWidth: 0.5,        // Minimum line width (mm)
  recommendedLineWidth: 0.75, // Recommended line width
  maxLineWidth: 2.0,        // Maximum line width
  minContrastRatio: 4.5,    // WCAG AA minimum contrast
  highContrastRatio: 7.0    // WCAG AAA contrast
};

/**
 * Calculate relative luminance (WCAG formula)
 * 
 * @param {Array<number>} rgb - RGB color [0-255]
 * @returns {number} Relative luminance [0-1]
 */
function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map(c => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Calculate contrast ratio between two colors
 * 
 * @param {Array<number>} rgb1 - First RGB color
 * @param {Array<number>} rgb2 - Second RGB color
 * @returns {number} Contrast ratio (1-21)
 */
export function getContrastRatio(rgb1, rgb2) {
  const lum1 = relativeLuminance(rgb1);
  const lum2 = relativeLuminance(rgb2);
  
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Enforce minimum font size based on region size
 * 
 * Automatically scales font to ensure readability while fitting in region.
 * 
 * @param {number} regionSize - Region size in pixels
 * @param {number} baseSize - Base font size
 * @returns {number} Adjusted font size
 */
export function getReadableFontSize(regionSize, baseSize = 10) {
  // Calculate recommended size based on region area
  const area = regionSize;
  
  if (area < 100) {
    return 0; // Region too small for text
  } else if (area < 200) {
    return Math.max(PRINT_SAFETY.minFontSize, 8);
  } else if (area < 500) {
    return Math.max(PRINT_SAFETY.minFontSize, 10);
  } else if (area < 1000) {
    return Math.max(PRINT_SAFETY.minFontSize, 12);
  } else {
    return Math.min(
      Math.max(PRINT_SAFETY.minFontSize, baseSize),
      PRINT_SAFETY.maxFontSize
    );
  }
}

/**
 * Get appropriate line width based on image size and print requirements
 * 
 * @param {number} imageWidth - Image width in pixels
 * @param {number} imageHeight - Image height in pixels
 * @param {number} targetPrintWidth - Target print width in mm
 * @returns {number} Line width in pixels
 */
export function getPrintSafeLineWidth(imageWidth, imageHeight, targetPrintWidth = 200) {
  // Calculate pixels per mm at target print size
  const pxPerMm = imageWidth / targetPrintWidth;
  
  // Convert minimum line width from mm to pixels
  const minWidthPx = PRINT_SAFETY.minLineWidth * pxPerMm;
  const recommendedWidthPx = PRINT_SAFETY.recommendedLineWidth * pxPerMm;
  
  // Ensure at least 1 pixel, but prefer recommended width
  return Math.max(1, Math.round(recommendedWidthPx));
}

/**
 * Colorblind-safe palette transformations
 * 
 * Simulates different types of color blindness and adjusts palette.
 */

/**
 * Deuteranopia (red-green colorblind) safe palette
 * Uses blues, yellows, and purples instead of red-green
 */
export const COLORBLIND_SAFE_ADJUSTMENTS = {
  deuteranopia: (rgb) => {
    // Shift reds toward oranges/browns, greens toward blues
    const [r, g, b] = rgb;
    return [
      r * 0.625 + g * 0.375,
      r * 0.7 + g * 0.3,
      b
    ];
  },
  
  protanopia: (rgb) => {
    // Similar to deuteranopia
    const [r, g, b] = rgb;
    return [
      r * 0.567 + g * 0.433,
      r * 0.558 + g * 0.442,
      b * 0.242 + g * 0.758
    ];
  },
  
  tritanopia: (rgb) => {
    // Blue-yellow colorblind
    const [r, g, b] = rgb;
    return [
      r * 0.95 + g * 0.05,
      g * 0.433 + b * 0.567,
      g * 0.475 + b * 0.525
    ];
  }
};

/**
 * Apply colorblind-safe transformation to palette
 * 
 * @param {Array<Object>} palette - Original palette
 * @param {string} type - Colorblind type (deuteranopia, protanopia, tritanopia)
 * @returns {Array<Object>} Adjusted palette
 */
export function applyColorblindSafeTransform(palette, type = 'deuteranopia') {
  const transform = COLORBLIND_SAFE_ADJUSTMENTS[type];
  
  if (!transform) {
    throw new Error(`Unknown colorblind type: ${type}`);
  }
  
  return palette.map(color => {
    const adjusted = transform(color.rgb).map(c => Math.round(Math.max(0, Math.min(255, c))));
    
    return {
      ...color,
      rgb: adjusted,
      hex: '#' + adjusted.map(c => c.toString(16).padStart(2, '0')).join('')
    };
  });
}

/**
 * Validate palette for print safety
 * 
 * Checks:
 * - Sufficient contrast between adjacent colors
 * - No pure white or pure black (avoid printing issues)
 * - Colors distinguishable in grayscale
 * 
 * @param {Array<Object>} palette - Color palette
 * @returns {Object} Validation results
 */
export function validatePalettePrintSafety(palette) {
  const issues = [];
  const warnings = [];
  
  // Check for pure white/black
  palette.forEach((color, idx) => {
    const [r, g, b] = color.rgb;
    
    if (r === 255 && g === 255 && b === 255) {
      warnings.push(`Color ${idx + 1} is pure white - may cause printing issues`);
    }
    
    if (r === 0 && g === 0 && b === 0) {
      warnings.push(`Color ${idx + 1} is pure black - may cause printing issues`);
    }
  });
  
  // Check contrast between adjacent colors
  for (let i = 0; i < palette.length - 1; i++) {
    for (let j = i + 1; j < palette.length; j++) {
      const contrast = getContrastRatio(palette[i].rgb, palette[j].rgb);
      
      if (contrast < 1.5) {
        issues.push(
          `Colors ${i + 1} and ${j + 1} have very low contrast (${contrast.toFixed(2)})`
        );
      }
    }
  }
  
  // Check grayscale distinguishability
  const grayscaleValues = palette.map(c => relativeLuminance(c.rgb));
  const uniqueGrayscale = new Set(grayscaleValues.map(v => Math.round(v * 100)));
  
  if (uniqueGrayscale.size < palette.length * 0.7) {
    warnings.push(
      'Some colors may be hard to distinguish in grayscale printing'
    );
  }
  
  return {
    valid: issues.length === 0,
    issues,
    warnings,
    contrastScore: issues.length === 0 ? 'PASS' : 'FAIL'
  };
}

/**
 * Optimize palette for printing
 * 
 * Adjusts colors to avoid pure white/black and improve contrast.
 * 
 * @param {Array<Object>} palette - Original palette
 * @returns {Array<Object>} Optimized palette
 */
export function optimizePaletteForPrint(palette) {
  return palette.map(color => {
    let [r, g, b] = color.rgb;
    
    // Avoid pure white (use off-white)
    if (r === 255 && g === 255 && b === 255) {
      r = g = b = 250;
    }
    
    // Avoid pure black (use near-black)
    if (r === 0 && g === 0 && b === 0) {
      r = g = b = 10;
    }
    
    // Slightly increase contrast for very light colors
    const luminance = relativeLuminance([r, g, b]);
    if (luminance > 0.9) {
      const factor = 0.95;
      r = Math.round(r * factor);
      g = Math.round(g * factor);
      b = Math.round(b * factor);
    }
    
    return {
      ...color,
      rgb: [r, g, b],
      hex: '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('')
    };
  });
}

/**
 * Get high-contrast outline color for a given background
 * 
 * Ensures outlines are always visible.
 * 
 * @param {Array<number>} backgroundColor - Background RGB
 * @returns {Array<number>} Outline RGB (black or white)
 */
export function getHighContrastOutline(backgroundColor) {
  const luminance = relativeLuminance(backgroundColor);
  
  // Use white outline on dark backgrounds, black on light
  return luminance > 0.5 ? [0, 0, 0] : [255, 255, 255];
}

/**
 * Rendering options for maximum readability
 */
export const ACCESSIBLE_RENDER_OPTIONS = {
  // Numbered view
  numbered: {
    lineWidth: 2,
    fontSize: 12,
    numberBackground: true,
    minRegionSizeForNumber: 100,
    minDistanceFromEdge: 3,
    outlineColor: [0, 0, 0], // Black outlines
    backgroundColor: [255, 255, 255] // White background
  },
  
  // High contrast view
  highContrast: {
    lineWidth: 3,
    fontSize: 14,
    numberBackground: true,
    minRegionSizeForNumber: 50,
    minDistanceFromEdge: 4,
    outlineColor: [0, 0, 0],
    backgroundColor: [255, 255, 255],
    boldOutlines: true
  },
  
  // Large print view
  largePrint: {
    lineWidth: 4,
    fontSize: 18,
    numberBackground: true,
    minRegionSizeForNumber: 30,
    minDistanceFromEdge: 5,
    outlineColor: [0, 0, 0],
    backgroundColor: [255, 255, 255],
    boldNumbers: true
  }
};
