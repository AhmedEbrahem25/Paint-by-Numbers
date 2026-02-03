import React from 'react';
import ReactDOM from 'react-dom/client';
import PaintByNumbersUltra from './PaintByNumbersUltraV2.jsx';
import './index.css';

/**
 * Main Application Entry Point
 *
 * Defers all DOM access to runtime to avoid temporal dead zone issues
 * and ensure DOM is ready before initialization.
 */

// Defer DOM operations to DOMContentLoaded
function initializeApp() {
  // Ensure DOM is ready
  const rootElement = document.getElementById('root');

  if (!rootElement) {
    console.error('Root element not found. Cannot initialize application.');
    return;
  }

  // Remove app loader when React mounts
  // Defer this to avoid accessing document.body at module parse time
  if (document.body) {
    document.body.classList.add('app-ready');
  }

  // Create React root and render
  const root = ReactDOM.createRoot(rootElement);

  root.render(
    <React.StrictMode>
      <PaintByNumbersUltra />
    </React.StrictMode>
  );
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeApp);
} else {
  // DOM already loaded
  initializeApp();
}
