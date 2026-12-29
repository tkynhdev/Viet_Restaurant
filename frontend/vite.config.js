import { culinaryPreview } from './culinary/plugin.js'
import process from 'node:process'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

function localNetworkHost() {
  const candidates = Object.entries(networkInterfaces())
    .filter(([name]) => !/virtual|vethernet|docker|wsl|vpn|loopback/i.test(name))
    .flatMap(([, addresses]) => addresses ?? [])
    .filter(address => !address.internal && address.family === 'IPv4' &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.address))
  return candidates.length === 1 ? candidates[0].address : ''
}

export default defineConfig(({ mode, command, isPreview: isPreviewServer }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_')
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:5000'
  return {
    build: {
      rollupOptions: {
        output: {
          onlyExplicitManualChunks: true,
          manualChunks(id) {
            if (id.includes('/three/build/three.core.js')) return 'three-core'
            if (id.includes('/three/build/three.module.js')) return 'three-renderer'
            if (id.includes('/@tensorflow/tfjs-core/')) return 'face-tensor'
          },
        },
      },
    },
    ...(process.env.DEMO_67==='1'?{ cacheDir:'node_modules/.vite-demo67' }:process.env.DEMO_66==='1'?{ cacheDir:'node_modules/.vite-demo66' }:{}),
    plugins: [culinaryPreview(command === 'serve' ? '' : (env.VITE_API_URL || '')), react()],
    define: {
      ...(command === 'serve' && !isPreviewServer ? {'import.meta.env.VITE_API_URL': JSON.stringify('')} : {}),
      __QR_LAN_HOST__: JSON.stringify(command === 'serve' && env.VITE_QR_AUTO_LAN !== 'false' ? localNetworkHost() : '') },
    server: {
      host: true,
      proxy: { '/api': apiTarget, '/uploads': apiTarget, '/socket.io': { target: apiTarget, ws: true } },
    },
  }
})
