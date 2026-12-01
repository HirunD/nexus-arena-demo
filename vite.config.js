import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { copyFileSync } from 'node:fs'

const demo = (f) => fileURLToPath(new URL(`./src/demo/${f}`, import.meta.url))

// GitHub Pages serves a single-page app from /<repo>/ and has no rewrite
// rules, so the build copies index.html to 404.html: any deep link
// (e.g. /admin) loads the app, and the router takes it from there.
const spaFallback = () => ({
  name: 'spa-404-fallback',
  closeBundle() {
    try { copyFileSync('dist/index.html', 'dist/404.html') } catch { /* dev / no dist */ }
  },
})

// Demo build: every Firebase import is swapped for the in-browser sandbox in
// src/demo, so no real database or account is ever touched.
export default defineConfig({
  // "/" locally; `npm run deploy` sets BASE_PATH to "/<repo>/" for GitHub Pages.
  base: process.env.BASE_PATH || '/',
  plugins: [react(), spaFallback()],
  resolve: {
    alias: {
      'firebase/app': demo('app.js'),
      'firebase/auth': demo('auth.js'),
      'firebase/firestore': demo('firestore.js'),
    },
  },
})
