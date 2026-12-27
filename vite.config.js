import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  build: { license: true },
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
    {
      name: 'inline-license-notices',
      apply: 'build',
      enforce: 'post',
      generateBundle: {
        order: 'post',
        handler(_options, bundle) {
          // Keep the notices with the distributable, including the generator in qrcode.react.
          const notices =
            bundle['.vite/license.md'].source +
            '\nQR Code generator library (TypeScript) · Copyright (c) Project Nayuki. MIT License.\n'
          const escaped = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
          const page = bundle['index.html']
          page.source = page.source.replace(
            '</body>',
            () => '<template id="third-party-licenses">' + escaped + '</template></body>',
          )
          delete bundle['.vite/license.md']
        },
      },
    },
  ],
})
