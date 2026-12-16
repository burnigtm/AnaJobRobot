import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createApp } from './app'
import { Store } from './store'
import { createServer } from 'node:net'
const dir = process.env.ANA_HOME || join(process.env.LOCALAPPDATA || process.cwd(), 'AnaJobRobot')
const port = Number(process.env.ANA_PORT || 4381)
const lock = createServer()
lock.once('error', () => {
  console.error('AnaJobRobot is already running or the port is occupied.')
  process.exitCode = 1
})
lock.listen(port + 1, '127.0.0.1', async () => {
  mkdirSync(dir, { recursive: true })
  const db = new Store(join(dir, 'ana.sqlite'))
  const stop = async () => {
    await app.close()
    db.close()
    lock.close()
  }
  const app = createApp(db, port, join(__dirname, 'public'), stop)
  await app.listen({ port, host: '127.0.0.1' })
  console.log('AnaJobRobot • http://127.0.0.1:' + port)
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
})
