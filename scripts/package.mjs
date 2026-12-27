import { readFileSync, readdirSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs'
import { zipSync, unzipSync } from 'fflate'

// Never recursively include cloud/, a deployment secret, a simulated
// database or a real user's data in a distributable.
const shared = [
  'README.md',
  '云端与安装.md',
  '同步版使用说明.md',
  'Android真机自检.md',
  'src/template.xlsx',
  'start-mac.command',
  'start-windows.cmd',
  'android-mac.command',
  'android-windows.cmd',
  'cloud-mac.command',
  'cloud-windows.cmd',
  'server/start.mjs',
  'server/android.mjs',
  'server/http.mjs',
  'server/protocol.mjs',
  'server/notify.mjs',
  'server/service.mjs',
  'server/site.mjs',
  'server/pwa/app-icon.svg',
  'server/pwa/manifest.webmanifest',
  'server/pwa/sw.js',
  ...['apple-touch-icon', 'icon-192', 'icon-512', 'icon-maskable'].map(
    (name) => 'server/pwa/' + name + '.png',
  ),
  'cloud/build.mjs',
  'cloud/manage.mjs',
  'cloud/worker.mjs',
  'cloud/storage.mjs',
  'cloud/wrangler.jsonc',
  'cloud/package.json',
  'cloud/package-lock.json',
]
const development = [
  'AGENTS.md',
  '.gitignore',
  '.gitattributes',
  'index.html',
  'package.json',
  'package-lock.json',
  'vite.config.js',
  'src/questions.json',
  'scripts/package.mjs',
  ...['src', 'src/app', 'src/sync', 'tests', 'tests/worker'].flatMap((dir) =>
    readdirSync(dir)
      .filter((name) => /^[a-zA-Z0-9_.-]+\.(m?js|jsx|css)$/.test(name) && !name.startsWith('.'))
      .sort()
      .map((name) => dir + '/' + name),
  ),
]

function archive(name, files) {
  const entries = {}
  for (const path of files) {
    let bytes = readFileSync(path)
    if (path.endsWith('.cmd')) bytes = Buffer.from(bytes.toString().replace(/\r?\n/g, '\r\n'))
    const mode = path.endsWith('.command') ? 0o100755 : 0o100644
    entries[path] = [bytes, { os: 3, attrs: mode * 65536 }]
  }
  const zip = zipSync(entries, { level: 9 })
  const checked = unzipSync(zip)
  for (const [path, [bytes]] of Object.entries(entries)) {
    if (!bytes.equals(checked[path])) throw Error('文件校验失败 ' + path)
  }
  writeFileSync('release/' + name, zip)
  console.log(name, files.length + ' 个文件', zip.length + ' 字节')
}
mkdirSync('release', { recursive: true })
archive('期末复习站-v0.7-运行包.zip', [...shared, 'dist/index.html'])
archive('final-review-site-v0.7-source.zip', [...shared, ...development])
copyFileSync('dist/index.html', 'release/期末复习站-v0.7.html')
