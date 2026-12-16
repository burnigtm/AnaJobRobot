import { spawnSync } from 'node:child_process'
import { Store } from './store'
// Windows DPAPI keys belong to the current login. Secrets travel over stdin only.
function protect(input: string, encrypt: boolean) {
  const script =
    'Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::' +
    (encrypt ? 'Protect' : 'Unprotect') +
    '($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))'
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10000,
  })
  if (result.status !== 0 || !result.stdout) throw Error('vault')
  return result.stdout.trim()
}
export function saveSecret(db: Store, id: string, input: string) {
  db.write('secret:' + id, input ? protect(Buffer.from(input).toString('base64'), true) : '')
}
export function secret(db: Store, id: string) {
  const s = db.read('secret:' + id, '')
  return s ? Buffer.from(protect(s, false), 'base64').toString() : ''
}
