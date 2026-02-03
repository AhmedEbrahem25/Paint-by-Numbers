/**
 * RegionalConfigPanel - Professional Regional Configuration UI
 *
 * A Photoshop-like panel for configuring regional processing settings.
 * Supports drag-and-drop priority ordering, presets, batch editing,
 * and live preview generation.
 */

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  Layers, Trash2, Copy, Eye, EyeOff, Lock, Unlock,
  ChevronDown, ChevronUp, GripVertical, Square, Circle, Pen,
  Save, Upload, Download, Play, RefreshCw, Settings,
  CheckSquare, XSquare, Palette, Target, Sliders, Maximize2,
  Minimize2, MoreVertical, Check, PlusCircle, MinusCircle, RefreshCcw
} from 'lucide-react';

// Regional processing presets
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

// Slider component with label and value display
const SettingSlider = ({ label, value, min, max, step = 1, onChange, unit = '', disabled = false }) => (
  <div className="mb-3">
    <div className="flex justify-between text-xs text-gray-400 mb-1">
      <span>{label}</span>
      <span className="text-white font-medium">{value}{unit}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={e => onChange(parseFloat(e.target.value))}
      disabled={disabled}
      className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer
                 disabled:opacity-50 disabled:cursor-not-allowed
                 [&::-webkit-slider-thumb]:appearance-none
                 [&::-webkit-slider-thumb]:w-4
                 [&::-webkit-slider-thumb]:h-4
                 [&::-webkit-slider-thumb]:rounded-full
                 [&::-webkit-slider-thumb]:bg-blue-500
                 [&::-webkit-slider-thumb]:cursor-pointer
                 [&::-webkit-slider-thumb]:hover:bg-blue-400"
    />
  </div>
);

// Tool icon component
const ToolIcon = ({ type }) => {
  switch (type) {
    case 'rectangle':
      return <Square size={14} />;
    case 'circle':
      return <Circle size={14} />;
    case 'lasso':
      return <Pen size={14} />;
    default:
      return <Square size={14} />;
  }
};

// Region Card Component
const RegionCard = ({
  config,
  index,
  isActive,
  isExpanded,
  isSelected,
  thumbnail,  // NEW: Region thumbnail image
  onSelect,
  onActivate,
  onExpand,
  onUpdate,
  onDelete,
  onDuplicate,
  onApplyPreset,
  onToggleEnabled,
  onToggleLocked,
  onDragStart,
  onDragOver,
  onDragEnd,
  onToggleBatchSelect,
  onExpandRegion,
  onShrinkRegion,
  onInvertRegion
}) => {
  const cardRef = useRef(null);

  const handleSettingChange = (key, value) => {
    if (config.locked) return;
    onUpdate(config.id, {
      settings: { ...config.settings, [key]: value },
      preset: 'custom'
    });
  };

  const handleNameChange = (e) => {
    if (config.locked) return;
    onUpdate(config.id, { name: e.target.value });
  };

  return (
    <div
      ref={cardRef}
      draggable={!config.locked}
      onDragStart={(e) => onDragStart(e, index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDragEnd={onDragEnd}
      className={`
        mb-2 rounded-lg overflow-hidden transition-all duration-200
        ${isActive ? 'ring-2 ring-blue-500' : ''}
        ${config.enabled ? 'opacity-100' : 'opacity-50'}
        ${config.locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'}
      `}
      style={{
        borderLeft: `4px solid ${config.color.stroke}`,
        backgroundColor: 'rgba(30, 41, 59, 0.8)'
      }}
    >
      {/* Card Header */}
      <div
        className="flex items-center gap-2 p-2 hover:bg-slate-700/50"
        onClick={() => onActivate(config.id)}
      >
        {/* Drag Handle */}
        <div className="text-gray-500 hover:text-gray-300">
          <GripVertical size={16} />
        </div>

        {/* Batch Select Checkbox */}
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleBatchSelect(config.id)}
          onClick={e => e.stopPropagation()}
          className="w-4 h-4 rounded border-gray-600 bg-gray-700 text-blue-500
                     focus:ring-blue-500 focus:ring-offset-0"
        />

        {/* Priority Badge */}
        <span className="text-xs font-bold text-gray-400 w-6">
          #{index + 1}
        </span>

        {/* Tool Type Icon */}
        <div
          className="p-1 rounded"
          style={{ backgroundColor: config.color.fill }}
        >
          <ToolIcon type={config.type} />
        </div>

        {/* Region Name (editable) */}
        <input
          type="text"
          value={config.name}
          onChange={handleNameChange}
          onClick={e => e.stopPropagation()}
          disabled={config.locked}
          className="flex-1 bg-transparent text-white text-sm font-medium
                     border-none focus:outline-none focus:ring-1 focus:ring-blue-500
                     rounded px-1 disabled:cursor-not-allowed"
        />

        {/* Preset Badge */}
        {config.preset && config.preset !== 'custom' && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-600/50 text-blue-200">
            {REGIONAL_PRESETS[config.preset]?.icon} {REGIONAL_PRESETS[config.preset]?.name}
          </span>
        )}

        {/* Action Buttons */}
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); onToggleEnabled(config.id); }}
            className="p-1 hover:bg-gray-600 rounded"
            title={config.enabled ? 'Disable region' : 'Enable region'}
          >
            {config.enabled ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onToggleLocked(config.id); }}
            className="p-1 hover:bg-gray-600 rounded"
            title={config.locked ? 'Unlock region' : 'Lock region'}
          >
            {config.locked ? <Lock size={14} className="text-yellow-500" /> : <Unlock size={14} />}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onExpand(isExpanded ? null : config.id); }}
            className="p-1 hover:bg-gray-600 rounded"
            title={isExpanded ? 'Collapse' : 'Expand'}
          >
            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Expanded Settings Panel */}
      {isExpanded && (
        <div className="p-3 bg-slate-800/50 border-t border-slate-700">
          {/* Thumbnail Preview */}
          {thumbnail && (
            <div className="mb-4 flex justify-center">
              <div className="relative group">
                <img
                  src={thumbnail}
                  alt={`${config.name} preview`}
                  className="rounded-lg border border-slate-600 max-w-full max-h-20 object-contain"
                  style={{ imageRendering: 'auto' }}
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors rounded-lg" />
              </div>
            </div>
          )}

          {/* Statistics */}
          {config.stats && (
            <div className="grid grid-cols-3 gap-2 mb-4 p-2 bg-slate-900/50 rounded">
              <div className="text-center">
                <div className="text-xs text-gray-500">Pixels</div>
                <div className="text-sm font-medium text-white">
                  {config.stats.pixelCount.toLocaleString()}
                </div>
              </div>
              <div className="text-center">
                <div className="text-xs text-gray-500">Coverage</div>
                <div className="text-sm font-medium text-white">
                  {config.stats.coveragePercent}%
                </div>
              </div>
              <div className="text-center">
                <div className="text-xs text-gray-500">Est. Colors</div>
                <div className="text-sm font-medium text-white">
                  {config.stats.estimatedColors}
                </div>
              </div>
            </div>
          )}

          {/* Preset Quick Apply */}
          <div className="mb-4">
            <label className="text-xs text-gray-400 block mb-2">Quick Preset</label>
            <div className="grid grid-cols-4 gap-1">
              {Object.entries(REGIONAL_PRESETS).filter(([key]) => key !== 'custom').map(([key, preset]) => (
                <button
                  key={key}
                  onClick={() => onApplyPreset(config.id, key)}
                  disabled={config.locked}
                  className={`
                    p-2 text-xs rounded text-center transition-colors
                    ${config.preset === key
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-700 hover:bg-slate-600 text-gray-300'}
                    disabled:opacity-50 disabled:cursor-not-allowed
                  `}
                  title={preset.description}
                >
                  <div className="text-lg mb-1">{preset.icon}</div>
                  <div className="truncate">{preset.name.split('/')[0].trim()}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Settings Sliders */}
          <div className="space-y-1">
            <SettingSlider
              label="Number of Colors"
              value={config.settings.numColors}
              min={2}
              max={80}
              onChange={(v) => handleSettingChange('numColors', v)}
              disabled={config.locked}
            />
            <SettingSlider
              label="Min Region Size"
              value={config.settings.minRegionSize}
              min={10}
              max={1000}
              step={10}
              onChange={(v) => handleSettingChange('minRegionSize', v)}
              unit="px"
              disabled={config.locked}
            />
            <SettingSlider
              label="Smoothing"
              value={config.settings.smoothing}
              min={0}
              max={10}
              onChange={(v) => handleSettingChange('smoothing', v)}
              disabled={config.locked}
            />
            <SettingSlider
              label="Delta-E Threshold"
              value={config.settings.deltaEThreshold}
              min={1}
              max={20}
              onChange={(v) => handleSettingChange('deltaEThreshold', v)}
              disabled={config.locked}
            />
            <SettingSlider
              label="Contrast"
              value={config.settings.contrastEnhancement}
              min={0.5}
              max={2.0}
              step={0.1}
              onChange={(v) => handleSettingChange('contrastEnhancement', v)}
              unit="x"
              disabled={config.locked}
            />
            <SettingSlider
              label="Color Reduction"
              value={config.settings.colorReduction}
              min={0.5}
              max={2.0}
              step={0.1}
              onChange={(v) => handleSettingChange('colorReduction', v)}
              unit="x"
              disabled={config.locked}
            />
          </div>

          {/* Region Manipulation Tools */}
          <div className="mt-4 pt-3 border-t border-slate-700">
            <label className="text-xs text-gray-400 block mb-2">Region Manipulation</label>
            <div className="flex gap-1">
              <button
                onClick={() => onExpandRegion(config.id, 10)}
                disabled={config.locked}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5
                           bg-emerald-700/50 hover:bg-emerald-600/50 rounded text-xs
                           disabled:opacity-50 disabled:cursor-not-allowed"
                title="Expand region by 10 pixels"
              >
                <PlusCircle size={12} /> +10px
              </button>
              <button
                onClick={() => onShrinkRegion(config.id, 10)}
                disabled={config.locked}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5
                           bg-orange-700/50 hover:bg-orange-600/50 rounded text-xs
                           disabled:opacity-50 disabled:cursor-not-allowed"
                title="Shrink region by 10 pixels"
              >
                <MinusCircle size={12} /> -10px
              </button>
              <button
                onClick={() => onInvertRegion(config.id)}
                disabled={config.locked}
                className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5
                           bg-violet-700/50 hover:bg-violet-600/50 rounded text-xs
                           disabled:opacity-50 disabled:cursor-not-allowed"
                title="Invert selection (select everything outside)"
              >
                <RefreshCcw size={12} /> Invert
              </button>
            </div>
          </div>

          {/* Card Actions */}
          <div className="flex gap-2 mt-3 pt-3 border-t border-slate-700">
            <button
              onClick={() => onDuplicate(config.id)}
              className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5
                         bg-slate-700 hover:bg-slate-600 rounded text-xs"
              title="Duplicate region"
            >
              <Copy size={12} /> Duplicate
            </button>
            <button
              onClick={() => onDelete(config.id)}
              disabled={config.locked}
              className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5
                         bg-red-900/50 hover:bg-red-800/50 rounded text-xs text-red-300
                         disabled:opacity-50 disabled:cursor-not-allowed"
              title="Delete region"
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// Generate thumbnail for a region config
const generateRegionThumbnail = (config, originalImage) => {
  if (!originalImage || !config.points || config.points.length < 2) return null;

  try {
    // Calculate bounds
    let minX, minY, maxX, maxY;

    if (config.type === 'rectangle') {
      minX = Math.min(config.points[0].x, config.points[1].x);
      minY = Math.min(config.points[0].y, config.points[1].y);
      maxX = Math.max(config.points[0].x, config.points[1].x);
      maxY = Math.max(config.points[0].y, config.points[1].y);
    } else if (config.type === 'circle') {
      const centerX = config.points[0].x;
      const centerY = config.points[0].y;
      const radius = Math.sqrt(
        Math.pow(config.points[1].x - centerX, 2) +
        Math.pow(config.points[1].y - centerY, 2)
      );
      minX = centerX - radius;
      minY = centerY - radius;
      maxX = centerX + radius;
      maxY = centerY + radius;
    } else if (config.type === 'lasso' && config.points.length > 2) {
      const xs = config.points.map(p => p.x);
      const ys = config.points.map(p => p.y);
      minX = Math.min(...xs);
      minY = Math.min(...ys);
      maxX = Math.max(...xs);
      maxY = Math.max(...ys);
    } else {
      return null;
    }

    // Clamp to image bounds
    minX = Math.max(0, Math.floor(minX));
    minY = Math.max(0, Math.floor(minY));
    maxX = Math.min(originalImage.width, Math.ceil(maxX));
    maxY = Math.min(originalImage.height, Math.ceil(maxY));

    const cropWidth = maxX - minX;
    const cropHeight = maxY - minY;

    if (cropWidth <= 0 || cropHeight <= 0) return null;

    // Create thumbnail canvas
    const thumbSize = 80;
    const scale = Math.min(thumbSize / cropWidth, thumbSize / cropHeight, 1);
    const thumbWidth = Math.floor(cropWidth * scale);
    const thumbHeight = Math.floor(cropHeight * scale);

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbWidth;
    thumbCanvas.height = thumbHeight;
    const ctx = thumbCanvas.getContext('2d');

    // Draw cropped region
    ctx.drawImage(
      originalImage,
      minX, minY, cropWidth, cropHeight,
      0, 0, thumbWidth, thumbHeight
    );

    return thumbCanvas.toDataURL('image/jpeg', 0.7);
  } catch (error) {
    console.warn('Failed to generate thumbnail:', error);
    return null;
  }
};

// Main Panel Component
const RegionalConfigPanel = ({
  configs,
  activeRegionId,
  expandedRegionId,
  selectedRegionIds,
  selectionTool,
  templates,
  previewData,
  isGeneratingPreview,
  batchEditMode,
  originalImage,  // NEW: Original image for thumbnails
  onSetConfigs,
  onSetActiveRegionId,
  onSetExpandedRegionId,
  onSetSelectionTool,
  onUpdateConfig,
  onDeleteConfig,
  onDuplicateConfig,
  onApplyPreset,
  onToggleEnabled,
  onToggleLocked,
  onReorderConfigs,
  onClearAll,
  onToggleBatchSelect,
  onSelectAll,
  onDeselectAll,
  onBatchUpdateSettings,
  onSaveTemplate,
  onLoadTemplate,
  onDeleteTemplate,
  onExportConfig,
  onImportConfig,
  onGeneratePreview,
  onClose,
  onExpandRegion,
  onShrinkRegion,
  onInvertRegion
}) => {
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [showBatchPanel, setShowBatchPanel] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const fileInputRef = useRef(null);

  // Drag and drop handlers
  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index);
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    onReorderConfigs(draggedIndex, index);
    setDraggedIndex(index);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  // Batch settings state
  const [batchSettings, setBatchSettings] = useState({
    numColors: 20,
    minRegionSize: 80,
    smoothing: 2,
    deltaEThreshold: 8,
    contrastEnhancement: 1.3,
    colorReduction: 1.0
  });

  const handleBatchApply = () => {
    onBatchUpdateSettings(batchSettings);
    setShowBatchPanel(false);
  };

  return (
    <div className="
      fixed z-50 bg-gradient-to-br from-slate-800 to-slate-900
      shadow-2xl border border-slate-700 overflow-hidden flex flex-col

      /* Mobile: Bottom drawer */
      max-md:bottom-0 max-md:left-0 max-md:right-0 max-md:w-full
      max-md:rounded-t-xl max-md:rounded-b-none max-md:max-h-[70vh]

      /* Tablet */
      md:absolute md:top-4 md:right-4 md:w-72 md:rounded-xl md:max-h-[calc(100vh-8rem)]

      /* Desktop */
      lg:w-80
    ">
      {/* Panel Header */}
      <div className="p-3 md:p-3 bg-gradient-to-r from-violet-600 to-purple-600
                      flex items-center justify-between
                      max-md:rounded-t-xl">
        <div className="flex items-center gap-2">
          <Layers size={20} className="max-md:w-5 max-md:h-5" />
          <span className="font-semibold text-sm md:text-base">Regional Config</span>
          <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
            {configs.length}
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-2 md:p-1 hover:bg-white/20 rounded touch-manipulation"
        >
          <XSquare size={20} className="md:w-[18px] md:h-[18px]" />
        </button>
      </div>

      {/* Tool Selection Bar */}
      <div className="px-3 py-2 md:py-2 bg-slate-800 border-b border-slate-700
                      flex items-center gap-2 flex-wrap">
        <span className="text-xs text-gray-400 max-md:hidden">Draw:</span>
        <div className="flex gap-1 md:gap-1">
          {[
            { key: 'rectangle', icon: Square, label: 'Rectangle' },
            { key: 'circle', icon: Circle, label: 'Circle' },
            { key: 'lasso', icon: Pen, label: 'Lasso' }
          ].map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => onSetSelectionTool(key)}
              className={`
                p-2 md:p-1.5 rounded transition-colors touch-manipulation
                ${selectionTool === key
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-700 hover:bg-slate-600 text-gray-300'}
              `}
              title={label}
            >
              <Icon size={18} className="md:w-4 md:h-4" />
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {/* Batch Mode Toggle */}
        <button
          onClick={() => setShowBatchPanel(!showBatchPanel)}
          className={`
            px-3 py-2 md:px-2 md:py-1 text-xs rounded flex items-center gap-1 touch-manipulation
            ${showBatchPanel ? 'bg-blue-600' : 'bg-slate-700 hover:bg-slate-600'}
          `}
          title="Batch edit selected regions"
        >
          <CheckSquare size={14} className="md:w-3 md:h-3" />
          <span>Batch</span>
        </button>
      </div>

      {/* Batch Edit Panel */}
      {showBatchPanel && selectedRegionIds.length > 0 && (
        <div className="p-3 bg-blue-900/30 border-b border-blue-700/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-blue-300 font-medium">
              {selectedRegionIds.length} region{selectedRegionIds.length !== 1 ? 's' : ''} selected
            </span>
            <div className="flex gap-1">
              <button
                onClick={onSelectAll}
                className="text-xs px-2 py-0.5 bg-slate-700 hover:bg-slate-600 rounded"
              >
                All
              </button>
              <button
                onClick={onDeselectAll}
                className="text-xs px-2 py-0.5 bg-slate-700 hover:bg-slate-600 rounded"
              >
                None
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            <SettingSlider
              label="Number of Colors"
              value={batchSettings.numColors}
              min={2}
              max={80}
              onChange={(v) => setBatchSettings(prev => ({ ...prev, numColors: v }))}
            />
            <SettingSlider
              label="Min Region Size"
              value={batchSettings.minRegionSize}
              min={10}
              max={500}
              step={10}
              onChange={(v) => setBatchSettings(prev => ({ ...prev, minRegionSize: v }))}
              unit="px"
            />
            <SettingSlider
              label="Smoothing"
              value={batchSettings.smoothing}
              min={0}
              max={10}
              onChange={(v) => setBatchSettings(prev => ({ ...prev, smoothing: v }))}
            />
            <SettingSlider
              label="Delta-E Threshold"
              value={batchSettings.deltaEThreshold}
              min={1}
              max={20}
              onChange={(v) => setBatchSettings(prev => ({ ...prev, deltaEThreshold: v }))}
            />
            <SettingSlider
              label="Contrast"
              value={batchSettings.contrastEnhancement}
              min={0.5}
              max={2.0}
              step={0.1}
              onChange={(v) => setBatchSettings(prev => ({ ...prev, contrastEnhancement: v }))}
              unit="x"
            />
          </div>

          {/* Batch Action Buttons */}
          <div className="mt-3 pt-2 border-t border-blue-700/30 space-y-2">
            <button
              onClick={handleBatchApply}
              className="w-full py-1.5 bg-blue-600 hover:bg-blue-500
                         rounded text-sm font-medium flex items-center justify-center gap-1"
            >
              <Check size={14} /> Apply to {selectedRegionIds.length} Region{selectedRegionIds.length !== 1 ? 's' : ''}
            </button>

            {/* Quick Preset Buttons */}
            <div className="grid grid-cols-4 gap-1">
              {Object.entries(REGIONAL_PRESETS).filter(([key]) => key !== 'custom').map(([key, preset]) => (
                <button
                  key={key}
                  onClick={() => {
                    setBatchSettings(prev => ({ ...prev, ...preset.settings }));
                  }}
                  className="p-1.5 text-xs bg-slate-700 hover:bg-slate-600 rounded text-center"
                  title={`Apply ${preset.name} preset values`}
                >
                  {preset.icon}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Region List */}
      <div className="flex-1 overflow-y-auto p-2">
        {configs.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <Target size={32} className="mx-auto mb-2 opacity-50" />
            <p className="text-sm">No regions defined</p>
            <p className="text-xs mt-1">Draw on the canvas to create regions</p>
          </div>
        ) : (
          configs.map((config, index) => (
            <RegionCard
              key={config.id}
              config={config}
              index={index}
              isActive={activeRegionId === config.id}
              isExpanded={expandedRegionId === config.id}
              isSelected={selectedRegionIds.includes(config.id)}
              thumbnail={expandedRegionId === config.id ? generateRegionThumbnail(config, originalImage) : null}
              onSelect={onSetActiveRegionId}
              onActivate={onSetActiveRegionId}
              onExpand={onSetExpandedRegionId}
              onUpdate={onUpdateConfig}
              onDelete={onDeleteConfig}
              onDuplicate={onDuplicateConfig}
              onApplyPreset={onApplyPreset}
              onToggleEnabled={onToggleEnabled}
              onToggleLocked={onToggleLocked}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
              onToggleBatchSelect={onToggleBatchSelect}
              onExpandRegion={onExpandRegion}
              onShrinkRegion={onShrinkRegion}
              onInvertRegion={onInvertRegion}
            />
          ))
        )}
      </div>

      {/* Action Bar */}
      <div className="p-3 md:p-2 bg-slate-800 border-t border-slate-700">
        <div className="flex gap-2 md:gap-1 mb-2">
          <button
            onClick={() => onGeneratePreview()}
            disabled={configs.length === 0 || isGeneratingPreview}
            className="flex-1 py-3 md:py-1.5 bg-green-600 hover:bg-green-500
                       disabled:bg-gray-600 disabled:cursor-not-allowed
                       rounded text-sm font-medium flex items-center justify-center gap-1
                       touch-manipulation active:scale-95 transition-transform"
          >
            {isGeneratingPreview ? (
              <><RefreshCw size={16} className="animate-spin md:w-[14px] md:h-[14px]" /> Generating...</>
            ) : (
              <><Play size={16} className="md:w-[14px] md:h-[14px]" /> Preview</>
            )}
          </button>
          <button
            onClick={onClearAll}
            disabled={configs.length === 0}
            className="px-4 py-3 md:px-3 md:py-1.5 bg-red-900/50 hover:bg-red-800/50
                       disabled:opacity-50 disabled:cursor-not-allowed
                       rounded text-sm text-red-300 touch-manipulation"
            title="Clear all regions"
          >
            <Trash2 size={16} className="md:w-[14px] md:h-[14px]" />
          </button>
        </div>

        {/* Secondary Actions */}
        <div className="flex gap-2 md:gap-1">
          <button
            onClick={() => setShowTemplatesModal(true)}
            className="flex-1 py-2.5 md:py-1.5 bg-slate-700 hover:bg-slate-600
                       rounded text-xs flex items-center justify-center gap-1 touch-manipulation"
          >
            <Save size={14} className="md:w-3 md:h-3" /> <span className="max-md:hidden">Templates</span><span className="md:hidden">Save</span>
          </button>
          <button
            onClick={onExportConfig}
            disabled={configs.length === 0}
            className="flex-1 py-2.5 md:py-1.5 bg-slate-700 hover:bg-slate-600
                       disabled:opacity-50 disabled:cursor-not-allowed
                       rounded text-xs flex items-center justify-center gap-1 touch-manipulation"
          >
            <Download size={14} className="md:w-3 md:h-3" /> Export
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 py-2.5 md:py-1.5 bg-slate-700 hover:bg-slate-600
                       rounded text-xs flex items-center justify-center gap-1 touch-manipulation"
          >
            <Upload size={14} className="md:w-3 md:h-3" /> Import
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={onImportConfig}
            className="hidden"
          />
        </div>
      </div>

      {/* Templates Modal */}
      {showTemplatesModal && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg p-4 w-72 max-h-80 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold">Region Templates</h3>
              <button
                onClick={() => setShowTemplatesModal(false)}
                className="p-1 hover:bg-slate-700 rounded"
              >
                <XSquare size={16} />
              </button>
            </div>

            {/* Save Current */}
            {configs.length > 0 && (
              <button
                onClick={() => {
                  onSaveTemplate();
                  setShowTemplatesModal(false);
                }}
                className="w-full mb-3 py-2 bg-violet-600 hover:bg-violet-500
                           rounded text-sm flex items-center justify-center gap-1"
              >
                <Save size={14} /> Save Current as Template
              </button>
            )}

            {/* Template List */}
            {templates.length === 0 ? (
              <p className="text-center text-gray-500 text-sm py-4">
                No saved templates
              </p>
            ) : (
              <div className="space-y-2">
                {templates.map((template) => (
                  <div
                    key={template.id}
                    className="p-2 bg-slate-700 rounded flex items-center justify-between"
                  >
                    <div>
                      <div className="font-medium text-sm">{template.name}</div>
                      <div className="text-xs text-gray-400">
                        {template.regions.length} regions
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => {
                          onLoadTemplate(template);
                          setShowTemplatesModal(false);
                        }}
                        className="p-1.5 bg-blue-600 hover:bg-blue-500 rounded"
                        title="Load template"
                      >
                        <Upload size={12} />
                      </button>
                      <button
                        onClick={() => onDeleteTemplate(template.id)}
                        className="p-1.5 bg-red-900/50 hover:bg-red-800/50 rounded"
                        title="Delete template"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default RegionalConfigPanel;
