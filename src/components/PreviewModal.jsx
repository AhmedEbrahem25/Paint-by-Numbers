/**
 * PreviewModal - Regional Processing Preview with Before/After Comparison
 *
 * Shows a lightweight preview of regional processing results
 * with side-by-side or overlay comparison modes.
 */

import React, { useState, useCallback } from 'react';
import {
  X, Eye, EyeOff, Layers, ArrowLeftRight,
  RefreshCw, Check, ChevronLeft, ChevronRight
} from 'lucide-react';

const PreviewModal = ({
  isOpen,
  onClose,
  originalImage,
  previewImageData,
  previewCanvas,
  isGenerating,
  progress,
  progressStep,
  onApplyToFinal,
  onRegenerate,
  regionalConfigs
}) => {
  const [viewMode, setViewMode] = useState('side-by-side'); // 'side-by-side', 'overlay', 'slider'
  const [sliderPosition, setSliderPosition] = useState(50);
  const [showOriginal, setShowOriginal] = useState(false);

  const handleSliderChange = useCallback((e) => {
    setSliderPosition(e.target.value);
  }, []);

  if (!isOpen) return null;

  const enabledRegions = regionalConfigs?.filter(c => c.enabled) || [];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="relative w-full max-w-5xl max-h-[90vh] m-4 bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-violet-600 rounded-lg">
              <Eye size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Regional Preview</h2>
              <p className="text-xs text-gray-400">
                {enabledRegions.length} region{enabledRegions.length !== 1 ? 's' : ''} configured
              </p>
            </div>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center gap-2">
            <div className="flex bg-slate-700 rounded-lg p-1">
              <button
                onClick={() => setViewMode('side-by-side')}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                  viewMode === 'side-by-side'
                    ? 'bg-violet-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Side by Side
              </button>
              <button
                onClick={() => setViewMode('slider')}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                  viewMode === 'slider'
                    ? 'bg-violet-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Slider
              </button>
              <button
                onClick={() => setViewMode('overlay')}
                className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                  viewMode === 'overlay'
                    ? 'bg-violet-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                Toggle
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden p-4">
          {isGenerating ? (
            /* Loading State */
            <div className="h-full flex flex-col items-center justify-center">
              <div className="relative mb-4">
                <RefreshCw size={48} className="text-violet-500 animate-spin" />
              </div>
              <p className="text-white font-medium mb-2">Generating Preview...</p>
              <p className="text-gray-400 text-sm mb-4">{progressStep || 'Processing...'}</p>
              <div className="w-64 h-2 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-violet-600 to-purple-600 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-gray-500 text-xs mt-2">{progress}%</p>
            </div>
          ) : previewCanvas || previewImageData ? (
            /* Preview Content */
            <div className="h-full flex flex-col">
              {viewMode === 'side-by-side' && (
                <div className="flex-1 flex gap-4 min-h-0">
                  {/* Original */}
                  <div className="flex-1 flex flex-col min-w-0">
                    <p className="text-sm text-gray-400 mb-2 font-medium">Original</p>
                    <div className="flex-1 bg-slate-900 rounded-lg overflow-hidden flex items-center justify-center">
                      {originalImage && (
                        <img
                          src={originalImage.src}
                          alt="Original"
                          className="max-w-full max-h-full object-contain"
                        />
                      )}
                    </div>
                  </div>

                  {/* Arrow */}
                  <div className="flex items-center">
                    <ArrowLeftRight size={24} className="text-gray-500" />
                  </div>

                  {/* Preview */}
                  <div className="flex-1 flex flex-col min-w-0">
                    <p className="text-sm text-gray-400 mb-2 font-medium">Preview Result</p>
                    <div className="flex-1 bg-slate-900 rounded-lg overflow-hidden flex items-center justify-center">
                      {previewImageData ? (
                        <img
                          src={previewImageData}
                          alt="Preview"
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : previewCanvas ? (
                        <canvas
                          ref={node => {
                            if (node && previewCanvas) {
                              const ctx = node.getContext('2d');
                              node.width = previewCanvas.width;
                              node.height = previewCanvas.height;
                              ctx.drawImage(previewCanvas, 0, 0);
                            }
                          }}
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              )}

              {viewMode === 'slider' && (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="flex-1 relative bg-slate-900 rounded-lg overflow-hidden">
                    {/* Original Image (full) */}
                    {originalImage && (
                      <img
                        src={originalImage.src}
                        alt="Original"
                        className="absolute inset-0 w-full h-full object-contain"
                      />
                    )}

                    {/* Preview Image (clipped) */}
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - sliderPosition}% 0 0)` }}
                    >
                      {previewImageData ? (
                        <img
                          src={previewImageData}
                          alt="Preview"
                          className="w-full h-full object-contain"
                        />
                      ) : null}
                    </div>

                    {/* Slider Line */}
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg"
                      style={{ left: `${sliderPosition}%` }}
                    >
                      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-full shadow-lg flex items-center justify-center">
                        <ChevronLeft size={14} className="text-slate-800 -mr-1" />
                        <ChevronRight size={14} className="text-slate-800 -ml-1" />
                      </div>
                    </div>

                    {/* Labels */}
                    <div className="absolute bottom-4 left-4 px-2 py-1 bg-black/60 rounded text-xs text-white">
                      Original
                    </div>
                    <div className="absolute bottom-4 right-4 px-2 py-1 bg-black/60 rounded text-xs text-white">
                      Preview
                    </div>
                  </div>

                  {/* Slider Control */}
                  <div className="mt-4 px-4">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={sliderPosition}
                      onChange={handleSliderChange}
                      className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer
                                 [&::-webkit-slider-thumb]:appearance-none
                                 [&::-webkit-slider-thumb]:w-4
                                 [&::-webkit-slider-thumb]:h-4
                                 [&::-webkit-slider-thumb]:rounded-full
                                 [&::-webkit-slider-thumb]:bg-violet-500
                                 [&::-webkit-slider-thumb]:cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {viewMode === 'overlay' && (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="flex items-center justify-center gap-4 mb-4">
                    <button
                      onClick={() => setShowOriginal(false)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                        !showOriginal
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-700 text-gray-400 hover:text-white'
                      }`}
                    >
                      <Layers size={16} />
                      Preview Result
                    </button>
                    <button
                      onClick={() => setShowOriginal(true)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                        showOriginal
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-700 text-gray-400 hover:text-white'
                      }`}
                    >
                      <Eye size={16} />
                      Original Image
                    </button>
                  </div>

                  <div className="flex-1 bg-slate-900 rounded-lg overflow-hidden flex items-center justify-center">
                    {showOriginal ? (
                      originalImage && (
                        <img
                          src={originalImage.src}
                          alt="Original"
                          className="max-w-full max-h-full object-contain"
                        />
                      )
                    ) : previewImageData ? (
                      <img
                        src={previewImageData}
                        alt="Preview"
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* No Preview */
            <div className="h-full flex flex-col items-center justify-center text-gray-400">
              <EyeOff size={48} className="mb-4 opacity-50" />
              <p>No preview available</p>
              <p className="text-sm mt-1">Click "Generate Preview" to see results</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-slate-700">
          {/* Region Summary */}
          <div className="flex items-center gap-4 text-sm text-gray-400">
            {enabledRegions.slice(0, 3).map((config, i) => (
              <span key={config.id} className="flex items-center gap-1">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: config.color?.stroke || '#00FFFF' }}
                />
                {config.name}
              </span>
            ))}
            {enabledRegions.length > 3 && (
              <span>+{enabledRegions.length - 3} more</span>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={onRegenerate}
              disabled={isGenerating}
              className="flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-600
                         disabled:opacity-50 disabled:cursor-not-allowed
                         rounded-lg transition-colors text-sm"
            >
              <RefreshCw size={16} className={isGenerating ? 'animate-spin' : ''} />
              Regenerate
            </button>
            <button
              onClick={onApplyToFinal}
              disabled={isGenerating || !previewImageData}
              className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-500
                         disabled:opacity-50 disabled:cursor-not-allowed
                         rounded-lg transition-colors text-sm font-medium"
            >
              <Check size={16} />
              Apply & Generate Final
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PreviewModal;
