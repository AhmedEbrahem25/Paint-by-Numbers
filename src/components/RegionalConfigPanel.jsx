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
  Minimize2, MoreVertical, Check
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
  onToggleBatchSelect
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

          {/* Card Actions */}
          <div className="flex gap-2 mt-4 pt-3 border-t border-slate-700">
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
  onClose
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
    <div className="absolute top-4 right-4 w-80 max-h-[calc(100vh-8rem)]
                    bg-gradient-to-br from-slate-800 to-slate-900
                    rounded-xl shadow-2xl border border-slate-700
                    overflow-hidden flex flex-col z-50">
      {/* Panel Header */}
      <div className="p-3 bg-gradient-to-r from-violet-600 to-purple-600
                      flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers size={20} />
          <span className="font-semibold">Regional Config</span>
          <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
            {configs.length} regions
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 hover:bg-white/20 rounded"
        >
          <XSquare size={18} />
        </button>
      </div>

      {/* Tool Selection Bar */}
      <div className="px-3 py-2 bg-slate-800 border-b border-slate-700
                      flex items-center gap-2">
        <span className="text-xs text-gray-400">Draw:</span>
        <div className="flex gap-1">
          {[
            { key: 'rectangle', icon: Square, label: 'Rectangle' },
            { key: 'circle', icon: Circle, label: 'Circle' },
            { key: 'lasso', icon: Pen, label: 'Lasso' }
          ].map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => onSetSelectionTool(key)}
              className={`
                p-1.5 rounded transition-colors
                ${selectionTool === key
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-700 hover:bg-slate-600 text-gray-300'}
              `}
              title={label}
            >
              <Icon size={16} />
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {/* Batch Mode Toggle */}
        <button
          onClick={() => setShowBatchPanel(!showBatchPanel)}
          className={`
            px-2 py-1 text-xs rounded flex items-center gap-1
            ${showBatchPanel ? 'bg-blue-600' : 'bg-slate-700 hover:bg-slate-600'}
          `}
          title="Batch edit selected regions"
        >
          <CheckSquare size={12} />
          Batch
        </button>
      </div>

      {/* Batch Edit Panel */}
      {showBatchPanel && selectedRegionIds.length > 0 && (
        <div className="p-3 bg-blue-900/30 border-b border-blue-700/50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-blue-300">
              {selectedRegionIds.length} regions selected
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
          <div className="space-y-2">
            <SettingSlider
              label="Number of Colors"
              value={batchSettings.numColors}
              min={2}
              max={80}
              onChange={(v) => setBatchSettings(prev => ({ ...prev, numColors: v }))}
            />
            <SettingSlider
              label="Smoothing"
              value={batchSettings.smoothing}
              min={0}
              max={10}
              onChange={(v) => setBatchSettings(prev => ({ ...prev, smoothing: v }))}
            />
          </div>
          <button
            onClick={handleBatchApply}
            className="w-full mt-2 py-1.5 bg-blue-600 hover:bg-blue-500
                       rounded text-sm font-medium flex items-center justify-center gap-1"
          >
            <Check size={14} /> Apply to Selected
          </button>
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
            />
          ))
        )}
      </div>

      {/* Action Bar */}
      <div className="p-2 bg-slate-800 border-t border-slate-700">
        <div className="flex gap-1 mb-2">
          <button
            onClick={() => onGeneratePreview()}
            disabled={configs.length === 0 || isGeneratingPreview}
            className="flex-1 py-1.5 bg-green-600 hover:bg-green-500
                       disabled:bg-gray-600 disabled:cursor-not-allowed
                       rounded text-sm font-medium flex items-center justify-center gap-1"
          >
            {isGeneratingPreview ? (
              <><RefreshCw size={14} className="animate-spin" /> Generating...</>
            ) : (
              <><Play size={14} /> Preview</>
            )}
          </button>
          <button
            onClick={onClearAll}
            disabled={configs.length === 0}
            className="px-3 py-1.5 bg-red-900/50 hover:bg-red-800/50
                       disabled:opacity-50 disabled:cursor-not-allowed
                       rounded text-sm text-red-300"
            title="Clear all regions"
          >
            <Trash2 size={14} />
          </button>
        </div>

        {/* Secondary Actions */}
        <div className="flex gap-1">
          <button
            onClick={() => setShowTemplatesModal(true)}
            className="flex-1 py-1.5 bg-slate-700 hover:bg-slate-600
                       rounded text-xs flex items-center justify-center gap-1"
          >
            <Save size={12} /> Templates
          </button>
          <button
            onClick={onExportConfig}
            disabled={configs.length === 0}
            className="flex-1 py-1.5 bg-slate-700 hover:bg-slate-600
                       disabled:opacity-50 disabled:cursor-not-allowed
                       rounded text-xs flex items-center justify-center gap-1"
          >
            <Download size={12} /> Export
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 py-1.5 bg-slate-700 hover:bg-slate-600
                       rounded text-xs flex items-center justify-center gap-1"
          >
            <Upload size={12} /> Import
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
