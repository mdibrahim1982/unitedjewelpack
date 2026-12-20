import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Every build gets a unique id. It is compiled into the app (VITE_BUILD_ID) and
// also written to dist/version.json, so an open page can notice that a newer
// version has been deployed and offer to reload (see UpdateBanner.jsx).
const builtAt = new Date().toISOString()
const sha = (process.env.GITHUB_SHA || '').slice(0, 7)
const buildId = `${sha || 'local'}.${builtAt.replace(/\D/g, '').slice(0, 14)}`

const versionFile = {
  name: 'ujp-version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({ id: buildId, builtAt }),
    })
  },
}

export default defineConfig({
  plugins: [react(), versionFile],
  define: {
    'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId),
    'import.meta.env.VITE_BUILD_TIME': JSON.stringify(builtAt),
  },
  server: {
    host: true, // listen on 0.0.0.0 so phones on the same Wi-Fi can connect
  },
  base: '/',
})
