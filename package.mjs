import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Build on Windows x64')
const out = join('release', 'AnaJobRobot')
mkdirSync(out, { recursive: true })
for (const file of ['dist', 'docs', 'Start AnaJobRobot.cmd', 'launcher.cjs', 'README.md', 'GUIA.md'])
  cpSync(file, join(out, file), { recursive: true })
copyFileSync(process.execPath, join(out, 'node.exe'))
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
for (const [path, info] of Object.entries(lock.packages)) {
  if (!path || info.dev || !existsSync(path) || !path.startsWith('node_modules/') || path.includes('..'))
    continue
  cpSync(path, join(out, path), { recursive: true, force: true })
}
const license = await fetch(
  'https://raw.githubusercontent.com/nodejs/node/' + process.version + '/LICENSE',
)
if (!license.ok) throw Error('Could not retrieve the Node.js license')
writeFileSync(join(out, 'NODE-LICENSE.txt'), await license.text())
console.log(out)
