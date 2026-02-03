

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload, Download, Palette, ImageIcon, Wand2, Eye,
  Sparkles, Brain, Edit3, Crop, Sliders, Brush, Printer,
  Scissors, Layers, Target, Square, Circle, Pen
} from 'lucide-react';

// Import renderers (using absolute paths from project root)
import { renderNumberedView, renderColoredView, renderColoredWithOutlines, highlightRegion } from '../render/canvasRenderer.js';
import { rgbToLab } from '../engine/colorScience.js';
import { exportToSVG, downloadSVG } from '../export/svgExport.js';
import { exportToPDF, exportSimplePDF } from '../export/pdfExport.js';
import {
  renumberRegions,
  removeUnusedColors,
  splitRegion,
  mergeMultipleRegions,
  createRegionalProcessingMask,
  getFaceAwareSettings,
  exportRegionConfig,
  downloadRegionConfig,
  importRegionConfig,
  highlightMultipleRegions,
  drawSelectionOverlay,
  drawSplitLinePreview
} from '../engine/regionUtils.js';

// Regional Configuration Panel Component
import RegionalConfigPanel from './components/RegionalConfigPanel.jsx';

// Region overlay colors for visual distinction
const REGION_COLORS = [
  { fill: 'rgba(0, 255, 255, 0.25)', stroke: '#00FFFF', name: 'Cyan' },
  { fill: 'rgba(255, 255, 0, 0.25)', stroke: '#FFFF00', name: 'Yellow' },
  { fill: 'rgba(255, 0, 255, 0.25)', stroke: '#FF00FF', name: 'Magenta' },
  { fill: 'rgba(0, 255, 0, 0.25)', stroke: '#00FF00', name: 'Green' },
  { fill: 'rgba(255, 128, 0, 0.25)', stroke: '#FF8000', name: 'Orange' },
  { fill: 'rgba(128, 0, 255, 0.25)', stroke: '#8000FF', name: 'Purple' },
  { fill: 'rgba(0, 128, 255, 0.25)', stroke: '#0080FF', name: 'Blue' },
  { fill: 'rgba(255, 0, 128, 0.25)', stroke: '#FF0080', name: 'Pink' },
  { fill: 'rgba(128, 255, 0, 0.25)', stroke: '#80FF00', name: 'Lime' },
  { fill: 'rgba(255, 128, 128, 0.25)', stroke: '#FF8080', name: 'Coral' },
];

// Regional processing presets for different region types
const REGIONAL_PRESETS = {
  face: {
    name: 'Face / Portrait',
    icon: '👤',
    description: 'High detail for facial features',
    settings: {
      numColors: 32,
      minRegionSize: 30,
      smoothing: 1,
      deltaEThreshold: 5,
      contrastEnhancement: 1.2,
      colorReduction: 1.0
    }
  },
  background: {
    name: 'Background',
    icon: '🏞️',
    description: 'Simplified for large areas',
    settings: {
      numColors: 8,
      minRegionSize: 300,
      smoothing: 5,
      deltaEThreshold: 15,
      contrastEnhancement: 1.0,
      colorReduction: 0.6
    }
  },
  details: {
    name: 'Fine Details',
    icon: '🔍',
    description: 'Maximum detail preservation',
    settings: {
      numColors: 48,
      minRegionSize: 20,
      smoothing: 0,
      deltaEThreshold: 3,
      contrastEnhancement: 1.4,
      colorReduction: 1.2
    }
  },
  simple: {
    name: 'Simple / Kids',
    icon: '🎨',
    description: 'Easy to paint areas',
    settings: {
      numColors: 6,
      minRegionSize: 500,
      smoothing: 6,
      deltaEThreshold: 18,
      contrastEnhancement: 1.0,
      colorReduction: 0.4
    }
  },
  custom: {
    name: 'Custom',
    icon: '⚙️',
    description: 'Use custom settings',
    settings: null
  }
};

const PaintByNumbersUltra = () => {
  // Core state
  const [image, setImage] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressStep, setProgressStep] = useState('');
  const [processedData, setProcessedData] = useState(null);
  
  // Settings
  const [preset, setPreset] = useState('balanced');
  const [settings, setSettings] = useState({
    numColors: 20,
    minRegionSize: 80,
    smoothing: 2,
    edgeThreshold: 25,
    deltaEThreshold: 8,
    contrastEnhancement: 1.3,
    sharpenEdges: true,
    advancedMerging: true
  });

  // Print settings
  const [paperSize, setPaperSize] = useState('a4');
  const [paperOrientation, setPaperOrientation] = useState('portrait');
  
  // Artistic styles
  const [artisticStyle, setArtisticStyle] = useState('none');
  const [styleIntensity, setStyleIntensity] = useState(50);
  
  // Interactive features
  const [editMode, setEditMode] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState(null);
  const [editHistory, setEditHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [roiMode, setRoiMode] = useState(false);
  const [roi, setRoi] = useState(null);
  const [roiStart, setRoiStart] = useState(null);
  const [linkedEditMode, setLinkedEditMode] = useState(true); // Link edits across all tabs
  const [mergeMode, setMergeMode] = useState(false); // Manual merge region mode
  const [firstMergeRegion, setFirstMergeRegion] = useState(null); // First region selected for merge

  // Split mode
  const [splitMode, setSplitMode] = useState(false);
  const [splitPath, setSplitPath] = useState([]);
  const [isDrawingSplit, setIsDrawingSplit] = useState(false);

  // Multi-select mode
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedRegions, setSelectedRegions] = useState([]);

  // Regional processing mode
  const [regionalMode, setRegionalMode] = useState(false);
  const [selectionTool, setSelectionTool] = useState('rectangle'); // rectangle, lasso, circle
  const [regionalSelections, setRegionalSelections] = useState([]);
  const [currentSelection, setCurrentSelection] = useState(null);
  const [isDrawingSelection, setIsDrawingSelection] = useState(false);

  // NEW: Regional Processing Configuration State (Pre-processing system)
  const [regionalConfigs, setRegionalConfigs] = useState([]);
  const [activeRegionId, setActiveRegionId] = useState(null);
  const [regionTemplates, setRegionTemplates] = useState(() => {
    // Load templates from localStorage on init
    try {
      return JSON.parse(localStorage.getItem('pbn-region-templates') || '[]');
    } catch {
      return [];
    }
  });
  const [previewMode, setPreviewMode] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [isGeneratingPreview, setIsGeneratingPreview] = useState(false);
  const [batchEditMode, setBatchEditMode] = useState(false);
  const [selectedRegionIds, setSelectedRegionIds] = useState([]);
  const [expandedRegionId, setExpandedRegionId] = useState(null);
  const [draggedRegionId, setDraggedRegionId] = useState(null);

  // Pre-processing configuration mode - allows defining regions BEFORE generating artwork
  const [regionalConfigMode, setRegionalConfigMode] = useState(false);

  // Face-aware settings
  const [faceSettings, setFaceSettings] = useState({
    faceSmoothing: 0,
    faceMinRegionSize: 30,
    backgroundSmoothing: 3,
    backgroundMinRegionSize: 100
  });
  
  // UI state
  const [activeView, setActiveView] = useState('numbered');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [userTier, setUserTier] = useState('free');
  const [faceAware, setFaceAware] = useState(false);
  const [portraitMode, setPortraitMode] = useState(false);
  const [showAllColors, setShowAllColors] = useState(false); // Lazy loading for palette
  const INITIAL_COLORS_SHOWN = 12; // Number of colors to show initially
  
  // Refs
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const configInputRef = useRef(null);
  const workerRef = useRef(null);
  
  // Tier limits
  const tierLimits = {
    free: { maxResolution: 2000, maxColors: 24, aiFeatures: false },
    pro: { maxResolution: 4000, maxColors: 48, aiFeatures: true },
    business: { maxResolution: 8000, maxColors: 80, aiFeatures: true }
  };

  // Presets
  const presets = {
    kids: {
      name: 'Kids Friendly',
      icon: '🎨',
      settings: { numColors: 8, minRegionSize: 400, smoothing: 5, deltaEThreshold: 15 }
    },
    family: {
      name: 'Family Fun',
      icon: '👨\u200d👩\u200d👧\u200d👦',
      settings: { numColors: 14, minRegionSize: 250, smoothing: 4, deltaEThreshold: 12 }
    },
    balanced: {
      name: 'Balanced',
      icon: '⚖️',
      settings: { numColors: 20, minRegionSize: 150, smoothing: 3, deltaEThreshold: 10 }
    },
    portrait: {
      name: 'Portrait',
      icon: '👤',
      settings: { numColors: 24, minRegionSize: 80, smoothing: 3, deltaEThreshold: 8 }
    },
    detailed: {
      name: 'Detailed',
      icon: '🔍',
      settings: { numColors: 24, minRegionSize: 50, smoothing: 2, deltaEThreshold: 7 }
    },
    ultraPro: {
      name: 'Ultra',
      icon: '💎',
      settings: { numColors: 24, minRegionSize: 120, smoothing: 1, deltaEThreshold: 5 }
    }
  };
  
  // Initialize Web Worker
  useEffect(() => {
    workerRef.current = new Worker(
      new URL('../workers/imageProcessor.worker.js', import.meta.url),
      { type: 'module' }
    );
    
    workerRef.current.onmessage = (e) => {
      const { type, step, progress: prog, result, error } = e.data;
      
      if (type === 'progress') {
        setProgress(prog);
        setProgressStep(step);
      } else if (type === 'complete') {
        // Auto-renumber regions sequentially from 1 based on palette
        const renumberedData = renumberRegions(result);
        setProcessedData(renumberedData || result);
        setProcessing(false);
        setProgress(0);
        setProgressStep('');
        setShowAllColors(false); // Reset lazy loading when new image is processed
      } else if (type === 'error') {
        console.error('Worker error:', error);
        alert(`Processing error: ${error}`);
        setProcessing(false);
      }
    };
    
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
      }
    };
  }, []);
  
  // Handle image upload
  const handleImageUpload = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        setImage(img);
        setProcessedData(null);
        setRoi(null);
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  }, []);
  
  // Process image with Web Worker
  const processImage = useCallback(async () => {
    if (!image || !workerRef.current) return;
    
    const limits = tierLimits[userTier];
    
    // Validate settings
    if (settings.numColors > limits.maxColors) {
      alert(`Your ${userTier} tier allows maximum ${limits.maxColors} colors. Please reduce or upgrade.`);
      return;
    }
    
    setProcessing(true);
    setProgress(0);
    
    // Prepare image data
    const canvas = document.createElement('canvas');
    const maxDim = limits.maxResolution;
    const scale = Math.min(maxDim / image.width, maxDim / image.height, 1);
    
    canvas.width = Math.floor(image.width * scale);
    canvas.height = Math.floor(image.height * scale);
    
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    
    // Prepare regional configs for worker (only enabled regions with valid points)
    const enabledRegionalConfigs = regionalConfigs
      .filter(config => config.enabled && config.points && config.points.length >= 2)
      .sort((a, b) => a.priority - b.priority) // Sort by priority
      .map(config => ({
        id: config.id,
        name: config.name,
        type: config.type,
        points: config.points,
        priority: config.priority,
        settings: config.settings,
        preset: config.preset
      }));

    // Send to worker with face-aware settings and regional configs
    workerRef.current.postMessage({
      type: 'process',
      data: {
        taskId: Date.now(),
        imageData,
        settings,
        artisticStyle,
        styleIntensity,
        roi,
        applySmoothing: settings.smoothing > 0,
        faceAware,
        portraitMode,
        faceSettings: faceAware ? faceSettings : null,
        regionalSelections: regionalSelections.length > 0 ? regionalSelections : null,
        // NEW: Regional processing configs for pre-processing mode
        regionalConfigs: enabledRegionalConfigs.length > 0 ? enabledRegionalConfigs : null
      }
    });
  }, [image, settings, artisticStyle, styleIntensity, roi, userTier, faceAware, portraitMode, faceSettings, regionalSelections, regionalConfigs]);
  
  // Calculate dynamic font size based on image and region size
  const calculateDynamicFontSize = useCallback((data) => {
    if (!data) return { fontSize: 14, lineWidth: 2.5 };

    const { width, height, numRegions, regions } = data;
    const imageArea = width * height;
    const avgRegionSize = imageArea / Math.max(numRegions, 1);

    // Calculate average region dimensions
    let totalRegionWidth = 0;
    let totalRegionHeight = 0;
    let validRegions = 0;

    if (regions) {
      regions.forEach(region => {
        if (region && region.size > 0) {
          const regionWidth = (region.maxX || 0) - (region.minX || 0);
          const regionHeight = (region.maxY || 0) - (region.minY || 0);
          if (regionWidth > 0 && regionHeight > 0) {
            totalRegionWidth += regionWidth;
            totalRegionHeight += regionHeight;
            validRegions++;
          }
        }
      });
    }

    const avgRegionWidth = validRegions > 0 ? totalRegionWidth / validRegions : Math.sqrt(avgRegionSize);
    const avgRegionHeight = validRegions > 0 ? totalRegionHeight / validRegions : Math.sqrt(avgRegionSize);
    const avgRegionDim = Math.min(avgRegionWidth, avgRegionHeight);

    // Dynamic font size: scale based on average region dimension
    // Minimum 8px, maximum 24px
    let fontSize = Math.max(8, Math.min(24, Math.floor(avgRegionDim * 0.35)));

    // Adjust for image size - larger images need slightly bigger fonts
    const imageDim = Math.min(width, height);
    if (imageDim > 2000) {
      fontSize = Math.min(24, fontSize * 1.2);
    } else if (imageDim < 500) {
      fontSize = Math.max(8, fontSize * 0.8);
    }

    // Line width scales with font size
    const lineWidth = Math.max(1.5, Math.min(4, fontSize / 5));

    return {
      fontSize: Math.round(fontSize),
      lineWidth: Math.round(lineWidth * 10) / 10,
      minRegionSizeForNumber: Math.max(50, Math.floor(avgRegionSize * 0.3))
    };
  }, []);
  
  // Apply preset
  const applyPreset = useCallback((presetKey) => {
    const presetData = presets[presetKey];
    setPreset(presetKey);
    setSettings(prev => ({ ...prev, ...presetData.settings }));
  }, []);
  
  // Render original image in regional config mode (pre-processing)
  useEffect(() => {
    if (!regionalConfigMode || !image || !canvasRef.current) return;
    if (processedData) return; // Don't override processed data view

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    // Set canvas dimensions to match image
    canvas.width = image.width;
    canvas.height = image.height;

    // Draw the original image
    ctx.drawImage(image, 0, 0, image.width, image.height);

    // Draw existing regional configs as overlays
    if (regionalConfigs.length > 0) {
      regionalConfigs.forEach((config) => {
        if (!config.points || config.points.length === 0) return;

        const fillColor = config.color?.fill || 'rgba(0, 255, 255, 0.25)';
        const strokeColor = config.color?.stroke || '#00FFFF';
        const isActive = config.id === activeRegionId;

        ctx.save();
        ctx.beginPath();

        if (config.type === 'rectangle' && config.points.length >= 2) {
          const [start, end] = config.points;
          const x = Math.min(start.x, end.x);
          const y = Math.min(start.y, end.y);
          const w = Math.abs(end.x - start.x);
          const h = Math.abs(end.y - start.y);
          ctx.rect(x, y, w, h);
        } else if (config.type === 'circle' && config.points.length >= 2) {
          const [center, edge] = config.points;
          const radius = Math.sqrt(Math.pow(edge.x - center.x, 2) + Math.pow(edge.y - center.y, 2));
          ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
        } else if (config.type === 'lasso' && config.points.length > 2) {
          ctx.moveTo(config.points[0].x, config.points[0].y);
          config.points.forEach((point, i) => {
            if (i > 0) ctx.lineTo(point.x, point.y);
          });
          ctx.closePath();
        }

        ctx.fillStyle = fillColor;
        ctx.fill();

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isActive ? 3 : 2;
        if (isActive) {
          ctx.setLineDash([8, 4]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw priority badge
        if (config.points.length >= 2) {
          const labelX = config.type === 'circle' ? config.points[0].x : Math.min(config.points[0].x, config.points[1]?.x || config.points[0].x);
          const labelY = config.type === 'circle' ? config.points[0].y - 15 : Math.min(config.points[0].y, config.points[1]?.y || config.points[0].y) - 5;

          ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
          ctx.fillRect(labelX - 2, labelY - 14, ctx.measureText(config.name).width + 30, 18);
          ctx.fillStyle = strokeColor;
          ctx.font = 'bold 12px sans-serif';
          ctx.fillText(`#${regionalConfigs.indexOf(config) + 1} ${config.name}`, labelX + 2, labelY);
        }

        ctx.restore();
      });
    }

    // Draw current selection being drawn
    if (currentSelection && currentSelection.points && currentSelection.points.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);

      if (currentSelection.type === 'rectangle' && currentSelection.points.length >= 2) {
        const [start, end] = currentSelection.points;
        ctx.strokeRect(
          Math.min(start.x, end.x),
          Math.min(start.y, end.y),
          Math.abs(end.x - start.x),
          Math.abs(end.y - start.y)
        );
      } else if (currentSelection.type === 'circle' && currentSelection.points.length >= 2) {
        const [center, edge] = currentSelection.points;
        const radius = Math.sqrt(Math.pow(edge.x - center.x, 2) + Math.pow(edge.y - center.y, 2));
        ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (currentSelection.type === 'lasso' && currentSelection.points.length > 0) {
        ctx.moveTo(currentSelection.points[0].x, currentSelection.points[0].y);
        currentSelection.points.forEach((point, i) => {
          if (i > 0) ctx.lineTo(point.x, point.y);
        });
        ctx.stroke();
      }

      ctx.restore();
    }
  }, [regionalConfigMode, image, processedData, regionalConfigs, activeRegionId, currentSelection]);

  // Render current view
  useEffect(() => {
    if (!processedData || !canvasRef.current) return;
    // Skip if in regional config mode without processed data - handled by above effect
    if (regionalConfigMode && !processedData) return;

    try {
      const ctx = canvasRef.current.getContext('2d');

      // Calculate dynamic font settings based on image/region size
      const dynamicSettings = calculateDynamicFontSize(processedData);

      // Render based on active view with dynamic sizing
      if (activeView === 'numbered') {
        renderNumberedView(ctx, processedData, {
          lineWidth: dynamicSettings.lineWidth,
          fontSize: dynamicSettings.fontSize,
          numberBackground: true,
          minRegionSizeForNumber: dynamicSettings.minRegionSizeForNumber,
          minDistanceFromEdge: 3,
          printSafe: true
        });
      } else if (activeView === 'colored') {
        renderColoredView(ctx, processedData);
      } else if (activeView === 'outlines') {
        renderColoredWithOutlines(ctx, processedData, dynamicSettings.lineWidth);
      }

      // Highlight selected region in edit mode
      if (editMode && selectedRegion !== null) {
        highlightRegion(ctx, processedData, selectedRegion, 'rgba(255, 215, 0, 0.6)');
      }
    } catch (error) {
      console.error('Rendering error:', error);
      alert(`Failed to render canvas: ${error.message}`);
    }
  }, [processedData, activeView, editMode, selectedRegion, calculateDynamicFontSize, regionalConfigMode]);

  // Save state to history
  const saveToHistory = useCallback((data, action) => {
    const newHistory = editHistory.slice(0, historyIndex + 1);
    newHistory.push({
      data: JSON.parse(JSON.stringify({
        centroids: Array.from(data.centroids),
        labCentroids: data.labCentroids,
        palette: data.palette,
        labels: Array.from(data.labels),
        assignments: Array.from(data.assignments),
        regions: data.regions,
        numRegions: data.numRegions
      })),
      action,
      timestamp: Date.now()
    });

    // Limit history to 20 states
    if (newHistory.length > 20) {
      newHistory.shift();
    }

    setEditHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  }, [editHistory, historyIndex]);

  const calculateRegionStatsClient = useCallback((labels, width, height, assignments) => {
    const regionMap = new Map();

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const label = labels[idx];

        if (!regionMap.has(label)) {
          regionMap.set(label, {
            id: label,
            size: 0,
            minX: x,
            maxX: x,
            minY: y,
            maxY: y,
            centerX: 0,
            centerY: 0,
            color: assignments[idx],
            sumX: 0,
            sumY: 0
          });
        }

        const region = regionMap.get(label);
        region.size++;
        region.minX = Math.min(region.minX, x);
        region.maxX = Math.max(region.maxX, x);
        region.minY = Math.min(region.minY, y);
        region.maxY = Math.max(region.maxY, y);
        region.sumX += x;
        region.sumY += y;
      }
    }

    // Calculate centers
    const regions = Array.from(regionMap.values());
    regions.forEach(region => {
      region.centerX = Math.floor(region.sumX / region.size);
      region.centerY = Math.floor(region.sumY / region.size);
      delete region.sumX;
      delete region.sumY;
    });

    return regions;
  }, []);

  // Helper function to re-render canvas (supports linked edit mode)
  const rerenderCanvas = useCallback((data, forceView = null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const viewToRender = forceView || activeView;

    // Calculate dynamic font settings
    const dynamicSettings = calculateDynamicFontSize(data);

    if (viewToRender === 'colored') {
      renderColoredView(ctx, data);
    } else if (viewToRender === 'outlines') {
      renderColoredWithOutlines(ctx, data, dynamicSettings.lineWidth);
    } else if (viewToRender === 'numbered') {
      renderNumberedView(ctx, data, {
        lineWidth: dynamicSettings.lineWidth,
        fontSize: dynamicSettings.fontSize,
        numberBackground: true,
        minRegionSizeForNumber: dynamicSettings.minRegionSizeForNumber,
        minDistanceFromEdge: 3,
        printSafe: false
      });
    }

    // Re-highlight selected region
    if (editMode && selectedRegion !== null) {
      highlightRegion(ctx, data, selectedRegion, 'rgba(255, 215, 0, 0.6)');
    }

    // If in merge mode, also highlight the first merge region
    if (mergeMode && firstMergeRegion !== null) {
      highlightRegion(ctx, data, firstMergeRegion, 'rgba(0, 255, 0, 0.4)');
    }
  }, [activeView, editMode, selectedRegion, mergeMode, firstMergeRegion, calculateDynamicFontSize]);

  // Merge selected region with adjacent region
  const mergeWithRegion = useCallback((targetRegionLabel) => {
    if (!processedData || selectedRegion === null) return;

    // Save current state
    saveToHistory(processedData, `Merge region ${selectedRegion} with ${targetRegionLabel}`);

    const newLabels = new Uint32Array(processedData.labels);

    // Replace all instances of selectedRegion with targetRegionLabel
    for (let i = 0; i < newLabels.length; i++) {
      if (newLabels[i] === selectedRegion) {
        newLabels[i] = targetRegionLabel;
      }
    }

    // Recalculate region stats
    const { width, height } = processedData;
    const newRegions = calculateRegionStatsClient(newLabels, width, height, processedData.assignments);

    const updatedData = {
      ...processedData,
      labels: newLabels,
      regions: newRegions,
      numRegions: newRegions.filter(r => r && r.size > 0).length
    };

    setProcessedData(updatedData);
    setSelectedRegion(targetRegionLabel);
    rerenderCanvas(updatedData);
  }, [processedData, selectedRegion, activeView, saveToHistory, calculateRegionStatsClient]);

  // Renumber regions sequentially from 1 based on palette colors only
  const renumberRegions = useCallback((data = processedData) => {
    if (!data) return null;

    // Create mapping from old palette ID to new sequential ID
    // Only include colors that are actually in the palette
    const idMapping = new Map();
    if (data.palette && data.palette.length > 0) {
      data.palette.forEach((color, index) => {
        idMapping.set(color.id, index + 1); // New IDs: 1, 2, 3, ...
      });
    }

    // Update labels with new IDs (only for palette colors)
    const newLabels = new Uint32Array(data.labels);
    for (let i = 0; i < newLabels.length; i++) {
      const oldId = newLabels[i];
      const newId = idMapping.get(oldId);
      if (newId !== undefined) {
        newLabels[i] = newId;
      }
    }

    // Update regions with new IDs
    const newRegions = (data.regions || [])
      .map(region => {
        if (!region) return null;
        const newId = idMapping.get(region.id);
        return newId !== undefined ? { ...region, id: newId } : null;
      })
      .filter(r => r !== null);

    // Update palette with new IDs
    const newPalette = (data.palette || [])
      .map((color, index) => ({
        ...color,
        id: index + 1 // New sequential ID
      }));

    const updatedData = {
      ...data,
      labels: newLabels,
      regions: newRegions,
      palette: newPalette,
      numRegions: newRegions.length
    };

    return updatedData;
  }, []);

  // Remove unused colors from palette
  const removeUnusedColors = useCallback(() => {
    if (!processedData) return null;

    // Get all unique region IDs currently in use
    const usedRegionIds = new Set(processedData.labels);

    // Filter palette to keep only used colors
    const newPalette = (processedData.palette || [])
      .filter(color => usedRegionIds.has(color.id));

    // If no colors removed, return null
    if (newPalette.length === processedData.palette.length) {
      alert(`All ${processedData.palette.length} colors are in use!`);
      return null;
    }

    const removedCount = processedData.palette.length - newPalette.length;

    // Re-renumber the remaining colors
    const renumberedPalette = newPalette.map((color, index) => ({
      ...color,
      id: index + 1
    }));

    // Create mapping for label updates
    const idMapping = new Map();
    newPalette.forEach((color, index) => {
      idMapping.set(color.id, index + 1);
    });

    // Update labels with new IDs
    const newLabels = new Uint32Array(processedData.labels);
    for (let i = 0; i < newLabels.length; i++) {
      const oldId = newLabels[i];
      const newId = idMapping.get(oldId);
      if (newId !== undefined) {
        newLabels[i] = newId;
      }
    }

    // Update regions with new IDs
    const newRegions = (processedData.regions || [])
      .filter(region => region && usedRegionIds.has(region.id))
      .map(region => {
        const newId = idMapping.get(region.id);
        return newId !== undefined ? { ...region, id: newId } : null;
      })
      .filter(r => r !== null);

    const updatedData = {
      ...processedData,
      labels: newLabels,
      regions: newRegions,
      palette: renumberedPalette,
      numRegions: newRegions.length
    };

    alert(`✓ Removed ${removedCount} unused color${removedCount > 1 ? 's' : ''}. ${newPalette.length} colors remaining.`);

    return updatedData;
  }, [processedData]);

  // Multi-select handler - MUST be defined before handleCanvasClick
  const handleMultiSelectClick = useCallback((e) => {
    if (!multiSelectMode || !processedData || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));

    const idx = y * processedData.width + x;
    const regionLabel = processedData.labels[idx];

    setSelectedRegions(prev => {
      if (prev.includes(regionLabel)) {
        return prev.filter(r => r !== regionLabel);
      } else {
        return [...prev, regionLabel];
      }
    });
  }, [multiSelectMode, processedData]);

  // ROI handlers - MUST be defined before handleCanvasMouseDown
  const handleROIMouseDown = useCallback((e) => {
    if (!roiMode) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));

    setRoiStart({ x, y });
  }, [roiMode]);

  const handleROIMouseMove = useCallback((e) => {
    if (!roiMode || !roiStart) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));

    setRoi({
      x: Math.min(roiStart.x, x),
      y: Math.min(roiStart.y, y),
      width: Math.abs(x - roiStart.x),
      height: Math.abs(y - roiStart.y)
    });
  }, [roiMode, roiStart]);

  const handleROIMouseUp = useCallback(() => {
    setRoiStart(null);
  }, []);

  // Split region handlers - MUST be defined before handleCanvasMouseDown
  const handleSplitMouseDown = useCallback((e) => {
    if (!splitMode || !selectedRegion || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));

    setIsDrawingSplit(true);
    setSplitPath([{ x, y }]);
  }, [splitMode, selectedRegion]);

  const handleSplitMouseMove = useCallback((e) => {
    if (!isDrawingSplit || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));

    setSplitPath(prev => [...prev, { x, y }]);

    // Draw split line preview
    const ctx = canvas.getContext('2d');
    if (splitPath.length > 0) {
      ctx.strokeStyle = 'red';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(splitPath[splitPath.length - 1].x, splitPath[splitPath.length - 1].y);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  }, [isDrawingSplit, splitPath]);

  const handleSplitMouseUp = useCallback(() => {
    if (!isDrawingSplit || splitPath.length < 2 || !processedData || selectedRegion === null) {
      setIsDrawingSplit(false);
      setSplitPath([]);
      return;
    }

    // Save current state
    saveToHistory(processedData, `Split region ${selectedRegion}`);

    // Perform split
    const updatedData = splitRegion(processedData, selectedRegion, splitPath);

    setProcessedData(updatedData);
    setIsDrawingSplit(false);
    setSplitPath([]);
    setSplitMode(false);
    setSelectedRegion(null);
    rerenderCanvas(updatedData);
  }, [isDrawingSplit, splitPath, processedData, selectedRegion, saveToHistory, rerenderCanvas]);

  // Helper to scale display coordinates to original image coordinates
  const scalePointToImage = useCallback((clientX, clientY) => {
    if (!canvasRef.current || !image) return null;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();

    // Scale from display coordinates to original image coordinates
    const displayX = clientX - rect.left;
    const displayY = clientY - rect.top;

    // If we have processed data, use those dimensions, otherwise use image dimensions
    const targetWidth = processedData?.width || image.width;
    const targetHeight = processedData?.height || image.height;

    const scaleX = targetWidth / rect.width;
    const scaleY = targetHeight / rect.height;

    return {
      x: Math.floor(displayX * scaleX),
      y: Math.floor(displayY * scaleY)
    };
  }, [image, processedData]);

  // Calculate region statistics (pixel count, coverage, etc.)
  const calculateRegionStats = useCallback((region, imgWidth, imgHeight) => {
    if (!region.points || region.points.length < 2) return null;

    const totalPixels = imgWidth * imgHeight;
    let pixelCount = 0;

    if (region.type === 'rectangle') {
      const [p1, p2] = region.points;
      const width = Math.abs(p2.x - p1.x);
      const height = Math.abs(p2.y - p1.y);
      pixelCount = width * height;
    } else if (region.type === 'circle') {
      const [center, edge] = region.points;
      const radius = Math.sqrt(Math.pow(edge.x - center.x, 2) + Math.pow(edge.y - center.y, 2));
      pixelCount = Math.floor(Math.PI * radius * radius);
    } else if (region.type === 'lasso' && region.points.length > 2) {
      // Approximate using bounding box for lasso
      const xs = region.points.map(p => p.x);
      const ys = region.points.map(p => p.y);
      const width = Math.max(...xs) - Math.min(...xs);
      const height = Math.max(...ys) - Math.min(...ys);
      pixelCount = Math.floor(width * height * 0.7); // Approximate polygon fill
    }

    const coveragePercent = Math.round((pixelCount / totalPixels) * 10000) / 100;
    const estimatedColors = Math.min(
      region.settings.numColors,
      Math.ceil(Math.sqrt(pixelCount / region.settings.minRegionSize))
    );

    return {
      pixelCount,
      coveragePercent,
      estimatedColors: Math.max(2, estimatedColors)
    };
  }, []);

  // Regional selection handlers - MUST be defined before handleCanvasMouseDown
  const handleSelectionMouseDown = useCallback((e) => {
    if (!regionalMode || !canvasRef.current || !image) return;

    const point = scalePointToImage(e.clientX, e.clientY);
    if (!point) return;

    setIsDrawingSelection(true);

    const newId = `region-${Date.now()}`;
    const colorIndex = regionalConfigs.length % REGION_COLORS.length;

    // Create new regional config with full settings
    const newConfig = {
      id: newId,
      name: `Region ${regionalConfigs.length + 1}`,
      priority: (regionalConfigs.length + 1) * 10, // Priority in increments of 10
      type: selectionTool,
      points: [point],
      settings: {
        numColors: settings.numColors,
        minRegionSize: settings.minRegionSize,
        smoothing: settings.smoothing,
        deltaEThreshold: settings.deltaEThreshold,
        contrastEnhancement: settings.contrastEnhancement,
        colorReduction: 1.0
      },
      preset: 'custom',
      enabled: true,
      locked: false,
      color: REGION_COLORS[colorIndex],
      stats: null
    };

    setCurrentSelection(newConfig);
  }, [regionalMode, selectionTool, image, regionalConfigs, settings, scalePointToImage]);

  const handleSelectionMouseMove = useCallback((e) => {
    if (!isDrawingSelection || !currentSelection || !canvasRef.current) return;

    const point = scalePointToImage(e.clientX, e.clientY);
    if (!point) return;

    if (selectionTool === 'lasso') {
      setCurrentSelection(prev => ({
        ...prev,
        points: [...prev.points, point]
      }));
    } else {
      // For rectangle and circle, just update the second point
      setCurrentSelection(prev => ({
        ...prev,
        points: [prev.points[0], point]
      }));
    }
  }, [isDrawingSelection, currentSelection, selectionTool, scalePointToImage]);

  const handleSelectionMouseUp = useCallback(() => {
    if (!isDrawingSelection || !currentSelection || !image) {
      setIsDrawingSelection(false);
      return;
    }

    // Validate selection has enough points
    const minPoints = currentSelection.type === 'lasso' ? 3 : 2;
    if (currentSelection.points.length < minPoints) {
      setIsDrawingSelection(false);
      setCurrentSelection(null);
      return;
    }

    // Calculate stats for the region
    const imgWidth = processedData?.width || image.width;
    const imgHeight = processedData?.height || image.height;
    const stats = calculateRegionStats(currentSelection, imgWidth, imgHeight);

    // Add to regional configs with stats
    const finalConfig = {
      ...currentSelection,
      stats
    };

    setRegionalConfigs(prev => [...prev, finalConfig]);

    // Also add to legacy regionalSelections for backward compatibility
    setRegionalSelections(prev => [...prev, {
      type: currentSelection.type,
      points: currentSelection.points,
      settings: {
        smoothing: currentSelection.settings.smoothing,
        minRegionSize: currentSelection.settings.minRegionSize,
        colorReduction: currentSelection.settings.colorReduction
      }
    }]);

    setIsDrawingSelection(false);
    setCurrentSelection(null);
    setActiveRegionId(finalConfig.id);
  }, [isDrawingSelection, currentSelection, image, processedData, calculateRegionStats]);

  // ============ Regional Config Management Functions ============

  // Update a regional config by ID
  const updateRegionalConfig = useCallback((id, updates) => {
    setRegionalConfigs(prev => prev.map(config =>
      config.id === id ? { ...config, ...updates } : config
    ));
  }, []);

  // Delete a regional config by ID
  const deleteRegionalConfig = useCallback((id) => {
    setRegionalConfigs(prev => prev.filter(config => config.id !== id));
    if (activeRegionId === id) {
      setActiveRegionId(null);
    }
    // Clean up from selected regions in batch mode
    setSelectedRegionIds(prev => prev.filter(rid => rid !== id));
  }, [activeRegionId]);

  // Duplicate a regional config
  const duplicateRegionalConfig = useCallback((id) => {
    const original = regionalConfigs.find(c => c.id === id);
    if (!original) return;

    const newId = `region-${Date.now()}`;
    const colorIndex = regionalConfigs.length % REGION_COLORS.length;

    const duplicate = {
      ...original,
      id: newId,
      name: `${original.name} (copy)`,
      priority: Math.max(...regionalConfigs.map(c => c.priority)) + 10,
      color: REGION_COLORS[colorIndex],
      locked: false
    };

    setRegionalConfigs(prev => [...prev, duplicate]);
    setActiveRegionId(newId);
  }, [regionalConfigs]);

  // Apply a preset to a regional config
  const applyPresetToRegion = useCallback((id, presetKey) => {
    const preset = REGIONAL_PRESETS[presetKey];
    if (!preset || !preset.settings) return;

    setRegionalConfigs(prev => prev.map(config =>
      config.id === id ? {
        ...config,
        preset: presetKey,
        settings: { ...config.settings, ...preset.settings }
      } : config
    ));
  }, []);

  // Reorder regions by priority (for drag-and-drop)
  const reorderRegionalConfigs = useCallback((dragIndex, hoverIndex) => {
    setRegionalConfigs(prev => {
      const result = [...prev];
      const [removed] = result.splice(dragIndex, 1);
      result.splice(hoverIndex, 0, removed);

      // Recalculate priorities based on new order
      return result.map((config, index) => ({
        ...config,
        priority: (index + 1) * 10
      }));
    });
  }, []);

  // Clear all regional configs
  const clearAllRegionalConfigs = useCallback(() => {
    setRegionalConfigs([]);
    setRegionalSelections([]);
    setActiveRegionId(null);
    setSelectedRegionIds([]);
    setExpandedRegionId(null);
  }, []);

  // Toggle region enabled/disabled
  const toggleRegionEnabled = useCallback((id) => {
    setRegionalConfigs(prev => prev.map(config =>
      config.id === id ? { ...config, enabled: !config.enabled } : config
    ));
  }, []);

  // Toggle region locked
  const toggleRegionLocked = useCallback((id) => {
    setRegionalConfigs(prev => prev.map(config =>
      config.id === id ? { ...config, locked: !config.locked } : config
    ));
  }, []);

  // Batch update settings for selected regions
  const batchUpdateSettings = useCallback((settingsUpdates) => {
    if (selectedRegionIds.length === 0) return;

    setRegionalConfigs(prev => prev.map(config =>
      selectedRegionIds.includes(config.id) && !config.locked
        ? { ...config, settings: { ...config.settings, ...settingsUpdates }, preset: 'custom' }
        : config
    ));
  }, [selectedRegionIds]);

  // Select/deselect region for batch editing
  const toggleRegionSelection = useCallback((id) => {
    setSelectedRegionIds(prev =>
      prev.includes(id) ? prev.filter(rid => rid !== id) : [...prev, id]
    );
  }, []);

  // Select all regions for batch editing
  const selectAllRegions = useCallback(() => {
    setSelectedRegionIds(regionalConfigs.map(c => c.id));
  }, [regionalConfigs]);

  // Deselect all regions
  const deselectAllRegions = useCallback(() => {
    setSelectedRegionIds([]);
  }, []);

  // ============ Template Management ============

  // Save current regional config as template
  const saveRegionTemplate = useCallback(() => {
    if (regionalConfigs.length === 0) {
      alert('No regions to save as template');
      return;
    }

    const templateName = prompt('Enter template name:', 'My Template');
    if (!templateName) return;

    // Normalize points to 0-1 range for portability
    const template = {
      id: `template-${Date.now()}`,
      name: templateName,
      description: `${regionalConfigs.length} regions`,
      createdAt: new Date().toISOString(),
      regions: regionalConfigs.map(config => ({
        name: config.name,
        type: config.type,
        relativePoints: config.points.map(p => ({
          x: p.x / (processedData?.width || image?.width || 1),
          y: p.y / (processedData?.height || image?.height || 1)
        })),
        priority: config.priority,
        settings: config.settings,
        preset: config.preset
      }))
    };

    const newTemplates = [...regionTemplates, template];
    setRegionTemplates(newTemplates);

    // Persist to localStorage
    try {
      localStorage.setItem('pbn-region-templates', JSON.stringify(newTemplates));
    } catch (e) {
      console.warn('Failed to save templates to localStorage:', e);
    }

    alert(`Template "${templateName}" saved!`);
  }, [regionalConfigs, regionTemplates, image, processedData]);

  // Load a template
  const loadRegionTemplate = useCallback((template) => {
    if (!image) {
      alert('Please upload an image first');
      return;
    }

    const imgWidth = processedData?.width || image.width;
    const imgHeight = processedData?.height || image.height;

    // Scale relative points to current image dimensions
    const configs = template.regions.map((region, index) => ({
      id: `region-${Date.now()}-${index}`,
      name: region.name,
      type: region.type,
      points: region.relativePoints.map(p => ({
        x: Math.floor(p.x * imgWidth),
        y: Math.floor(p.y * imgHeight)
      })),
      priority: region.priority,
      settings: region.settings,
      preset: region.preset,
      enabled: true,
      locked: false,
      color: REGION_COLORS[index % REGION_COLORS.length],
      stats: null
    }));

    setRegionalConfigs(configs);
    alert(`Template "${template.name}" loaded with ${configs.length} regions`);
  }, [image, processedData]);

  // Delete a template
  const deleteRegionTemplate = useCallback((templateId) => {
    if (!confirm('Delete this template?')) return;

    const newTemplates = regionTemplates.filter(t => t.id !== templateId);
    setRegionTemplates(newTemplates);

    try {
      localStorage.setItem('pbn-region-templates', JSON.stringify(newTemplates));
    } catch (e) {
      console.warn('Failed to update templates in localStorage:', e);
    }
  }, [regionTemplates]);

  // ============ Export/Import Regional Config ============

  // Export regional config as JSON file
  const exportRegionalConfigJSON = useCallback(() => {
    if (regionalConfigs.length === 0) {
      alert('No regional configurations to export');
      return;
    }

    const imgWidth = processedData?.width || image?.width;
    const imgHeight = processedData?.height || image?.height;

    const exportData = {
      version: '2.0',
      type: 'regional-config',
      exportDate: new Date().toISOString(),
      imageInfo: {
        width: imgWidth,
        height: imgHeight
      },
      globalSettings: settings,
      regions: regionalConfigs.map(config => ({
        id: config.id,
        name: config.name,
        type: config.type,
        points: config.points,
        priority: config.priority,
        settings: config.settings,
        preset: config.preset,
        enabled: config.enabled
      }))
    };

    const json = JSON.stringify(exportData, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `regional-config-${Date.now()}.json`;
    link.click();

    URL.revokeObjectURL(url);
  }, [regionalConfigs, settings, image, processedData]);

  // Import regional config from JSON file
  const importRegionalConfigJSON = useCallback((event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);

        if (data.version !== '2.0' || data.type !== 'regional-config') {
          throw new Error('Invalid regional configuration file');
        }

        const imgWidth = processedData?.width || image?.width;
        const imgHeight = processedData?.height || image?.height;

        // Validate and scale if needed
        if (imgWidth && data.imageInfo) {
          const scaleX = imgWidth / data.imageInfo.width;
          const scaleY = imgHeight / data.imageInfo.height;

          if (Math.abs(scaleX - 1) > 0.01 || Math.abs(scaleY - 1) > 0.01) {
            const shouldScale = confirm(
              `Image dimensions differ. Scale regions to fit?\n` +
              `Original: ${data.imageInfo.width}x${data.imageInfo.height}\n` +
              `Current: ${imgWidth}x${imgHeight}`
            );

            if (shouldScale) {
              data.regions = data.regions.map(region => ({
                ...region,
                points: region.points.map(p => ({
                  x: Math.floor(p.x * scaleX),
                  y: Math.floor(p.y * scaleY)
                }))
              }));
            }
          }
        }

        // Create configs with fresh IDs and colors
        const configs = data.regions.map((region, index) => ({
          ...region,
          id: `region-${Date.now()}-${index}`,
          locked: false,
          color: REGION_COLORS[index % REGION_COLORS.length],
          stats: null
        }));

        setRegionalConfigs(configs);

        // Optionally apply global settings
        if (data.globalSettings) {
          setSettings(prev => ({ ...prev, ...data.globalSettings }));
        }

        alert('Regional configuration imported successfully!');
      } catch (error) {
        alert(`Failed to import: ${error.message}`);
      }
    };
    reader.readAsText(file);

    // Reset file input
    event.target.value = '';
  }, [image, processedData]);

  // Generate preview of regional settings
  const generateRegionalPreview = useCallback(async () => {
    if (!image || regionalConfigs.length === 0) {
      alert('Please upload an image and define at least one region');
      return;
    }

    setIsGeneratingPreview(true);

    try {
      // Create a smaller canvas for preview (max 400px)
      const previewCanvas = document.createElement('canvas');
      const maxPreviewDim = 400;
      const scale = Math.min(maxPreviewDim / image.width, maxPreviewDim / image.height, 1);

      previewCanvas.width = Math.floor(image.width * scale);
      previewCanvas.height = Math.floor(image.height * scale);

      const ctx = previewCanvas.getContext('2d');

      // Draw scaled original image
      ctx.drawImage(image, 0, 0, previewCanvas.width, previewCanvas.height);

      // Draw regional overlays with color-coded settings preview
      regionalConfigs.forEach((config, index) => {
        if (!config.enabled || !config.points || config.points.length < 2) return;

        ctx.save();
        ctx.beginPath();

        const scaledPoints = config.points.map(p => ({
          x: p.x * scale,
          y: p.y * scale
        }));

        if (config.type === 'rectangle') {
          const x = Math.min(scaledPoints[0].x, scaledPoints[1].x);
          const y = Math.min(scaledPoints[0].y, scaledPoints[1].y);
          const w = Math.abs(scaledPoints[1].x - scaledPoints[0].x);
          const h = Math.abs(scaledPoints[1].y - scaledPoints[0].y);
          ctx.rect(x, y, w, h);
        } else if (config.type === 'circle') {
          const radius = Math.sqrt(
            Math.pow(scaledPoints[1].x - scaledPoints[0].x, 2) +
            Math.pow(scaledPoints[1].y - scaledPoints[0].y, 2)
          );
          ctx.arc(scaledPoints[0].x, scaledPoints[0].y, radius, 0, Math.PI * 2);
        } else if (config.type === 'lasso' && scaledPoints.length > 2) {
          ctx.moveTo(scaledPoints[0].x, scaledPoints[0].y);
          scaledPoints.forEach((p, i) => { if (i > 0) ctx.lineTo(p.x, p.y); });
          ctx.closePath();
        }

        // Color intensity based on number of colors setting
        const intensity = (config.settings?.numColors || 20) / 48;
        const hue = (index * 137) % 360; // Golden angle for distinct colors
        ctx.fillStyle = `hsla(${hue}, 70%, 50%, ${0.2 + intensity * 0.3})`;
        ctx.fill();

        ctx.strokeStyle = `hsl(${hue}, 80%, 60%)`;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Draw settings badge
        const badge = `#${index + 1}: ${config.settings?.numColors || 20}c`;
        const labelX = scaledPoints[0].x;
        const labelY = config.type === 'circle' ? scaledPoints[0].y - 10 : Math.min(scaledPoints[0].y, scaledPoints[1]?.y || scaledPoints[0].y) - 5;

        ctx.fillStyle = 'rgba(0,0,0,0.8)';
        const textWidth = ctx.measureText(badge).width;
        ctx.fillRect(labelX - 2, labelY - 12, textWidth + 8, 16);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(badge, labelX + 2, labelY);

        ctx.restore();
      });

      // Add preview watermark
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, previewCanvas.height - 20, previewCanvas.width, 20);
      ctx.fillStyle = '#fff';
      ctx.font = '11px sans-serif';
      ctx.fillText(`Preview - ${regionalConfigs.filter(c => c.enabled).length} region(s)`, 5, previewCanvas.height - 6);

      // Set preview data
      setPreviewData(previewCanvas.toDataURL('image/png'));

    } catch (error) {
      console.error('Preview generation failed:', error);
      alert('Failed to generate preview');
    } finally {
      setIsGeneratingPreview(false);
    }
  }, [image, regionalConfigs]);

  // ============ End Regional Config Management ============

  // Handle canvas click for edit mode
  const handleCanvasClick = useCallback((e) => {
    // Handle multi-select mode
    if (multiSelectMode && processedData && canvasRef.current) {
      handleMultiSelectClick(e);
      return;
    }

    if (!editMode || !processedData || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));

    const idx = y * processedData.width + x;
    const regionLabel = processedData.labels[idx];

    // Handle manual merge mode
    if (mergeMode) {
      if (firstMergeRegion === null) {
        setFirstMergeRegion(regionLabel);
        setSelectedRegion(regionLabel);
      } else if (regionLabel !== firstMergeRegion) {
        // Merge the two regions
        mergeWithRegion(regionLabel);
        setFirstMergeRegion(null);
        setMergeMode(false);
      }
      return;
    }

    setSelectedRegion(regionLabel);
  }, [editMode, processedData, mergeMode, firstMergeRegion, mergeWithRegion, multiSelectMode, handleMultiSelectClick]);

  // Combined mouse down handler
  const handleCanvasMouseDown = useCallback((e) => {
    if (splitMode && selectedRegion !== null) {
      handleSplitMouseDown(e);
    } else if (regionalMode) {
      handleSelectionMouseDown(e);
    } else if (roiMode) {
      const canvas = canvasRef.current;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
      const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));
      setRoiStart({ x, y });
    }
  }, [splitMode, selectedRegion, regionalMode, roiMode, handleSplitMouseDown, handleSelectionMouseDown]);

  // Combined mouse move handler
  const handleCanvasMouseMove = useCallback((e) => {
    if (isDrawingSplit) {
      handleSplitMouseMove(e);
    } else if (isDrawingSelection) {
      handleSelectionMouseMove(e);
    } else if (roiMode && roiStart) {
      handleROIMouseMove(e);
    }
  }, [isDrawingSplit, isDrawingSelection, roiMode, roiStart, handleSplitMouseMove, handleSelectionMouseMove, handleROIMouseMove]);

  // Combined mouse up handler
  const handleCanvasMouseUp = useCallback(() => {
    if (isDrawingSplit) {
      handleSplitMouseUp();
    } else if (isDrawingSelection) {
      handleSelectionMouseUp();
    } else if (roiStart) {
      handleROIMouseUp();
    }
  }, [isDrawingSplit, isDrawingSelection, roiStart, handleSplitMouseUp, handleSelectionMouseUp, handleROIMouseUp]);

  // Undo
  const undo = useCallback(() => {
    if (historyIndex <= 0) return;

    const previousState = editHistory[historyIndex - 1];
    const restoredData = {
      ...processedData,
      ...previousState.data,
      centroids: previousState.data.centroids,
      labCentroids: previousState.data.labCentroids,
      palette: previousState.data.palette,
      labels: new Uint32Array(previousState.data.labels),
      assignments: new Uint16Array(previousState.data.assignments),
      regions: previousState.data.regions,
      numRegions: previousState.data.numRegions
    };

    setProcessedData(restoredData);
    setHistoryIndex(historyIndex - 1);
    rerenderCanvas(restoredData);
  }, [historyIndex, editHistory, processedData]);

  // Redo
  const redo = useCallback(() => {
    if (historyIndex >= editHistory.length - 1) return;

    const nextState = editHistory[historyIndex + 1];
    const restoredData = {
      ...processedData,
      ...nextState.data,
      centroids: nextState.data.centroids,
      labCentroids: nextState.data.labCentroids,
      palette: nextState.data.palette,
      labels: new Uint32Array(nextState.data.labels),
      assignments: new Uint16Array(nextState.data.assignments),
      regions: nextState.data.regions,
      numRegions: nextState.data.numRegions
    };

    setProcessedData(restoredData);
    setHistoryIndex(historyIndex + 1);
    rerenderCanvas(restoredData);
  }, [historyIndex, editHistory, processedData]);

  // Change region color
  const changeRegionColor = useCallback((newColorHex) => {
    if (!processedData || selectedRegion === null) return;

    // Save current state
    saveToHistory(processedData, `Color change for region ${selectedRegion}`);

    // Convert hex to RGB
    const r = parseInt(newColorHex.substr(1, 2), 16);
    const g = parseInt(newColorHex.substr(3, 2), 16);
    const b = parseInt(newColorHex.substr(5, 2), 16);

    // Convert to LAB for better color management
    const [l, a, b_lab] = rgbToLab(r, g, b);

    // Update centroids
    const newCentroids = [...processedData.centroids];
    newCentroids[selectedRegion] = [r, g, b];

    // Update LAB centroids
    const newLabCentroids = [...processedData.labCentroids];
    if (processedData.regions[selectedRegion]) {
      const colorIdx = processedData.regions[selectedRegion].color;
      if (newLabCentroids[colorIdx]) {
        newLabCentroids[colorIdx] = [l, a, b_lab];
      }
    }

    // Update palette
    const newPalette = processedData.palette.map(color => {
      if (color.label === selectedRegion) {
        const brightness = (r * 0.299 + g * 0.587 + b * 0.114);
        return {
          ...color,
          rgb: [r, g, b],
          hex: newColorHex,
          brightness,
          name: getColorName([r, g, b])
        };
      }
      return color;
    });

    // Update processed data
    const updatedData = {
      ...processedData,
      centroids: newCentroids,
      labCentroids: newLabCentroids,
      palette: newPalette
    };

    setProcessedData(updatedData);

    // Re-render current view
    rerenderCanvas(updatedData);
  }, [processedData, selectedRegion, activeView, saveToHistory]);

  // Change region number (reassign to different palette color)
  const changeRegionNumber = useCallback((newNumber) => {
    if (!processedData || selectedRegion === null) return;

    const targetPaletteColor = processedData.palette.find(p => p.id === parseInt(newNumber));
    if (!targetPaletteColor) return;

    // Save current state
    saveToHistory(processedData, `Number change for region ${selectedRegion} to #${newNumber}`);

    // Find the color index for the target palette color
    const targetColorIdx = processedData.palette.indexOf(targetPaletteColor);

    // Update all pixels in this region to use the new color
    const newAssignments = new Uint16Array(processedData.assignments);
    for (let i = 0; i < processedData.labels.length; i++) {
      if (processedData.labels[i] === selectedRegion) {
        newAssignments[i] = targetColorIdx;
      }
    }

    // Update region stats
    const newRegions = [...processedData.regions];
    if (newRegions[selectedRegion]) {
      newRegions[selectedRegion].color = targetColorIdx;
    }

    const updatedData = {
      ...processedData,
      assignments: newAssignments,
      regions: newRegions
    };

    setProcessedData(updatedData);
    rerenderCanvas(updatedData);
  }, [processedData, selectedRegion, activeView, saveToHistory]);

  // Get color name helper
  const getColorName = useCallback((rgb) => {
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
  }, []);

  // Merge selected regions
  const mergeSelectedRegions = useCallback(() => {
    if (!processedData || selectedRegions.length < 2) return;

    saveToHistory(processedData, `Merge ${selectedRegions.length} regions`);

    const updatedData = mergeMultipleRegions(processedData, selectedRegions);

    setProcessedData(updatedData);
    setSelectedRegions([]);
    setMultiSelectMode(false);
    rerenderCanvas(updatedData);
  }, [processedData, selectedRegions, saveToHistory, rerenderCanvas]);

  // Renumber and cleanup functions
  const handleRenumberRegions = useCallback(() => {
    if (!processedData) return;

    saveToHistory(processedData, 'Renumber regions');

    const updatedData = renumberRegions(processedData);

    setProcessedData(updatedData);
    rerenderCanvas(updatedData);
  }, [processedData, saveToHistory, rerenderCanvas]);

  const handleRemoveUnusedColors = useCallback(() => {
    if (!processedData) return;

    saveToHistory(processedData, 'Remove unused colors');

    const updatedData = removeUnusedColors(processedData);

    setProcessedData(updatedData);
    rerenderCanvas(updatedData);
  }, [processedData, saveToHistory, rerenderCanvas]);

  // Clear all regional selections
  const clearRegionalSelections = useCallback(() => {
    setRegionalSelections([]);
    setCurrentSelection(null);
  }, []);

  // Update selection settings
  const updateSelectionSettings = useCallback((index, newSettings) => {
    setRegionalSelections(prev => prev.map((sel, i) =>
      i === index ? { ...sel, settings: { ...sel.settings, ...newSettings } } : sel
    ));
  }, []);

  // Export region configuration
  const handleExportConfig = useCallback(() => {
    if (!processedData) return;
    downloadRegionConfig(processedData);
  }, [processedData]);

  // Import region configuration
  const handleImportConfig = useCallback((event) => {
    const file = event.target.files?.[0];
    if (!file || !processedData) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const config = JSON.parse(e.target.result);
        const updatedData = importRegionConfig(processedData, config);
        saveToHistory(processedData, 'Import configuration');
        setProcessedData(updatedData);
        rerenderCanvas(updatedData);
        alert('Configuration imported successfully!');
      } catch (error) {
        alert(`Failed to import configuration: ${error.message}`);
      }
    };
    reader.readAsText(file);
  }, [processedData, saveToHistory, rerenderCanvas]);

  // Render visual feedback for selections and split line
  useEffect(() => {
    if (!canvasRef.current || !processedData) return;

    const ctx = canvasRef.current.getContext('2d');

    // Highlight multiple selected regions
    if (multiSelectMode && selectedRegions.length > 0) {
      highlightMultipleRegions(ctx, processedData, selectedRegions, 'rgba(128, 0, 255, 0.4)');
    }

    // Draw split line preview
    if (splitMode && splitPath.length > 0) {
      drawSplitLinePreview(ctx, splitPath);
    }

    // Draw current selection preview
    if (regionalMode && currentSelection) {
      const color = currentSelection.color?.fill || 'rgba(0, 255, 255, 0.3)';
      drawSelectionOverlay(ctx, currentSelection, color);
    }

    // Draw existing regional configs with their assigned colors
    if (regionalMode && regionalConfigs.length > 0) {
      regionalConfigs.forEach((config) => {
        if (!config.enabled) return; // Skip disabled regions

        const isActive = config.id === activeRegionId;
        const fillColor = config.color?.fill || 'rgba(0, 255, 255, 0.25)';
        const strokeColor = config.color?.stroke || '#00FFFF';

        // Draw selection with custom styling
        drawSelectionOverlay(ctx, config, fillColor);

        // Draw stroke for active region
        if (isActive) {
          ctx.save();
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 3;
          ctx.setLineDash([5, 5]);

          if (config.type === 'rectangle' && config.points.length >= 2) {
            const [p1, p2] = config.points;
            const x = Math.min(p1.x, p2.x);
            const y = Math.min(p1.y, p2.y);
            const w = Math.abs(p2.x - p1.x);
            const h = Math.abs(p2.y - p1.y);
            ctx.strokeRect(x, y, w, h);
          } else if (config.type === 'circle' && config.points.length >= 2) {
            const [center, edge] = config.points;
            const radius = Math.sqrt(Math.pow(edge.x - center.x, 2) + Math.pow(edge.y - center.y, 2));
            ctx.beginPath();
            ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
            ctx.stroke();
          } else if (config.type === 'lasso' && config.points.length > 2) {
            ctx.beginPath();
            ctx.moveTo(config.points[0].x, config.points[0].y);
            config.points.forEach(p => ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.stroke();
          }

          ctx.restore();
        }

        // Draw region label
        if (config.points.length >= 2) {
          let labelX, labelY;

          if (config.type === 'rectangle') {
            const [p1, p2] = config.points;
            labelX = Math.min(p1.x, p2.x) + 5;
            labelY = Math.min(p1.y, p2.y) + 16;
          } else if (config.type === 'circle') {
            labelX = config.points[0].x - 20;
            labelY = config.points[0].y - 5;
          } else {
            // Lasso - use first point
            labelX = config.points[0].x + 5;
            labelY = config.points[0].y + 16;
          }

          ctx.save();
          ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
          ctx.fillRect(labelX - 2, labelY - 12, ctx.measureText(config.name).width + 8, 16);
          ctx.fillStyle = strokeColor;
          ctx.font = 'bold 11px sans-serif';
          ctx.fillText(config.name, labelX + 2, labelY);
          ctx.restore();
        }
      });
    }
  }, [processedData, multiSelectMode, selectedRegions, splitMode, splitPath, regionalMode, currentSelection, regionalConfigs, activeRegionId]);

  // Export functions
  const exportPNG = useCallback(() => {
    if (!canvasRef.current || !processedData) return;

    try {
      // Create export canvas with current view
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = processedData.width;
      exportCanvas.height = processedData.height;
      const exportCtx = exportCanvas.getContext('2d');

      // Calculate dynamic font settings for export (slightly larger for print quality)
      const dynamicSettings = calculateDynamicFontSize(processedData);
      const exportFontSize = Math.round(dynamicSettings.fontSize * 1.15);
      const exportLineWidth = Math.round(dynamicSettings.lineWidth * 1.2 * 10) / 10;

      // Render current view with export quality
      if (activeView === 'numbered') {
        renderNumberedView(exportCtx, processedData, {
          lineWidth: exportLineWidth,
          fontSize: exportFontSize,
          numberBackground: true,
          minRegionSizeForNumber: dynamicSettings.minRegionSizeForNumber,
          minDistanceFromEdge: 5,
          printSafe: true
        });
      } else if (activeView === 'colored') {
        renderColoredView(exportCtx, processedData);
      } else if (activeView === 'outlines') {
        renderColoredWithOutlines(exportCtx, processedData, exportLineWidth);
      }

      const link = document.createElement('a');
      link.download = `paint-by-numbers-${activeView}-${processedData.width}x${processedData.height}-${Date.now()}.png`;
      link.href = exportCanvas.toDataURL('image/png', 1.0);
      link.click();
    } catch (error) {
      console.error('PNG export error:', error);
      alert(`Failed to export PNG: ${error.message}`);
    }
  }, [activeView, processedData, calculateDynamicFontSize]);
  
  const exportSVGFile = useCallback(() => {
    if (userTier === 'free') {
      alert('SVG export is available in PRO and BUSINESS tiers. Upgrade to unlock!');
      return;
    }
    
    if (!processedData) return;
    
    const svgContent = exportToSVG(processedData, activeView);
    downloadSVG(svgContent, `paint-by-numbers-${activeView}-${Date.now()}.svg`);
  }, [userTier, processedData, activeView]);
  
  const exportPDFFile = useCallback(async () => {
    if (userTier === 'free') {
      alert('PDF export is available in PRO and BUSINESS tiers. Upgrade to unlock!');
      return;
    }

    if (!processedData || !canvasRef.current) return;

    try {
      // Create temporary canvases for both views
      const numberedCanvas = document.createElement('canvas');
      const coloredCanvas = document.createElement('canvas');

      numberedCanvas.width = processedData.width;
      numberedCanvas.height = processedData.height;
      coloredCanvas.width = processedData.width;
      coloredCanvas.height = processedData.height;

      const numberedCtx = numberedCanvas.getContext('2d');
      const coloredCtx = coloredCanvas.getContext('2d');

      // Calculate dynamic font settings for PDF export
      const dynamicSettings = calculateDynamicFontSize(processedData);
      const pdfFontSize = Math.round(dynamicSettings.fontSize * 1.15);
      const pdfLineWidth = Math.round(dynamicSettings.lineWidth * 1.2 * 10) / 10;

      // Render with print-safe options for PDF
      renderNumberedView(numberedCtx, processedData, {
        lineWidth: pdfLineWidth,
        fontSize: pdfFontSize,
        numberBackground: true,
        minRegionSizeForNumber: dynamicSettings.minRegionSizeForNumber,
        minDistanceFromEdge: 5,
        printSafe: true
      });

      renderColoredView(coloredCtx, processedData);

      await exportToPDF(processedData, numberedCanvas, coloredCanvas, {
        paperSize,
        orientation: paperOrientation,
        includeCropMarks: true,
        includeRegistrationMarks: false,
        quality: 0.95
      });

      alert('PDF exported successfully!');
    } catch (error) {
      console.error('PDF export error:', error);
      alert(`PDF export failed: ${error.message}`);
    }
  }, [userTier, processedData, calculateDynamicFontSize]);

  // Print function
  const printCanvas = useCallback(() => {
    if (!canvasRef.current || !processedData) return;

    try {
      // Create a high-quality print canvas
      const printCanvas = document.createElement('canvas');
      printCanvas.width = processedData.width;
      printCanvas.height = processedData.height;
      const printCtx = printCanvas.getContext('2d');

      // Calculate dynamic font settings for print
      const dynamicSettings = calculateDynamicFontSize(processedData);
      const printFontSize = Math.round(dynamicSettings.fontSize * 1.15);
      const printLineWidth = Math.round(dynamicSettings.lineWidth * 1.2 * 10) / 10;

      // Render with print-optimized settings
      if (activeView === 'numbered') {
        renderNumberedView(printCtx, processedData, {
          lineWidth: printLineWidth,
          fontSize: printFontSize,
          numberBackground: true,
          minRegionSizeForNumber: dynamicSettings.minRegionSizeForNumber,
          minDistanceFromEdge: 5,
          printSafe: true
        });
      } else if (activeView === 'colored') {
        renderColoredView(printCtx, processedData);
      } else if (activeView === 'outlines') {
        renderColoredWithOutlines(printCtx, processedData, printLineWidth);
      }

      const dataUrl = printCanvas.toDataURL('image/png', 1.0);

      const printWindow = window.open('', '_blank');
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Paint by Numbers - ${activeView.charAt(0).toUpperCase() + activeView.slice(1)} View</title>
            <style>
              @page { size: ${paperOrientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 0.5in; }
              body { margin: 0; display: flex; justify-content: center; align-items: center; min-height: 100vh; background: white; }
              img { max-width: 100%; height: auto; display: block; }
              @media print {
                body { margin: 0; background: white; }
                img { width: 100%; page-break-inside: avoid; }
              }
            </style>
          </head>
          <body>
            <img src="${dataUrl}" alt="Paint by Numbers Canvas" onload="setTimeout(() => window.print(), 250);" />
          </body>
        </html>
      `);
      printWindow.document.close();
    } catch (error) {
      console.error('Print error:', error);
      alert(`Failed to print: ${error.message}`);
    }
  }, [processedData, activeView, paperOrientation, calculateDynamicFontSize]);
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-4">
      <div className="max-w-[2000px] mx-auto">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="flex items-center justify-center gap-3 mb-3">
            <Sparkles className="w-12 h-12 text-yellow-400 animate-pulse" />
            <h1 className="text-5xl font-black text-white">
              Paint by Numbers
            </h1>
          </div>
          <div className="flex items-center justify-center gap-3 mt-3">
            <span className={`px-4 py-1 rounded-full text-sm font-bold ${
              userTier === 'free' ? 'bg-gray-600' : 
              userTier === 'pro' ? 'bg-purple-600' : 'bg-yellow-600'
            } text-white`}>
              {userTier.toUpperCase()} Tier
            </span>
            {userTier === 'free' && (
              <button
                onClick={() => setUserTier('pro')}
                className="px-4 py-1 rounded-full text-sm font-bold bg-gradient-to-r from-purple-600 to-pink-600 text-white hover:from-purple-700 hover:to-pink-700 transition"
              >
                ⬆️ Upgrade to PRO
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          {/* Left Panel */}
          <div className="xl:col-span-1 space-y-4">
            {/* Upload */}
            <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl p-6 border border-purple-500/30">
              <h2 className="text-xl font-bold mb-4 text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-purple-400" />
                Upload Image
              </h2>
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white py-3 px-4 rounded-xl hover:from-purple-700 hover:to-pink-700 transition-all shadow-xl flex items-center justify-center gap-2 font-bold"
              >
                <ImageIcon className="w-5 h-5" />
                Select Image
              </button>
              {image && (
                <div className="mt-4">
                  <img src={image.src} alt="Original" className="w-full rounded-xl border-2 border-purple-500/50" />

                  {/* Configure Regional Settings Button - Pre-processing mode */}
                  <button
                    onClick={() => {
                      setRegionalConfigMode(!regionalConfigMode);
                      setRegionalMode(!regionalConfigMode);
                      if (!regionalConfigMode) {
                        // Entering config mode - disable other modes
                        setSplitMode(false);
                        setMergeMode(false);
                        setMultiSelectMode(false);
                        setEditMode(false);
                        setRoiMode(false);
                      }
                    }}
                    className={`w-full mt-3 py-3 px-4 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 font-bold ${
                      regionalConfigMode
                        ? 'bg-gradient-to-r from-cyan-600 to-teal-600 text-white ring-2 ring-cyan-400'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    <Target className="w-5 h-5" />
                    {regionalConfigMode ? 'Exit Regional Config' : 'Configure Regional Settings'}
                  </button>

                  {regionalConfigMode && (
                    <div className="mt-2 p-3 bg-cyan-900/30 rounded-lg border border-cyan-500/30">
                      <p className="text-xs text-cyan-300">
                        <strong>Pre-Processing Mode:</strong> Draw regions on the original image before generating artwork. Each region can have custom settings.
                      </p>
                      {regionalConfigs.length > 0 && (
                        <p className="text-xs text-cyan-400 mt-1">
                          {regionalConfigs.length} region{regionalConfigs.length > 1 ? 's' : ''} configured
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Artistic Styles */}
            {image && (
              <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl p-6 border border-purple-500/30">
                <h2 className="text-xl font-bold mb-4 text-white flex items-center gap-2">
                  <Brush className="w-5 h-5 text-purple-400" />
                  Artistic Style
                </h2>
                <div className="space-y-3">
                  {[
                    { id: 'none', label: '🎨 None' },
                    { id: 'oil', label: '🖼️ Oil Painting' },
                    { id: 'watercolor', label: '💧 Watercolor' },
                    { id: 'sketch', label: '✏️ Sketch' }
                  ].map(style => (
                    <button
                      key={style.id}
                      onClick={() => setArtisticStyle(style.id)}
                      className={`w-full p-3 rounded-xl transition ${
                        artisticStyle === style.id
                          ? 'bg-purple-600 text-white shadow-lg'
                          : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }`}
                    >
                      {style.label}
                    </button>
                  ))}
                  
                  {artisticStyle !== 'none' && (
                    <div>
                      <label className="text-sm text-gray-300 block mb-2">
                        Intensity: {styleIntensity}
                      </label>
                      <input
                        type="range"
                        min="10"
                        max="100"
                        value={styleIntensity}
                        onChange={(e) => setStyleIntensity(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Presets */}
            {image && (
              <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl p-6 border border-purple-500/30">
                <h2 className="text-xl font-bold mb-4 text-white">Quick Presets</h2>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(presets).map(([key, presetData]) => (
                    <button
                      key={key}
                      onClick={() => applyPreset(key)}
                      className={`p-3 rounded-xl transition text-left ${
                        preset === key
                          ? 'bg-purple-600 text-white shadow-lg'
                          : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                      }`}
                    >
                      <div className="text-2xl mb-1">{presetData.icon}</div>
                      <div className="font-bold text-xs">{presetData.name}</div>
                    </button>
                  ))}
                </div>
                
                <button
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="w-full mt-4 bg-gray-700 text-white py-2 px-4 rounded-lg hover:bg-gray-600 transition flex items-center justify-center gap-2"
                >
                  <Sliders className="w-4 h-4" />
                  {showAdvanced ? 'Hide' : 'Show'} Advanced
                </button>
                
                {showAdvanced && (
                  <div className="mt-4 space-y-4">
                    <div className="border-b border-gray-600 pb-3">
                      <h3 className="text-sm font-bold text-purple-300 mb-3">Processing Settings</h3>
                      <div className="space-y-3">
                        <div>
                          <label className="text-sm text-gray-300 block mb-2">
                            Colors: {settings.numColors}
                            {settings.numColors > tierLimits[userTier].maxColors && (
                              <span className="text-red-400 ml-2">(Exceeds limit!)</span>
                            )}
                          </label>
                          <input
                            type="range"
                            min="6"
                            max="24"
                            value={settings.numColors}
                            onChange={(e) => setSettings(s => ({ ...s, numColors: Number(e.target.value) }))}
                            className="w-full"
                          />
                        </div>

                        <div>
                          <label className="text-sm text-gray-300 block mb-2">
                            Min Region: {settings.minRegionSize}px
                          </label>
                          <input
                            type="range"
                            min="50"
                            max="500"
                            step="50"
                            value={settings.minRegionSize}
                            onChange={(e) => setSettings(s => ({ ...s, minRegionSize: Number(e.target.value) }))}
                            className="w-full"
                          />
                        </div>

                        <div>
                          <label className="text-sm text-gray-300 block mb-2">
                            Smoothing: {settings.smoothing}
                          </label>
                          <input
                            type="range"
                            min="0"
                            max="10"
                            value={settings.smoothing}
                            onChange={(e) => setSettings(s => ({ ...s, smoothing: Number(e.target.value) }))}
                            className="w-full"
                          />
                        </div>

                        <div>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={faceAware}
                              onChange={(e) => setFaceAware(e.target.checked)}
                              disabled={portraitMode}
                              className="w-4 h-4 text-purple-600 bg-gray-600 border-gray-500 rounded focus:ring-purple-500 disabled:opacity-50"
                            />
                            <span className="text-sm text-gray-300">
                              👤 Face-Aware Mode <span className="text-xs text-purple-400">(Preserves facial details)</span>
                            </span>
                          </label>

                          {/* Face-Aware Settings */}
                          {faceAware && (
                            <div className="mt-3 ml-6 bg-purple-900/30 rounded-lg p-3 border border-purple-500/30">
                              <div className="text-xs font-semibold text-purple-300 mb-2">Face Region Settings</div>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="text-[10px] text-gray-400 block mb-1">Face Smoothing</label>
                                  <input
                                    type="number"
                                    min="0"
                                    max="5"
                                    value={faceSettings.faceSmoothing}
                                    onChange={(e) => setFaceSettings(prev => ({
                                      ...prev,
                                      faceSmoothing: parseInt(e.target.value)
                                    }))}
                                    className="w-full bg-gray-700 text-white rounded px-2 py-1 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] text-gray-400 block mb-1">Face Min Region</label>
                                  <input
                                    type="number"
                                    min="10"
                                    max="100"
                                    value={faceSettings.faceMinRegionSize}
                                    onChange={(e) => setFaceSettings(prev => ({
                                      ...prev,
                                      faceMinRegionSize: parseInt(e.target.value)
                                    }))}
                                    className="w-full bg-gray-700 text-white rounded px-2 py-1 text-xs"
                                  />
                                </div>
                              </div>
                              <div className="text-xs font-semibold text-purple-300 mb-2 mt-3">Background Settings</div>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="text-[10px] text-gray-400 block mb-1">BG Smoothing</label>
                                  <input
                                    type="number"
                                    min="0"
                                    max="10"
                                    value={faceSettings.backgroundSmoothing}
                                    onChange={(e) => setFaceSettings(prev => ({
                                      ...prev,
                                      backgroundSmoothing: parseInt(e.target.value)
                                    }))}
                                    className="w-full bg-gray-700 text-white rounded px-2 py-1 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] text-gray-400 block mb-1">BG Min Region</label>
                                  <input
                                    type="number"
                                    min="50"
                                    max="500"
                                    value={faceSettings.backgroundMinRegionSize}
                                    onChange={(e) => setFaceSettings(prev => ({
                                      ...prev,
                                      backgroundMinRegionSize: parseInt(e.target.value)
                                    }))}
                                    className="w-full bg-gray-700 text-white rounded px-2 py-1 text-xs"
                                  />
                                </div>
                              </div>
                              <div className="text-[10px] text-gray-500 mt-2">
                                Face regions get smaller minimum size and less smoothing to preserve details
                              </div>
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={portraitMode}
                              onChange={(e) => {
                                setPortraitMode(e.target.checked);
                                if (e.target.checked) setFaceAware(false);
                              }}
                              className="w-4 h-4 text-purple-600 bg-gray-600 border-gray-500 rounded focus:ring-purple-500"
                            />
                            <span className="text-sm text-gray-300">
                              🎨 Portrait Mode <span className="text-xs text-purple-400">(Professional portrait pipeline)</span>
                            </span>
                          </label>
                          {portraitMode && (
                            <div className="mt-2 ml-6 text-xs text-gray-400">
                              <div>✓ Semantic facial landmarks</div>
                              <div>✓ Localized LAB refinement</div>
                              <div>✓ Entropy minimization</div>
                              <div>✓ Hierarchical contours</div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-purple-300 mb-3">📄 Print Settings</h3>
                      <div className="space-y-3">
                        <div>
                          <label className="text-sm text-gray-300 block mb-2">Paper Size</label>
                          <select
                            value={paperSize}
                            onChange={(e) => setPaperSize(e.target.value)}
                            className="w-full bg-gray-600 text-white rounded px-3 py-2 text-sm"
                          >
                            <option value="a4">A4 (210×297mm)</option>
                            <option value="a3">A3 (297×420mm)</option>
                            <option value="letter">Letter (8.5×11")</option>
                            <option value="tabloid">Tabloid (11×17")</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-sm text-gray-300 block mb-2">Orientation</label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={() => setPaperOrientation('portrait')}
                              className={`py-2 px-3 rounded text-sm transition ${
                                paperOrientation === 'portrait'
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
                              }`}
                            >
                              📄 Portrait
                            </button>
                            <button
                              onClick={() => setPaperOrientation('landscape')}
                              className={`py-2 px-3 rounded text-sm transition ${
                                paperOrientation === 'landscape'
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
                              }`}
                            >
                              📜 Landscape
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Process Button */}
            {image && (
              <button
                onClick={processImage}
                disabled={processing}
                className="w-full bg-gradient-to-r from-green-600 to-emerald-600 text-white py-4 px-6 rounded-2xl hover:from-green-700 hover:to-emerald-700 transition-all shadow-2xl disabled:from-gray-600 disabled:to-gray-700 flex items-center justify-center gap-2 font-bold text-lg"
              >
                <Wand2 className="w-6 h-6" />
                {processing ? 'Processing...' : 'Generate Artwork'}
              </button>
            )}

            {processing && (
              <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl p-6 border border-purple-500/30">
                <div className="w-full bg-gray-700 rounded-full h-4 overflow-hidden mb-2">
                  <div 
                    className="bg-gradient-to-r from-purple-600 to-pink-600 h-full transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  ></div>
                </div>
                <p className="text-sm text-gray-400 text-center">{progressStep}</p>
              </div>
            )}
          </div>

          {/* Main Canvas */}
          <div className="xl:col-span-3">
            <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl p-6 border border-purple-500/30">
              <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
                <h2 className="text-2xl font-bold text-white flex items-center gap-2">
                  <Eye className="w-6 h-6 text-purple-400" />
                  Canvas
                </h2>
                
                {processedData && (
                  <div className="flex gap-2 flex-wrap">
                    <div className="flex gap-1 bg-gray-700 rounded-lg p-1">
                      {[
                        { id: 'numbered', label: 'Numbered' },
                        { id: 'colored', label: 'Colored' },
                        { id: 'outlines', label: 'With Outlines' }
                      ].map(view => (
                        <button
                          key={view.id}
                          onClick={() => setActiveView(view.id)}
                          className={`px-3 py-1 rounded text-sm transition ${
                            activeView === view.id ? 'bg-purple-600 text-white' : 'text-gray-300 hover:bg-gray-600'
                          }`}
                        >
                          {view.label}
                        </button>
                      ))}
                    </div>
                    
                    <button
                      onClick={() => setEditMode(!editMode)}
                      className={`px-4 py-2 rounded-lg transition flex items-center gap-2 ${
                        editMode ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    
                    <button
                      onClick={() => setRoiMode(!roiMode)}
                      className={`px-4 py-2 rounded-lg transition flex items-center gap-2 ${
                        roiMode ? 'bg-green-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                      title="Region of Interest"
                    >
                      <Crop className="w-4 h-4" />
                    </button>

                    {/* Split Region Tool */}
                    <button
                      onClick={() => {
                        setSplitMode(!splitMode);
                        if (!splitMode) {
                          setMergeMode(false);
                          setMultiSelectMode(false);
                          setRegionalMode(false);
                        }
                      }}
                      className={`px-4 py-2 rounded-lg transition flex items-center gap-2 ${
                        splitMode ? 'bg-orange-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                      title="Split Region - Select a region then draw a line to split it"
                    >
                      <Scissors className="w-4 h-4" />
                    </button>

                    {/* Multi-Select Tool */}
                    <button
                      onClick={() => {
                        setMultiSelectMode(!multiSelectMode);
                        if (!multiSelectMode) {
                          setSplitMode(false);
                          setMergeMode(false);
                          setRegionalMode(false);
                          setSelectedRegions([]);
                        }
                      }}
                      className={`px-4 py-2 rounded-lg transition flex items-center gap-2 ${
                        multiSelectMode ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                      title="Multi-Select - Click regions to select multiple, then merge"
                    >
                      <Layers className="w-4 h-4" />
                    </button>

                    {/* Regional Processing Tool */}
                    <button
                      onClick={() => {
                        setRegionalMode(!regionalMode);
                        if (!regionalMode) {
                          setSplitMode(false);
                          setMergeMode(false);
                          setMultiSelectMode(false);
                        }
                      }}
                      className={`px-4 py-2 rounded-lg transition flex items-center gap-2 ${
                        regionalMode ? 'bg-cyan-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                      title="Regional Processing - Define areas with different settings"
                    >
                      <Target className="w-4 h-4" />
                    </button>

                    <button
                      onClick={handleRenumberRegions}
                      className="bg-yellow-600 text-white py-2 px-4 rounded-lg hover:bg-yellow-700 transition flex items-center gap-2"
                      title="Renumber regions sequentially from 1"
                    >
                      #
                    </button>

                    <button
                      onClick={handleRemoveUnusedColors}
                      className="bg-red-600 text-white py-2 px-4 rounded-lg hover:bg-red-700 transition flex items-center gap-2"
                      title="Remove unused colors from palette"
                    >
                      <Sparkles className="w-4 h-4" />
                    </button>
                    
                    <div className="relative group">
                      <button className="bg-green-600 text-white py-2 px-4 rounded-lg hover:bg-green-700 transition flex items-center gap-2">
                        <Download className="w-4 h-4" />
                        Export & Print
                      </button>
                      <div className="absolute right-0 mt-2 w-56 bg-gray-800 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10">
                        <button onClick={printCanvas} className="w-full text-left px-4 py-2 hover:bg-gray-700 text-white rounded-t-lg flex items-center gap-2">
                          <Printer className="w-4 h-4" />
                          Print Current View
                        </button>
                        <button onClick={exportPNG} className="w-full text-left px-4 py-2 hover:bg-gray-700 text-white flex items-center gap-2">
                          <Download className="w-4 h-4" />
                          Export PNG
                        </button>
                        <button onClick={exportSVGFile} className="w-full text-left px-4 py-2 hover:bg-gray-700 text-white flex items-center gap-2">
                          <Download className="w-4 h-4" />
                          Export SVG {userTier === 'free' && '🔒'}
                        </button>
                        <button onClick={exportPDFFile} className="w-full text-left px-4 py-2 hover:bg-gray-700 text-white flex items-center gap-2">
                          <Download className="w-4 h-4" />
                          Export PDF Kit {userTier === 'free' && '🔒'}
                        </button>
                        <div className="border-t border-gray-600 my-1"></div>
                        <button onClick={handleExportConfig} className="w-full text-left px-4 py-2 hover:bg-gray-700 text-white flex items-center gap-2">
                          <Sliders className="w-4 h-4" />
                          Export Config (JSON)
                        </button>
                        <button onClick={() => configInputRef.current?.click()} className="w-full text-left px-4 py-2 hover:bg-gray-700 text-white rounded-b-lg flex items-center gap-2">
                          <Upload className="w-4 h-4" />
                          Import Config
                        </button>
                      </div>
                    </div>

                    {/* Hidden config file input */}
                    <input
                      ref={configInputRef}
                      type="file"
                      accept=".json"
                      onChange={handleImportConfig}
                      className="hidden"
                    />
                  </div>
                )}
              </div>

              <div className="border-4 border-gray-700 rounded-2xl overflow-hidden bg-white min-h-[600px] flex items-center justify-center relative">
                {/* Show canvas when: processed data exists OR in regional config mode with image */}
                {(processedData || (regionalConfigMode && image)) ? (
                  <>
                    <canvas
                      ref={canvasRef}
                      className={`max-w-full h-auto ${
                        splitMode ? 'cursor-crosshair' :
                        multiSelectMode ? 'cursor-pointer' :
                        regionalMode ? 'cursor-cell' :
                        regionalConfigMode ? 'cursor-cell' :
                        'cursor-crosshair'
                      }`}
                      onClick={handleCanvasClick}
                      onMouseDown={handleCanvasMouseDown}
                      onMouseMove={handleCanvasMouseMove}
                      onMouseUp={handleCanvasMouseUp}
                    />

                    {/* Regional Config Mode Indicator */}
                    {regionalConfigMode && !processedData && (
                      <div className="absolute top-4 left-4 bg-gradient-to-br from-cyan-600 to-teal-600 text-white px-4 py-3 rounded-xl shadow-2xl max-w-sm border border-cyan-400/50">
                        <div className="flex items-center gap-2 mb-1">
                          <Target className="w-5 h-5" />
                          <div className="text-sm font-bold">Pre-Processing Config Mode</div>
                        </div>
                        <div className="text-xs text-cyan-100">
                          Draw regions on the original image. Each region can have custom processing settings.
                        </div>
                      </div>
                    )}
                    
                    {editMode && (
                      <div className="absolute top-4 left-4 bg-gradient-to-br from-blue-600 to-blue-700 text-white px-5 py-4 rounded-xl shadow-2xl max-w-md border border-blue-400/50">
                        <div className="flex items-center gap-2 mb-2">
                          <Edit3 className="w-5 h-5" />
                          <div className="text-lg font-bold">Professional Edit Mode</div>
                        </div>
                        <div className="text-xs text-blue-100 mb-3">Click any region to edit properties</div>

                        {/* Linked Edit Toggle */}
                        <div className="bg-blue-500/30 rounded-lg p-3 mb-3">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={linkedEditMode}
                              onChange={(e) => setLinkedEditMode(e.target.checked)}
                              className="w-4 h-4 text-green-600 bg-gray-600 border-gray-500 rounded focus:ring-green-500"
                            />
                            <span className="text-sm font-semibold">Link Edits Across All Tabs</span>
                          </label>
                          <div className="text-xs text-blue-200 mt-1">
                            Changes will apply to numbered, colored, and outline views
                          </div>
                        </div>

                        {/* Manual Merge Region Button */}
                        <button
                          onClick={() => {
                            setMergeMode(!mergeMode);
                            setFirstMergeRegion(null);
                          }}
                          className={`w-full mb-3 py-2 px-4 rounded-lg font-semibold text-sm transition flex items-center justify-center gap-2 ${
                            mergeMode
                              ? 'bg-green-500 text-white'
                              : 'bg-blue-500/50 text-white hover:bg-blue-500'
                          }`}
                        >
                          {mergeMode ? (
                            <>
                              <span className="text-lg">X</span> Cancel Merge Mode
                            </>
                          ) : (
                            <>
                              <span className="text-lg">+</span> Merge Region Manual
                            </>
                          )}
                        </button>

                        {mergeMode && (
                          <div className="bg-green-500/30 rounded-lg p-3 mb-3 border border-green-400/50">
                            <div className="text-sm font-bold mb-1">Manual Merge Mode Active</div>
                            <div className="text-xs">
                              {firstMergeRegion === null
                                ? 'Step 1: Click the first region to merge'
                                : `Step 2: Click another region to merge with Region #${firstMergeRegion}`}
                            </div>
                          </div>
                        )}

                        {selectedRegion !== null && processedData.regions[selectedRegion] && (
                          <div className="mt-3 pt-3 border-t border-blue-400/50 space-y-4">
                            {/* Region Info */}
                            <div className="bg-blue-500/30 rounded-lg p-3">
                              <div className="text-sm font-semibold mb-2">📍 Region #{selectedRegion}</div>
                              <div className="grid grid-cols-2 gap-2 text-xs">
                                <div>
                                  <span className="text-blue-200">Size:</span>
                                  <span className="ml-1 font-semibold">{processedData.regions[selectedRegion].size}px</span>
                                </div>
                                <div>
                                  <span className="text-blue-200">Current #:</span>
                                  <span className="ml-1 font-semibold">
                                    {processedData.palette.find(p => p.rgb && processedData.centroids[processedData.regions[selectedRegion].color] &&
                                      p.rgb[0] === processedData.centroids[processedData.regions[selectedRegion].color][0])?.id || 'N/A'}
                                  </span>
                                </div>
                                <div className="col-span-2">
                                  <span className="text-blue-200">Position:</span>
                                  <span className="ml-1 font-semibold">
                                    ({processedData.regions[selectedRegion].centerX}, {processedData.regions[selectedRegion].centerY})
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Change Number */}
                            <div className="bg-blue-500/20 rounded-lg p-3">
                              <label className="text-xs font-semibold block mb-2 flex items-center gap-1">
                                <span className="text-yellow-300">🔢</span> Reassign Number:
                              </label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min="1"
                                  max={processedData.palette.length}
                                  defaultValue={processedData.palette.find(p => p.rgb && processedData.centroids[processedData.regions[selectedRegion].color] &&
                                    p.rgb[0] === processedData.centroids[processedData.regions[selectedRegion].color][0])?.id || 1}
                                  onChange={(e) => changeRegionNumber(e.target.value)}
                                  className="w-20 px-2 py-1 bg-blue-900 text-white rounded border border-blue-400 text-sm font-semibold"
                                />
                                <span className="text-xs text-blue-100">
                                  1-{processedData.palette.length}
                                </span>
                              </div>
                            </div>

                            {/* Change Color */}
                            <div className="bg-blue-500/20 rounded-lg p-3">
                              <label className="text-xs font-semibold block mb-2 flex items-center gap-1">
                                <span className="text-yellow-300">🎨</span> Custom Color:
                              </label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="color"
                                  value={processedData.centroids[selectedRegion] ?
                                    '#' + processedData.centroids[selectedRegion].map(c =>
                                      Math.round(c).toString(16).padStart(2, '0')
                                    ).join('') : '#000000'}
                                  onChange={(e) => changeRegionColor(e.target.value)}
                                  className="w-16 h-10 rounded cursor-pointer border-2 border-blue-300"
                                />
                                <div className="flex-1">
                                  <div className="text-xs text-blue-100">
                                    {processedData.centroids[selectedRegion] ?
                                      '#' + processedData.centroids[selectedRegion].map(c =>
                                        Math.round(c).toString(16).padStart(2, '0')
                                      ).join('').toUpperCase() : '#000000'}
                                  </div>
                                  <div className="text-xs text-blue-200 mt-1">
                                    {processedData.palette.find(p => p.label === selectedRegion)?.name || 'Unknown'}
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Merge Tool */}
                            <div className="bg-blue-500/20 rounded-lg p-3">
                              <div className="text-xs font-semibold mb-2 flex items-center gap-1">
                                <span className="text-yellow-300">🔗</span> Merge Regions:
                              </div>
                              <div className="text-xs text-blue-100 mb-2">
                                Click another region to merge with
                              </div>
                              <button
                                onClick={() => setSelectedRegion(null)}
                                className="text-xs bg-blue-500 hover:bg-blue-400 px-3 py-1 rounded transition-colors"
                              >
                                Cancel Selection
                              </button>
                            </div>

                            {/* Undo/Redo Controls */}
                            <div className="bg-blue-500/20 rounded-lg p-3">
                              <div className="text-xs font-semibold mb-2 flex items-center gap-1">
                                <span className="text-yellow-300">⏪</span> History:
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={undo}
                                  disabled={historyIndex <=0}
                                  className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed px-3 py-2 rounded transition-colors text-xs font-semibold flex items-center justify-center gap-1"
                                  title="Undo (Ctrl+Z)"
                                >
                                  ↶ Undo
                                </button>
                                <button
                                  onClick={redo}
                                  disabled={historyIndex >= editHistory.length - 1}
                                  className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed px-3 py-2 rounded transition-colors text-xs font-semibold flex items-center justify-center gap-1"
                                  title="Redo (Ctrl+Y)"
                                >
                                  ↷ Redo
                                </button>
                              </div>
                              {editHistory.length > 0 && (
                                <div className="text-xs text-blue-200 mt-2 text-center">
                                  {historyIndex + 1} / {editHistory.length} states
                                </div>
                              )}
                            </div>

                            {/* Quick Actions */}
                            <div className="flex gap-2 text-xs">
                              <button
                                onClick={() => {
                                  setSelectedRegion(null);
                                  setEditMode(false);
                                }}
                                className="flex-1 bg-blue-500 hover:bg-blue-400 px-3 py-2 rounded transition-colors font-semibold"
                              >
                                Done Editing
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    
                    {roiMode && (
                      <div className="absolute top-4 left-4 bg-green-600 text-white px-4 py-2 rounded-lg shadow-lg">
                        <span className="text-sm font-bold">ROI Mode: Click and drag</span>
                      </div>
                    )}

                    {/* Split Mode Panel */}
                    {splitMode && (
                      <div className="absolute top-4 left-4 bg-gradient-to-br from-orange-600 to-orange-700 text-white px-5 py-4 rounded-xl shadow-2xl max-w-sm border border-orange-400/50">
                        <div className="flex items-center gap-2 mb-2">
                          <Scissors className="w-5 h-5" />
                          <div className="text-lg font-bold">Split Region Mode</div>
                        </div>
                        <div className="text-xs text-orange-100 mb-3">
                          {selectedRegion === null
                            ? 'Step 1: Click on a region to select it'
                            : `Step 2: Draw a line across Region #${selectedRegion} to split it`}
                        </div>
                        {selectedRegion !== null && (
                          <div className="text-xs bg-orange-500/30 p-2 rounded">
                            Click and drag to draw the split line
                          </div>
                        )}
                        <button
                          onClick={() => {
                            setSplitMode(false);
                            setSplitPath([]);
                            setSelectedRegion(null);
                          }}
                          className="mt-3 w-full bg-orange-500 hover:bg-orange-400 py-2 rounded text-sm font-bold"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {/* Multi-Select Mode Panel */}
                    {multiSelectMode && (
                      <div className="absolute top-4 left-4 bg-gradient-to-br from-purple-600 to-purple-700 text-white px-5 py-4 rounded-xl shadow-2xl max-w-sm border border-purple-400/50">
                        <div className="flex items-center gap-2 mb-2">
                          <Layers className="w-5 h-5" />
                          <div className="text-lg font-bold">Multi-Select Mode</div>
                        </div>
                        <div className="text-xs text-purple-100 mb-3">
                          Click on regions to select/deselect them
                        </div>
                        <div className="bg-purple-500/30 p-2 rounded mb-3">
                          <div className="text-sm font-semibold">{selectedRegions.length} regions selected</div>
                          {selectedRegions.length > 0 && (
                            <div className="text-xs text-purple-200 mt-1">
                              Regions: {selectedRegions.slice(0, 5).join(', ')}{selectedRegions.length > 5 ? '...' : ''}
                            </div>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <button
                            onClick={mergeSelectedRegions}
                            disabled={selectedRegions.length < 2}
                            className="flex-1 bg-green-500 hover:bg-green-400 disabled:bg-gray-500 disabled:opacity-50 py-2 rounded text-sm font-bold"
                          >
                            Merge Selected
                          </button>
                          <button
                            onClick={() => {
                              setMultiSelectMode(false);
                              setSelectedRegions([]);
                            }}
                            className="flex-1 bg-purple-500 hover:bg-purple-400 py-2 rounded text-sm font-bold"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Regional Processing Mode Panel - NEW Professional UI */}
                    {regionalMode && (
                      <RegionalConfigPanel
                        configs={regionalConfigs}
                        activeRegionId={activeRegionId}
                        expandedRegionId={expandedRegionId}
                        selectedRegionIds={selectedRegionIds}
                        selectionTool={selectionTool}
                        templates={regionTemplates}
                        previewData={previewData}
                        isGeneratingPreview={isGeneratingPreview}
                        batchEditMode={batchEditMode}
                        onSetConfigs={setRegionalConfigs}
                        onSetActiveRegionId={setActiveRegionId}
                        onSetExpandedRegionId={setExpandedRegionId}
                        onSetSelectionTool={setSelectionTool}
                        onUpdateConfig={updateRegionalConfig}
                        onDeleteConfig={deleteRegionalConfig}
                        onDuplicateConfig={duplicateRegionalConfig}
                        onApplyPreset={applyPresetToRegion}
                        onToggleEnabled={toggleRegionEnabled}
                        onToggleLocked={toggleRegionLocked}
                        onReorderConfigs={reorderRegionalConfigs}
                        onClearAll={clearAllRegionalConfigs}
                        onToggleBatchSelect={toggleRegionSelection}
                        onSelectAll={selectAllRegions}
                        onDeselectAll={deselectAllRegions}
                        onBatchUpdateSettings={batchUpdateSettings}
                        onSaveTemplate={saveRegionTemplate}
                        onLoadTemplate={loadRegionTemplate}
                        onDeleteTemplate={deleteRegionTemplate}
                        onExportConfig={exportRegionalConfigJSON}
                        onImportConfig={importRegionalConfigJSON}
                        onGeneratePreview={generateRegionalPreview}
                        onClose={() => {
                          setRegionalMode(false);
                          setCurrentSelection(null);
                        }}
                      />
                    )}
                  </>
                ) : (
                  <div className="text-center text-gray-400 py-20">
                    <Sparkles className="w-24 h-24 mx-auto mb-4 opacity-20" />
                    <p className="text-2xl font-bold">Production-Grade Processing</p>
                    <p className="text-lg mt-2">Upload an image to begin</p>
                  </div>
                )}
              </div>
            </div>
            
            {/* Color Palette */}
            {processedData && (
              <div className="bg-gradient-to-br from-gray-800 to-gray-900 rounded-2xl p-6 border border-purple-500/30 mt-6">
                <h2 className="text-2xl font-bold text-white flex items-center gap-2 mb-4">
                  <Palette className="w-6 h-6 text-purple-400" />
                  Color Palette ({processedData.palette.length} colors)
                </h2>

                <div className="mb-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <div className="text-gray-400">Total Regions</div>
                    <div className="text-2xl font-bold text-white">{processedData.numRegions}</div>
                  </div>
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <div className="text-gray-400">Canvas Size</div>
                    <div className="text-xl font-bold text-white">{processedData.width}×{processedData.height}</div>
                  </div>
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <div className="text-gray-400">Total Pixels</div>
                    <div className="text-xl font-bold text-white">{(processedData.width * processedData.height).toLocaleString()}</div>
                  </div>
                  <div className="bg-gray-700/50 rounded-lg p-3">
                    <div className="text-gray-400">Avg Region Size</div>
                    <div className="text-xl font-bold text-white">{Math.round((processedData.width * processedData.height) / processedData.numRegions)}</div>
                  </div>
                  {processedData.portraitData?.isPortrait && (
                    <div className="bg-gradient-to-br from-purple-600/30 to-pink-600/30 rounded-lg p-3 border border-purple-400/50 col-span-2 md:col-span-4">
                      <div className="text-purple-200 flex items-center gap-2">
                        <span className="text-2xl">🎨</span>
                        Portrait Quality
                      </div>
                      <div className="flex items-baseline gap-2">
                        <div className="text-3xl font-bold text-white">{processedData.portraitData.quality}/100</div>
                        <div className="text-sm text-purple-300">
                          {processedData.portraitData.quality >= 80 ? 'Excellent' :
                           processedData.portraitData.quality >= 60 ? 'Good' :
                           processedData.portraitData.quality >= 40 ? 'Fair' : 'Needs Adjustment'}
                        </div>
                      </div>
                      <div className="text-xs text-gray-400 mt-1">
                        {processedData.portraitData.faceCount} face(s) detected with semantic landmarks
                      </div>
                    </div>
                  )}

                  {/* Regional Processing Info */}
                  {processedData.regionalProcessing && (
                    <div className="bg-gradient-to-br from-cyan-600/30 to-teal-600/30 rounded-lg p-3 border border-cyan-400/50 col-span-2 md:col-span-4">
                      <div className="text-cyan-200 flex items-center gap-2 mb-2">
                        <Target className="w-5 h-5" />
                        <span className="font-bold">Regional Processing Applied</span>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        <div>
                          <div className="text-cyan-300 text-xs">Regions Configured</div>
                          <div className="text-white font-bold">{processedData.regionalProcessing.configCount}</div>
                        </div>
                        <div>
                          <div className="text-cyan-300 text-xs">Coverage</div>
                          <div className="text-white font-bold">{processedData.regionalProcessing.coveragePercent}%</div>
                        </div>
                        <div>
                          <div className="text-cyan-300 text-xs">Pixels Covered</div>
                          <div className="text-white font-bold">{processedData.regionalProcessing.totalCoveredPixels.toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-cyan-300 text-xs">Processing Mode</div>
                          <div className="text-white font-bold">Per-Region</div>
                        </div>
                      </div>
                      {processedData.regionalProcessing.regions && processedData.regionalProcessing.regions.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-cyan-500/30">
                          <div className="text-xs text-cyan-300 mb-1">Region Details:</div>
                          <div className="flex flex-wrap gap-2">
                            {processedData.regionalProcessing.regions.map((region, idx) => (
                              <div key={region.id} className="bg-cyan-900/40 rounded px-2 py-1 text-xs">
                                <span className="text-cyan-200 font-bold">#{idx + 1}</span>
                                <span className="text-gray-300 ml-1">{region.name}</span>
                                <span className="text-cyan-400 ml-1">({region.settings?.numColors || '?'}c)</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Lazy loaded color palette */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                  {(showAllColors ? processedData.palette : processedData.palette.slice(0, INITIAL_COLORS_SHOWN)).map(color => {
                    const regionCount = processedData.regions.filter(r =>
                      r && r.color !== undefined && processedData.centroids[r.color] &&
                      processedData.centroids[r.color][0] === color.rgb[0] &&
                      processedData.centroids[r.color][1] === color.rgb[1] &&
                      processedData.centroids[r.color][2] === color.rgb[2]
                    ).length;

                    return (
                      <div
                        key={color.id}
                        className="bg-gray-700 rounded-lg p-3 hover:bg-gray-600 transition cursor-pointer hover:scale-105 transform"
                      >
                        <div className="flex items-center gap-2 mb-2">
                          <div
                            className="w-12 h-12 rounded-lg border-2 border-white shadow-lg flex-shrink-0"
                            style={{ backgroundColor: color.hex }}
                          />
                          <div>
                            <span className="text-2xl font-black text-white">#{color.id}</span>
                            {regionCount > 0 && (
                              <div className="text-[10px] text-purple-300 font-semibold">{regionCount} regions</div>
                            )}
                          </div>
                        </div>
                        <p className="text-xs font-semibold text-gray-200 mb-1">{color.name}</p>
                        <p className="text-[10px] text-gray-400 font-mono">{color.hex.toUpperCase()}</p>
                        <p className="text-[10px] text-gray-500 font-mono">RGB({color.rgb[0]}, {color.rgb[1]}, {color.rgb[2]})</p>
                      </div>
                    );
                  })}
                </div>

                {/* Show More / Show Less Button */}
                {processedData.palette.length > INITIAL_COLORS_SHOWN && (
                  <div className="mt-4 text-center">
                    <button
                      onClick={() => setShowAllColors(!showAllColors)}
                      className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white px-6 py-3 rounded-xl font-bold transition-all shadow-lg hover:shadow-xl"
                    >
                      {showAllColors ? (
                        <>
                          Show Less
                          <span className="ml-2 text-purple-200">({INITIAL_COLORS_SHOWN} of {processedData.palette.length})</span>
                        </>
                      ) : (
                        <>
                          Show More Colors
                          <span className="ml-2 text-purple-200">(+{processedData.palette.length - INITIAL_COLORS_SHOWN} more)</span>
                        </>
                      )}
                    </button>
                    {!showAllColors && (
                      <p className="text-xs text-gray-400 mt-2">
                        Showing {INITIAL_COLORS_SHOWN} of {processedData.palette.length} colors
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PaintByNumbersUltra;
