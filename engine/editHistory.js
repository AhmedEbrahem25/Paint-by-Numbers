/**
 * Edit History System
 * 
 * Implements undo/redo functionality using the Command pattern.
 * Supports non-destructive editing with history size limits.
 */

/**
 * Base Command class
 */
class Command {
  execute() {
    throw new Error('execute() must be implemented');
  }
  
  undo() {
    throw new Error('undo() must be implemented');
  }
  
  getDescription() {
    return 'Unknown command';
  }
}

/**
 * Recolor Command
 * Changes the color of a region
 */
class RecolorCommand extends Command {
  constructor(regionId, oldColor, newColor, processedData) {
    super();
    this.regionId = regionId;
    this.oldColor = oldColor;
    this.newColor = newColor;
    this.processedData = processedData;
  }
  
  execute() {
    const region = this.processedData.regions.find(r => r.id === this.regionId);
    if (region) {
      region.color = this.newColor;
      
      // Update all pixels in this region
      const { labels, assignments } = this.processedData;
      for (let i = 0; i < labels.length; i++) {
        if (labels[i] === this.regionId) {
          assignments[i] = this.newColor;
        }
      }
    }
  }
  
  undo() {
    const region = this.processedData.regions.find(r => r.id === this.regionId);
    if (region) {
      region.color = this.oldColor;
      
      const { labels, assignments } = this.processedData;
      for (let i = 0; i < labels.length; i++) {
        if (labels[i] === this.regionId) {
          assignments[i] = this.oldColor;
        }
      }
    }
  }
  
  getDescription() {
    return `Recolor region ${this.regionId}`;
  }
}

/**
 * Merge Regions Command
 * Combines multiple regions into one
 */
class MergeRegionsCommand extends Command {
  constructor(regionIds, processedData) {
    super();
    this.regionIds = [...regionIds];
    this.processedData = processedData;
    this.targetId = Math.min(...regionIds);
    this.oldLabels = null;
    this.oldRegions = null;
  }
  
  execute() {
    // Backup current state
    this.oldLabels = new Uint32Array(this.processedData.labels);
    this.oldRegions = JSON.parse(JSON.stringify(this.processedData.regions));
    
    const { labels, regions } = this.processedData;
    
    // Merge all regions into the target
    for (let i = 0; i < labels.length; i++) {
      if (this.regionIds.includes(labels[i])) {
        labels[i] = this.targetId;
      }
    }
    
    // Remove merged regions (except target)
    this.processedData.regions = regions.filter(r => 
      r.id === this.targetId || !this.regionIds.includes(r.id)
    );
    
    // Recalculate target region stats
    const targetRegion = this.processedData.regions.find(r => r.id === this.targetId);
    if (targetRegion) {
      this.recalculateRegionStats(targetRegion);
    }
  }
  
  undo() {
    if (this.oldLabels && this.oldRegions) {
      this.processedData.labels = new Uint32Array(this.oldLabels);
      this.processedData.regions = JSON.parse(JSON.stringify(this.oldRegions));
    }
  }
  
  recalculateRegionStats(region) {
    const { labels, width, height, assignments } = this.processedData;
    
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let sumX = 0, sumY = 0, count = 0;
    
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (labels[idx] === region.id) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
          sumX += x;
          sumY += y;
          count++;
        }
      }
    }
    
    region.minX = minX;
    region.maxX = maxX;
    region.minY = minY;
    region.maxY = maxY;
    region.centerX = Math.round(sumX / count);
    region.centerY = Math.round(sumY / count);
    region.size = count;
  }
  
  getDescription() {
    return `Merge ${this.regionIds.length} regions`;
  }
}

/**
 * Delete Region Command
 * Removes a region and assigns its pixels to nearest neighbor
 */
class DeleteRegionCommand extends Command {
  constructor(regionId, processedData) {
    super();
    this.regionId = regionId;
    this.processedData = processedData;
    this.oldLabels = null;
    this.oldRegions = null;
  }
  
  execute() {
    // Backup current state
    this.oldLabels = new Uint32Array(this.processedData.labels);
    this.oldRegions = JSON.parse(JSON.stringify(this.processedData.regions));
    
    const { labels, width, height } = this.processedData;
    
    // Find pixels belonging to this region and reassign to nearest neighbor
    for (let i = 0; i < labels.length; i++) {
      if (labels[i] === this.regionId) {
        // Find nearest neighbor with different label
        const y = Math.floor(i / width);
        const x = i % width;
        
        const nearestLabel = this.findNearestNeighborLabel(x, y, width, height, labels, this.regionId);
        if (nearestLabel !== null) {
          labels[i] = nearestLabel;
        }
      }
    }
    
    // Remove region from list
    this.processedData.regions = this.processedData.regions.filter(r => r.id !== this.regionId);
  }
  
  undo() {
    if (this.oldLabels && this.oldRegions) {
      this.processedData.labels = new Uint32Array(this.oldLabels);
      this.processedData.regions = JSON.parse(JSON.stringify(this.oldRegions));
    }
  }
  
  findNearestNeighborLabel(x, y, width, height, labels, excludeLabel) {
    const maxRadius = 10;
    
    for (let r = 1; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue; // Only check perimeter
          
          const nx = x + dx;
          const ny = y + dy;
          
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            const idx = ny * width + nx;
            const label = labels[idx];
            
            if (label !== excludeLabel) {
              return label;
            }
          }
        }
      }
    }
    
    return null;
  }
  
  getDescription() {
    return `Delete region ${this.regionId}`;
  }
}

/**
 * Split Region Command (simplified - marks pixels for manual reassignment)
 */
class SplitRegionCommand extends Command {
  constructor(regionId, splitMask, processedData) {
    super();
    this.regionId = regionId;
    this.splitMask = splitMask; // Boolean array indicating which pixels to split
    this.processedData = processedData;
    this.oldLabels = null;
    this.oldRegions = null;
    this.newRegionId = null;
  }
  
  execute() {
    // Backup current state
    this.oldLabels = new Uint32Array(this.processedData.labels);
    this.oldRegions = JSON.parse(JSON.stringify(this.processedData.regions));
    
    const { labels, regions } = this.processedData;
    
    // Find next available region ID
    this.newRegionId = Math.max(...regions.map(r => r.id)) + 1;
    
    // Split marked pixels into new region
    for (let i = 0; i < labels.length; i++) {
      if (labels[i] === this.regionId && this.splitMask[i]) {
        labels[i] = this.newRegionId;
      }
    }
    
    // Create new region object
    const originalRegion = regions.find(r => r.id === this.regionId);
    const newRegion = {
      id: this.newRegionId,
      color: originalRegion.color,
      size: 0,
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
      centerX: 0,
      centerY: 0
    };
    
    // Calculate stats for both regions
    const mergeCmd = new MergeRegionsCommand([this.regionId], this.processedData);
    mergeCmd.recalculateRegionStats(originalRegion);
    mergeCmd.recalculateRegionStats(newRegion);
    
    this.processedData.regions.push(newRegion);
  }
  
  undo() {
    if (this.oldLabels && this.oldRegions) {
      this.processedData.labels = new Uint32Array(this.oldLabels);
      this.processedData.regions = JSON.parse(JSON.stringify(this.oldRegions));
    }
  }
  
  getDescription() {
    return `Split region ${this.regionId}`;
  }
}

/**
 * Edit History Manager
 * Manages undo/redo stacks with size limits
 */
export class EditHistory {
  constructor(maxHistorySize = 50) {
    this.maxHistorySize = maxHistorySize;
    this.undoStack = [];
    this.redoStack = [];
  }
  
  /**
   * Execute a command and add to history
   */
  execute(command) {
    command.execute();
    
    this.undoStack.push(command);
    
    // Clear redo stack on new action
    this.redoStack = [];
    
    // Enforce size limit
    if (this.undoStack.length > this.maxHistorySize) {
      this.undoStack.shift();
    }
  }
  
  /**
   * Undo last command
   */
  undo() {
    if (this.undoStack.length === 0) {
      return false;
    }
    
    const command = this.undoStack.pop();
    command.undo();
    this.redoStack.push(command);
    
    return true;
  }
  
  /**
   * Redo last undone command
   */
  redo() {
    if (this.redoStack.length === 0) {
      return false;
    }
    
    const command = this.redoStack.pop();
    command.execute();
    this.undoStack.push(command);
    
    return true;
  }
  
  /**
   * Check if undo is available
   */
  canUndo() {
    return this.undoStack.length > 0;
  }
  
  /**
   * Check if redo is available
   */
  canRedo() {
    return this.redoStack.length > 0;
  }
  
  /**
   * Get description of next undo action
   */
  getUndoDescription() {
    if (this.undoStack.length === 0) return null;
    return this.undoStack[this.undoStack.length - 1].getDescription();
  }
  
  /**
   * Get description of next redo action
   */
  getRedoDescription() {
    if (this.redoStack.length === 0) return null;
    return this.redoStack[this.redoStack.length - 1].getDescription();
  }
  
  /**
   * Clear all history
   */
  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }
  
  /**
   * Get history size info
   */
  getInfo() {
    return {
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      maxSize: this.maxHistorySize
    };
  }
}

/**
 * Command factory functions
 */
export function createRecolorCommand(regionId, oldColor, newColor, processedData) {
  return new RecolorCommand(regionId, oldColor, newColor, processedData);
}

export function createMergeCommand(regionIds, processedData) {
  return new MergeRegionsCommand(regionIds, processedData);
}

export function createDeleteCommand(regionId, processedData) {
  return new DeleteRegionCommand(regionId, processedData);
}

export function createSplitCommand(regionId, splitMask, processedData) {
  return new SplitRegionCommand(regionId, splitMask, processedData);
}
