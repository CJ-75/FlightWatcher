import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'landing-dev-rewrite',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/landing' || req.url === '/landing/') {
            req.url = '/landing.html'
          }
          next()
        })
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === '/landing' || req.url === '/landing/') {
            req.url = '/landing.html'
          }
          next()
        })
      },
    },
  ],
  resolve: {
    alias: {
      '@waypop/shared/web': path.resolve(
        __dirname,
        '../packages/shared/src/web/SiteFooter.tsx',
      ),
      '@waypop/shared': path.resolve(__dirname, '../packages/shared/src/index.ts'),
      /** Temporary landing preview — Next components via shims */
      'next/link': path.resolve(__dirname, 'src/shims/next-link.tsx'),
      'next/image': path.resolve(__dirname, 'src/shims/next-image.tsx'),
      '@': path.resolve(__dirname, '../apps/web-public/src'),
    },
  },
  define: {
    'process.env.NEXT_PUBLIC_WAYPOP_API_URL': JSON.stringify(
      process.env.VITE_API_URL || 'https://api.waypop.co',
    ),
    'process.env.WAYPOP_API_URL': JSON.stringify(
      process.env.VITE_API_URL || 'https://api.waypop.co',
    ),
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        landing: path.resolve(__dirname, 'landing.html'),
      },
    },
  },
  server: {
    host: true, // LAN (téléphone) + localhost
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        // Long inspire NDJSON streams — don't kill / buffer the pipe.
        timeout: 0,
        proxyTimeout: 0,
        configure: (proxy) => {
          proxy.on('proxyRes', (proxyRes, _req, res) => {
            const ct = String(proxyRes.headers['content-type'] || '')
            if (ct.includes('ndjson') || ct.includes('stream')) {
              res.setHeader('X-Accel-Buffering', 'no')
              res.setHeader('Cache-Control', 'no-cache')
              // Flush headers so chunks reach the browser as providers finish.
              if (typeof (res as { flushHeaders?: () => void }).flushHeaders === 'function') {
                ;(res as { flushHeaders: () => void }).flushHeaders()
              }
            }
          })
        },
      },
    },
    fs: {
      allow: ['..'],
    },
  },
})
