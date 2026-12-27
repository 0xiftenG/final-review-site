import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { siteFiles } from '../server/site.mjs'

const directory = new URL('./public/', import.meta.url)
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
const files = siteFiles(html, 'cloud')
const headers = [
  '/*',
  '  Cache-Control: no-store',
  "  Content-Security-Policy: frame-ancestors 'none'",
  '  Referrer-Policy: no-referrer',
  '  X-Content-Type-Options: nosniff',
  '  Cross-Origin-Resource-Policy: same-origin',
  '',
]
mkdirSync(directory, { recursive: true })
const names = new Set(['index.html', '_headers'])
for (const [path, { bytes }] of files) {
  const name = path === '/' ? 'index.html' : path.slice(1)
  names.add(name)
  writeFileSync(new URL(name, directory), bytes)
}
writeFileSync(new URL('_headers', directory), headers.join('\n'))
if (readdirSync(directory).some((name) => !names.has(name)))
  throw Error('cloud/public 中有额外文件，请检查后再发布。')
console.log('已生成个人云端站点，共 ' + files.size + ' 个静态资源。')
