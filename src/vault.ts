import { execFile } from 'node:child_process'
import { Store } from './store'
// Windows DPAPI keys belong to the current login. Secrets travel over stdin only.
function protect(input: string, encrypt: boolean) {
  const script =
    'Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Console]::Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::' +
    (encrypt ? 'Protect' : 'Unprotect') +
    '($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))'
  return new Promise<string>((resolve, reject) => {
    const fail = () => reject(Error('vault'))
    const child = execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', windowsHide: true, timeout: 10000 },
      (error, stdout) => {
        if (error || !stdout.trim()) fail()
        else resolve(stdout.trim())
      },
    )
    child.stdin?.on('error', fail)
    child.stdin?.end(input)
  })
}
export async function saveSecrets(db: Store, values: Record<string, string | undefined>) {
  const entries = await Promise.all(
    Object.entries(values).map(async ([id, input]) => {
      if (input === undefined) return
      const encrypted = input ? await protect(Buffer.from(input).toString('base64'), true) : ''
      return { id, encrypted }
    }),
  )
  for (const item of entries) if (item) db.write('secret:' + item.id, item.encrypted)
}
export async function secret(db: Store, id: string) {
  const s = db.read('secret:' + id, '')
  if (!s) return ''
  const decrypted = await protect(s, false)
  if (db.read('secret:' + id, '') !== s) throw Error('stale')
  return Buffer.from(decrypted, 'base64').toString()
}
