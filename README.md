# Paint by Numbers ULTRA

> **Image to Paint-by-Numbers Conversion**  
> Production-ready application. Built for professionals and commercial use.

---

## 📌 Quick Start

### System Requirements
- **Node.js:** v18.0.0 or higher
- **npm:** v9.0.0 or higher
- **RAM:** Minimum 4GB (8GB recommended for large images)
- **Supported Browsers:** Chrome, Firefox, Safari, Edge (latest versions)

### Installation & Setup

```bash
# 1. Clone the repository
git clone https://github.com/AhmedEbrahem25/paint-by-numbers.git
cd paint-by-numbers

# 2. Install dependencies
npm install

# ⚠️ IMPORTANT: The node_modules folder must be generated after npm install
# Do NOT commit node_modules to version control
# The .gitignore file already excludes node_modules directory

# 3. Start the development server
npm run dev

# 4. Open in browser
# Navigate to http://localhost:5173
```

### Build for Production

```bash
# Build optimized production bundle
npm run build

# Preview production build locally
npm run preview

# Deploy the dist/ folder to your web server
```

---

## 🎯 Overview

Paint by Numbers converts photographs into paint-by-numbers artworks. The application provides comprehensive image processing with customizable settings for professional results.

**Status:** ✅ Production Ready | **Version:** 3.0 | **Last Updated:** January 2026

## Project Structure

```
paint-by-numbers-ultra/
├── engine/                     # Image processing algorithms
│   ├── colorScience.js         # Color conversion and comparison
│   ├── clustering.js           # Color clustering
│   ├── regions.js              # Region detection and management
│   ├── filters.js              # Image filters
│   ├── numberPlacement.js      # Number positioning
│   ├── advancedSegmentation.js # Contour extraction
│   ├── portraitPipeline.js     # Portrait processing
│   ├── faceDetection.js        # Face detection
│   ├── editHistory.js          # Undo/redo system
│   └── accessibility.js        # Accessibility features
│
├── workers/                    # Web Workers for async processing
│   └── imageProcessor.worker.js
│
├── render/                     # Canvas rendering
│   ├── canvasRenderer.js       # Display rendering
│   └── boundaryRenderer.js     # Boundary rendering
│
├── export/                     # File export formats
│   ├── svgExport.js            # SVG export
│   └── pdfExport.js            # PDF export
│
├── src/                        # React application
│   ├── main.jsx                # Application entry
│   ├── PaintByNumbersUltraV2.jsx # Main component
│   ├── index.css               # Styles
│   └── components/             # React components
│
├── index.html                  # HTML entry point
├── package.json                # Dependencies
├── vite.config.js              # Build configuration
├── tailwind.config.js          # Tailwind configuration
└── README.md                   # This file

**Note:** After running `npm install`, the `node_modules/` directory will be created automatically with all dependencies. This folder should NOT be committed to version control.

## � How to Use

### Basic Workflow

1. **Upload Image**
   - Click "Upload Image" button
   - Select a JPEG or PNG file (2-5MP recommended)
   - Wait for processing to complete

2. **Configure Settings**
   - Adjust color count (3-64 colors)
   - Set minimum region size
   - Enable/disable advanced features
   - Preview results in real-time

3. **Edit Regions (Optional)**
   - Click regions to select them
   - Merge, split, or recolor regions
   - Use undo/redo for non-destructive editing

4. **Export Results**
   - **Print:** Export as PDF (4-page professional package)
   - **Digital:** Export as SVG (scalable vector)
   - **Share:** Download PNG preview

## 🚀 Getting Started

### Prerequisites
- **Node.js** 18+ (download from [nodejs.org](https://nodejs.org))
- **npm** 9+ (comes with Node.js)

### Development Setup

```bash
# Install dependencies (creates node_modules folder)
npm install

# Start development server with hot reload
npm run dev

# Access application at http://localhost:5173
```

### Production Deployment

```bash
# Create optimized production build
npm run build

# This generates a 'dist' folder with production-ready files
# Deploy dist/ folder to your web server or CDN

# Test production build locally
npm run preview
```

---
## 📊 Available Commands

All available npm scripts:

```bash
npm run dev          # Start development server (http://localhost:5173)
npm run build        # Create production build
npm run preview      # Preview production build
npm run test         # Run performance tests
npm run lint         # Check code quality

## 🔧 Configuration

### Environment Variables

Create a `.env` file in the project root (optional):

```env
VITE_API_URL=http://localhost:3000
VITE_MAX_IMAGE_SIZE=10485760
```

### Customization

- **Colors:** Modify color palettes in `engine/accessibility.js`
- **Filters:** Adjust filter parameters in `engine/filters.js`
- **UI Theme:** Customize in `tailwind.config.js`
## 🔬 Technical Details

| Algorithm | Use Case |
|-----------|----------|
| K-Means++ | Color clustering |
| CIEDE2000 | Color comparison |
| Connected Components | Region detection |
| Distance Transform | Number placement |
| Ramer-Douglas-Peucker | SVG optimization |
| Bilateral Filter | Image preprocessing |



## 📄 License

### Setting Up Your Development Environment

1. **Install Node.js**
   - Download from https://nodejs.org (v18+)
   - Verify installation: `node --version`

2. **Clone Repository**
   ```bash
   git clone <repository-url>
   cd paint-by-numbers
   ```

3. **Install Dependencies**
   ```bash
   npm install
   # Creates node_modules folder with all packages
   ```

4. **Start Development Server**
   ```bash
   npm run dev
   # Opens at http://localhost:5173
   ```

5. **Code and Test**
   - Edit files in `src/` and `engine/` folders
   - Changes automatically reload in browser
   - Check console for errors

### Project Workflow

1. Development (`npm run dev`)
2. Test locally
3. Build (`npm run build`)
4. Deploy `dist/` folder

---

## 📄 License

MIT License - Free for commercial and personal use

---

## 📅 Project Information

| Property | Value |
|----------|-------|
| **Version** | 3.0 |
| **Status** | Production Ready |
| **Node Version** | 18+ |

---