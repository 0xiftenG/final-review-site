import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [
    react(),
    // Development needs module requests and a WebSocket. Keep the offline policy in the final HTML.
    {
      name: 'offline-policy',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, '')
      },
    },
    viteSingleFile(),
  ],
})
