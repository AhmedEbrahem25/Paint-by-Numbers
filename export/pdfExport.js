/**
 * PDF Export
 *
 * Exports data to PDF format
 * Requires jsPDF library
 */

/**
 * Safely get jsPDF constructor with proper error handling
 *
 * This function ensures jsPDF is accessed only at execution time,
 * not at module scope, preventing temporal dead zone issues.
 *
 * @param {number} timeout - Max wait time in ms (default: 5000)
 * @returns {Promise<Function>} jsPDF constructor
 * @throws {Error} If jsPDF fails to load within timeout
 */
async function getJsPDF(timeout = 5000) {
  const startTime = Date.now();

  // Poll for jsPDF availability with timeout
  while (Date.now() - startTime < timeout) {
    // Check if window.jspdf exists and has jsPDF constructor
    if (typeof window !== 'undefined' &&
        window.jspdf &&
        typeof window.jspdf.jsPDF === 'function') {
      return window.jspdf.jsPDF;
    }

    // Wait 50ms before next check
    await new Promise(resolve => setTimeout(resolve, 50));
  }

  // Timeout reached - provide helpful error message
  throw new Error(
    'jsPDF library not loaded. Please ensure:\n' +
    '1. <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script> is in index.html\n' +
    '2. The script loads before PDF export is attempted\n' +
    '3. No network issues preventing CDN access\n' +
    '4. Check browser console for CDN loading errors'
  );
}

/**
 * Check if jsPDF is immediately available (synchronous)
 *
 * @returns {boolean} True if jsPDF is ready
 */
export function isJsPDFReady() {
  return typeof window !== 'undefined' &&
         window.jspdf &&
         typeof window.jspdf.jsPDF === 'function';
}

/**
 * Paper sizes in mm
 */
const PAPER_SIZES = {
  a4: { width: 210, height: 297 },
  a3: { width: 297, height: 420 },
  letter: { width: 215.9, height: 279.4 },
  tabloid: { width: 279.4, height: 431.8 }
};

/**
 * Print quality settings
 */
const QUALITY_SETTINGS = {
  minFontSize: 8,
  defaultFontSize: 10,
  minLineWidth: 0.5,
  defaultLineWidth: 0.75,
  targetDPI: 300
};

/**
 * Add crop marks to PDF page
 * 
 * Crop marks indicate where to trim the paper.
 * 
 * @param {jsPDF} pdf - PDF document
 * @param {number} pageWidth - Page width in mm
 * @param {number} pageHeight - Page height in mm
 * @param {number} bleed - Bleed size in mm (default: 3mm)
 */
function addCropMarks(pdf, pageWidth, pageHeight, bleed = 3) {
  const markLength = 10;
  const offset = bleed;
  
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.25);
  
  // Top-left
  pdf.line(offset, offset + markLength, offset, offset);
  pdf.line(offset, offset, offset + markLength, offset);
  
  // Top-right
  pdf.line(pageWidth - offset - markLength, offset, pageWidth - offset, offset);
  pdf.line(pageWidth - offset, offset, pageWidth - offset, offset + markLength);
  
  // Bottom-left
  pdf.line(offset, pageHeight - offset - markLength, offset, pageHeight - offset);
  pdf.line(offset, pageHeight - offset, offset + markLength, pageHeight - offset);
  
  // Bottom-right
  pdf.line(pageWidth - offset - markLength, pageHeight - offset, pageWidth - offset, pageHeight - offset);
  pdf.line(pageWidth - offset, pageHeight - offset, pageWidth - offset, pageHeight - offset - markLength);
}

/**
 * Add registration marks (for CMYK alignment)
 * 
 * @param {jsPDF} pdf - PDF document
 * @param {number} pageWidth - Page width in mm
 * @param {number} pageHeight - Page height in mm
 */
function addRegistrationMarks(pdf, pageWidth, pageHeight) {
  const markRadius = 3;
  const positions = [
    [pageWidth / 2, 5],
    [5, pageHeight / 2],
    [pageWidth - 5, pageHeight / 2],
    [pageWidth / 2, pageHeight - 5]
  ];
  
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.5);
  
  positions.forEach(([x, y]) => {
    // Outer circle
    pdf.circle(x, y, markRadius);
    
    // Inner circle
    pdf.circle(x, y, markRadius / 2);
    
    // Crosshair
    pdf.line(x - markRadius, y, x + markRadius, y);
    pdf.line(x, y - markRadius, x, y + markRadius);
  });
}

/**
 * Create color palette table
 * 
 * @param {jsPDF} pdf - PDF document
 * @param {Array} palette - Color palette
 * @param {number} startY - Starting Y position
 */
function createPaletteTable(pdf, palette, startY = 40) {
  pdf.setFontSize(10);
  
  const colWidth = [15, 60, 40, 50];
  const rowHeight = 10;
  let y = startY;
  
  // Header
  pdf.setFillColor(200, 200, 200);
  pdf.rect(20, y, colWidth.reduce((a, b) => a + b), rowHeight, 'F');
  
  pdf.setFont('helvetica', 'bold');
  pdf.text('#', 22, y + 7);
  pdf.text('Color Name', 42, y + 7);
  pdf.text('HEX', 107, y + 7);
  pdf.text('RGB', 152, y + 7);
  
  y += rowHeight;
  
  // Rows
  pdf.setFont('helvetica', 'normal');
  
  palette.forEach((color, idx) => {
    // Alternating row colors
    if (idx % 2 === 0) {
      pdf.setFillColor(245, 245, 245);
      pdf.rect(20, y, colWidth.reduce((a, b) => a + b), rowHeight, 'F');
    }
    
    // Number
    pdf.text(color.id.toString(), 22, y + 7);
    
    // Color swatch
    pdf.setFillColor(color.rgb[0], color.rgb[1], color.rgb[2]);
    pdf.rect(42, y + 2, 8, 6, 'F');
    pdf.setDrawColor(0);
    pdf.rect(42, y + 2, 8, 6, 'S');
    
    // Name
    pdf.setTextColor(0);
    pdf.text(color.name, 55, y + 7);
    
    // HEX
    pdf.text(color.hex.toUpperCase(), 107, y + 7);
    
    // RGB
    pdf.text(`${color.rgb[0]}, ${color.rgb[1]}, ${color.rgb[2]}`, 152, y + 7);
    
    y += rowHeight;
    
    // New page if needed
    if (y > 270 && idx < palette.length - 1) {
      pdf.addPage();
      y = 20;
    }
  });
}

/**
 * Add painting instructions page
 * 
 * @param {jsPDF} pdf - PDF document
 */
function addInstructionsPage(pdf) {
  pdf.setFontSize(16);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Painting Instructions', 105, 20, { align: 'center' });
  
  pdf.setFontSize(11);
  pdf.setFont('helvetica', 'normal');
  
  const instructions = [
    {
      title: '1. Materials Needed',
      items: [
        'Acrylic or oil paints matching the color palette',
        'Assorted paint brushes (fine, medium, broad)',
        'Palette for mixing colors',
        'Water cup (for acrylics) or paint thinner (for oils)',
        'Paper towels or cloth',
        'Easel or flat surface'
      ]
    },
    {
      title: '2. Preparation',
      items: [
        'Print the numbered canvas on quality paper or canvas',
        'Organize your paints by number',
        'Set up good lighting',
        'Prepare your workspace with protective covering'
      ]
    },
    {
      title: '3. Painting Technique',
      items: [
        'Start with larger areas to get comfortable',
        'Work from top to bottom to avoid smudging',
        'Paint one color at a time to minimize brush cleaning',
        'Use fine brushes for small areas',
        'Apply 2-3 thin coats rather than one thick coat'
      ]
    },
    {
      title: '4. Tips for Best Results',
      items: [
        'Keep edges clean for professional look',
        'Let each section dry before painting adjacent areas',
        'Use the color reference page to check accuracy',
        'Take breaks to avoid eye strain',
        'Work in well-ventilated area'
      ]
    },
    {
      title: '5. Finishing',
      items: [
        'Allow painting to dry completely (24-48 hours)',
        'Optional: Apply varnish for protection',
        'Frame your masterpiece!',
        'Sign and date your work'
      ]
    }
  ];
  
  let y = 35;
  
  instructions.forEach(section => {
    pdf.setFont('helvetica', 'bold');
    pdf.text(section.title, 20, y);
    y += 7;
    
    pdf.setFont('helvetica', 'normal');
    section.items.forEach(item => {
      pdf.text(`• ${item}`, 25, y);
      y += 6;
    });
    
    y += 5;
  });
  
  // Footer
  pdf.setFontSize(9);
  pdf.setTextColor(128);
  pdf.text('Generated by Paint by Numbers ULTRA', 105, 287, { align: 'center' });
}

/**
 * Export to multi-page PDF
 *
 * Creates a professional PDF package:
 * - Page 1: Numbered canvas with crop marks
 * - Page 2: Colored reference
 * - Page 3: Color palette table
 * - Page 4: Painting instructions
 *
 * IMPORTANT: Requires jsPDF loaded via CDN in index.html
 * <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
 *
 * @param {Object} processedData - Processed image data
 * @param {HTMLCanvasElement} numberedCanvas - Numbered view canvas
 * @param {HTMLCanvasElement} coloredCanvas - Colored view canvas
 * @param {Object} options - Export options
 * @returns {Promise<void>}
 */
export async function exportToPDF(processedData, numberedCanvas, coloredCanvas, options = {}) {
  const {
    paperSize = 'a4',
    orientation = 'portrait',
    includeCropMarks = true,
    includeRegistrationMarks = false,
    quality = 0.95
  } = options;

  // Safely get jsPDF constructor with timeout and proper error handling
  // This prevents temporal dead zone issues and ensures CDN script is loaded
  const jsPDF = await getJsPDF();

  const paper = PAPER_SIZES[paperSize];

  // Apply orientation
  const pageWidth = orientation === 'landscape' ? Math.max(paper.width, paper.height) : Math.min(paper.width, paper.height);
  const pageHeight = orientation === 'landscape' ? Math.min(paper.width, paper.height) : Math.max(paper.width, paper.height);

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [pageWidth, pageHeight]
  });
  
  // PAGE 1: Numbered Canvas
  pdf.setFontSize(16);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Paint by Numbers - Numbered Canvas', pageWidth / 2, 15, { align: 'center' });

  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Paper: ${paperSize.toUpperCase()} ${orientation}`, pageWidth / 2, 22, { align: 'center' });

  if (includeCropMarks) {
    addCropMarks(pdf, pageWidth, pageHeight);
  }

  if (includeRegistrationMarks) {
    addRegistrationMarks(pdf, pageWidth, pageHeight);
  }

  // Add numbered canvas image
  const margin = 20;
  const availableWidth = pageWidth - 2 * margin;
  const availableHeight = pageHeight - 45;
  
  const scale = Math.min(
    availableWidth / numberedCanvas.width,
    availableHeight / numberedCanvas.height
  );
  
  const imgWidth = numberedCanvas.width * scale;
  const imgHeight = numberedCanvas.height * scale;
  const x = (pageWidth - imgWidth) / 2;
  const y = 28;

  const numberedDataUrl = numberedCanvas.toDataURL('image/jpeg', quality);
  pdf.addImage(numberedDataUrl, 'JPEG', x, y, imgWidth, imgHeight);

  // PAGE 2: Colored Reference
  pdf.addPage();
  pdf.setFontSize(16);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Paint by Numbers - Color Reference', pageWidth / 2, 15, { align: 'center' });

  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  pdf.text('Use this as a guide for matching colors', pageWidth / 2, 22, { align: 'center' });

  const coloredDataUrl = coloredCanvas.toDataURL('image/jpeg', quality);
  pdf.addImage(coloredDataUrl, 'JPEG', x, y, imgWidth, imgHeight);
  
  // PAGE 3: Color Palette
  pdf.addPage();
  pdf.setFontSize(16);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Color Palette & Shopping List', pageWidth / 2, 15, { align: 'center' });

  pdf.setFontSize(10);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Total Colors: ${processedData.palette.length} | Canvas: ${processedData.width}×${processedData.height}px | Regions: ${processedData.numRegions}`, 20, 25);
  pdf.text('Use these colors to match your paint supplies', 20, 32);
  
  createPaletteTable(pdf, processedData.palette);
  
  // PAGE 4: Instructions
  pdf.addPage();
  addInstructionsPage(pdf);
  
  // Add metadata
  pdf.setProperties({
    title: 'Paint by Numbers Artwork',
    subject: 'Custom Paint by Numbers Kit',
    author: 'Paint by Numbers ULTRA',
    keywords: 'paint, art, diy, creative',
    creator: 'Paint by Numbers ULTRA v3.0'
  });
  
  // Save
  pdf.save(`paint-by-numbers-${Date.now()}.pdf`);
}

/**
 * Export simplified single-page PDF
 *
 * @param {HTMLCanvasElement} canvas - Canvas to export
 * @param {string} paperSize - Paper size
 * @returns {Promise<void>}
 */
export async function exportSimplePDF(canvas, paperSize = 'a4') {
  // Safely get jsPDF constructor with timeout and proper error handling
  const jsPDF = await getJsPDF();

  const paper = PAPER_SIZES[paperSize];
  
  const pdf = new jsPDF({
    orientation: paper.width > paper.height ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [paper.width, paper.height]
  });
  
  const margin = 10;
  const availableWidth = paper.width - 2 * margin;
  const availableHeight = paper.height - 2 * margin;
  
  const scale = Math.min(
    availableWidth / canvas.width,
    availableHeight / canvas.height
  );
  
  const imgWidth = canvas.width * scale;
  const imgHeight = canvas.height * scale;
  const x = (paper.width - imgWidth) / 2;
  const y = (paper.height - imgHeight) / 2;
  
  const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
  pdf.addImage(dataUrl, 'JPEG', x, y, imgWidth, imgHeight);
  
  pdf.save(`paint-by-numbers-${Date.now()}.pdf`);
}
