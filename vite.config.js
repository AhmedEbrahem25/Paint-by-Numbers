import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  
  // Root directory (where index.html is located)
  root: '.',
  
  // Resolve configuration
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@engine': path.resolve(__dirname, './engine'),
      '@workers': path.resolve(__dirname, './workers'),
      '@render': path.resolve(__dirname, './render'),
      '@export': path.resolve(__dirname, './export'),
    },
  },
  
  // Server configuration
  server: {
    port: 5173,
    host: true,
    strictPort: false,
    open: true,
    cors: true,
    headers: {
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Opener-Policy': 'same-origin',
    },
  },
  
  // Preview server configuration
  preview: {
    port: 4173,
    host: true,
    strictPort: false,
  },
  
  // Build configuration
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    minify: 'terser',
    
    // Target modern browsers
    target: 'es2020',
    
    // Rollup options
    rollupOptions: {
      output: {
        // Simplified manual chunks to avoid circular dependencies
        manualChunks(id) {
          // Vendor chunks
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          // Let Vite handle automatic chunking for app code
          return undefined;
        },
      },
    },
    
    // Terser options for minification
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
    
    // Chunk size warnings
    chunkSizeWarningLimit: 1000,
  },
  
  // Worker configuration
  worker: {
    format: 'es', // ES modules format for modern browsers
    rollupOptions: {
      output: {
        entryFileNames: '[name].js',
      },
    },
  },
  
  // Optimizations
  optimizeDeps: {
    include: ['react', 'react-dom', 'lucide-react'],
  },
  
  // Public directory
  publicDir: 'public',
  
  // Base URL
  base: '/',
});
