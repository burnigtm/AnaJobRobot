const { spawn } = require('node:child_process')
const { join } = require('node:path')
const { mkdirSync, openSync } = require('node:fs')
const dir = process.env.ANA_HOME || join(process.env.LOCALAPPDATA, 'AnaJobRobot')
const url = 'http://127.0.0.1:' + Number(process.env.ANA_PORT || 4381)
async function ready() {
  try {
    const r = await fetch(url + '/api/state', { signal: AbortSignal.timeout(2000) })
    const state = await r.json()
    return r.ok && state.session && state.settings
  } catch {
    return false
  }
}
async function launch() {
  if (!(await ready())) {
    mkdirSync(dir, { recursive: true })
    const log = openSync(join(dir, 'startup.log'), 'a')
    const server = spawn(process.execPath, ['--use-system-ca', join(__dirname, 'dist/server.cjs')], {
      cwd: __dirname,
      stdio: ['ignore', log, log],
      windowsHide: true,
      detached: true,
    })
    server.unref()
    for (let attempt = 0; attempt < 35; attempt++) {
      await new Promise((r) => setTimeout(r, 350))
      if (await ready()) break
    }
  }
  if (!(await ready())) {
    console.error('Startup failed / Falha ao iniciar. See ' + join(dir, 'startup.log'))
    process.exitCode = 1
    return
  }
  console.log(url)
  if (!process.env.ANA_NO_BROWSER)
    spawn('explorer.exe', [url], { stdio: 'ignore', windowsHide: true, detached: true }).unref()
}
launch()
