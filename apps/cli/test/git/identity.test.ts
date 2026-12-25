import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gitAuthorEmails } from '../../src/git/identity.ts'

test('global email first, then per-repo ones; deduped and lower-cased; missing config is fine', async () => {
  const calls: string[][] = []
  const answers: Record<string, string | Error> = {
    'config --global --get user.email': 'Me@Corp.test\n',
    '-C /r1 config --get user.email': 'me@corp.test\n',
    '-C /r2 config --get user.email': new Error('exit 1'),
    '-C /r3 config --get user.email': 'side@oss.test\n',
  }
  const run = async (args: readonly string[], onChunk: (c: string) => void) => {
    calls.push([...args])
    const a = answers[args.join(' ')]
    if (a instanceof Error || a === undefined) throw a ?? new Error('exit 1')
    onChunk(a)
  }
  assert.deepEqual(await gitAuthorEmails(['/r1', '/r2', '/r3'], run), ['me@corp.test', 'side@oss.test'])
  assert.equal(calls.length, 4)
})
