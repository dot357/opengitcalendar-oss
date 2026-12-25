import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Exec } from '../../src/os/exec.ts'
import { SERVICE, isWsl, macKeychain, osSecretStore, secretService, type SecretStore } from '../../src/os/keychain.ts'
import { windowsCredentialManager } from '../../src/os/windows-credential.ts'
import { openUrlCommand } from '../../src/os/open-url.ts'

const FAKE = 'oooo-test-oooo'

function recorder(code = 0, stdout = '') {
  const calls: { file: string; args: readonly string[]; input: string | undefined; env: NodeJS.ProcessEnv | undefined }[] = []
  const exec: Exec = async (file, args, options = {}) => {
    calls.push({ file, args, input: options.input, env: options.env })
    return { code, stdout }
  }
  return { calls, exec }
}

const stores: [string, (exec: Exec) => SecretStore][] = [
  ['macOS', macKeychain],
  ['Linux', secretService],
  ['Windows', (exec) => windowsCredentialManager(SERVICE, exec)],
  ['WSL', (exec) => windowsCredentialManager(SERVICE, exec, { wsl: true })],
]

for (const [name, make] of stores) {
  test(`${name}: the token is never in argv or env, only on stdin`, async () => {
    const { calls, exec } = recorder()
    await make(exec).set('upload:src_1', FAKE)
    assert.equal(calls.length, 1)
    const call = calls[0]
    assert.ok(!call?.args.join(' ').includes(FAKE), call?.args.join(' '))
    assert.ok(!Object.values(call?.env ?? {}).some((v) => v?.includes(FAKE)))
    assert.ok(call?.input?.includes(FAKE))
  })

  test(`${name}: get returns stdout without the newline`, async () => {
    const { exec } = recorder(0, `${FAKE}\n`)
    assert.equal(await make(exec).get('session'), FAKE)
  })

  test(`${name}: odd account names and secrets are refused before running anything`, async () => {
    const { calls, exec } = recorder()
    await assert.rejects(make(exec).set('a b', FAKE))
    await assert.rejects(make(exec).set('session', 'x\n-w evil'))
    await assert.rejects(make(exec).get('../x'))
    assert.equal(calls.length, 0)
  })
}

test('macOS: a missing item is undefined, other errors throw without the token', async () => {
  assert.equal(await macKeychain(recorder(44).exec).get('session'), undefined)
  await assert.rejects(macKeychain(recorder(1).exec).set('session', FAKE), (error: Error) => !error.message.includes('SECRET'))
})

test('a missing keychain tool gives an install hint', async () => {
  const exec: Exec = async () => {
    throw Object.assign(new Error('spawn secret-tool ENOENT'), { code: 'ENOENT' })
  }
  await assert.rejects(secretService(exec).get('session'), /libsecret/)
})

test('browser opener: no shell, http(s) only', () => {
  assert.deepEqual(openUrlCommand('https://x.test/device?a=1&b=2', 'win32'), ['rundll32.exe', ['url.dll,FileProtocolHandler', 'https://x.test/device?a=1&b=2']])
  assert.deepEqual(openUrlCommand('https://x.test/', 'linux'), ['xdg-open', ['https://x.test/']])
  assert.throws(() => openUrlCommand('file:///etc/passwd', 'darwin'))
})

const WSL_ENV = { WSL_DISTRO_NAME: 'Ubuntu', WSL_INTEROP: '/run/WSL/1_interop' }

test('WSL is detected only with both WSL variables on Linux', () => {
  assert.equal(isWsl('linux', WSL_ENV), true)
  assert.equal(isWsl('linux', { WSL_DISTRO_NAME: 'Ubuntu' }), false, 'no interop: Windows programs cannot run')
  assert.equal(isWsl('linux', {}), false)
  assert.equal(isWsl('darwin', WSL_ENV), false)
})

test('WSL uses the Windows Credential Manager and forwards only the target name via WSLENV', async () => {
  const { calls, exec } = recorder()
  await osSecretStore('linux', exec, WSL_ENV).set('session', FAKE)
  const call = calls[0]
  assert.equal(call?.file, 'powershell.exe')
  const wslenv = (call?.env?.WSLENV ?? '').split(':')
  assert.equal(wslenv[0], 'OGC_CRED_TARGET')
  assert.equal(wslenv.filter((v) => v === 'OGC_CRED_TARGET').length, 1)
  assert.equal(call?.env?.OGC_CRED_TARGET, `${SERVICE}:session`)
})

test('plain Linux still uses the Secret Service', async () => {
  const { calls, exec } = recorder()
  await osSecretStore('linux', exec, {}).set('session', FAKE)
  assert.equal(calls[0]?.file, 'secret-tool')
})
