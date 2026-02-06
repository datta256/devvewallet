import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import wasm from 'vite-plugin-wasm';
import topLevelAwait from 'vite-plugin-top-level-await';
// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    wasm(),
    topLevelAwait(),
    nodePolyfills({
      // To add only specific polyfills, add them here.
      // Example: `globals: { Buffer: true, global: true, process: true }`
      // Leave `globals` undefined to add all the polyfills
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      // Add polyfills for crypto module
      protocolImports: true,
    })
  ],
  build: {
    // Reduce chunk size warnings threshold for crypto libraries
    chunkSizeWarningLimit: 800
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      // Proxy requests starting with '/api' to the DevvE Testnet URL
      '/api': {
        target: 'https://devve.testnet.devvio.com',
        changeOrigin: true, // Necessary for virtual hosted sites
        rewrite: (path) => path.replace(/^\/api/, ''), // Remove the '/api' prefix
        secure: true, // Target is HTTPS
      },
      // Proxy CoinGecko to avoid CORS in dev
      '/cg': {
        // Use CoinGecko Pro API per authentication requirements
        target: 'https://pro-api.coingecko.com',
        changeOrigin: true,
        secure: true,
        // Remove '/cg' prefix so path is '/api/v3/...'
        rewrite: (path) => path.replace(/^\/cg/, ''),
      },
      // Proxy BlockCypher to avoid CORS and rate-limit issues in dev
      '/bc': {
        target: 'https://api.blockcypher.com',
        changeOrigin: true,
        secure: true,
      },
      // Proxy Blockscout (Amoy) to avoid CORS in browser
      // Point to root host; we'll prefix requests with '/api/...'
      '/blockscout': {
        // Use central Blockscout host path for Polygon Amoy
        target: 'https://blockscout.com/polygon/amoy',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/blockscout/, ''),
        secure: true,
      },
      // Proxy Ethereum JSON-RPC to avoid browser CORS and provider flapping
      '/ethrpc': {
        target: 'https://ethereum.publicnode.com',
        changeOrigin: true,
        secure: true,
        // Forward to root path expected by JSON-RPC
        rewrite: (path) => path.replace(/^\/ethrpc/, ''),
      },
      // Proxy Solana JSON-RPC to avoid CORS - using Helius
      '/solrpc': {
        target: 'https://rpc.helius.xyz/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/solrpc/, ''),
      },
      // Proxy Solscan API to avoid CORS
      '/solscan': {
        target: 'https://api.solscan.io',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/solscan/, ''),
      },
    },
  },
});