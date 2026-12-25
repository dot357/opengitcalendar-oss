import { test } from 'node:test'
import assert from 'node:assert/strict'
import { upload, type FetchLike } from '../src/net/uploader.ts'

const target = { endpoint: new URL('https://api.example.test'), token: 'tok_SECRET_MARKER' }
const payload = { sourceId: 'src_1', days: [{ date: '2026-11-20', value: 2 }] }

function recorder(status = 204) {
  const calls: { url: URL; init: RequestInit }[] = []
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, init })
    return new Response(null, { status })
  }
  return { calls, fetchImpl }
}

test('sends exactly the schema body to one URL', async () => {
  const { calls, fetchImpl } = recorder()
  await upload(target, payload, fetchImpl)
  assert.equal(calls.length, 1)
  assert.equal(calls[0]?.url.href, 'https://api.example.test/v1/upload')
  assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), payload)
})

test('refuses a payload with extra data before any network call', async () => {
  const { calls, fetchImpl } = recorder()
  const leaky = { ...payload, days: [{ date: '2026-11-20', value: 2, message: 'LEAK_MARKER_msg' }] }
  await assert.rejects(upload(target, leaky, fetchImpl))
  assert.equal(calls.length, 0)
})

test('refuses plain http to a remote host', async () => {
  const { calls, fetchImpl } = recorder()
  const insecure = { ...target, endpoint: new URL('http://api.example.test') }
  await assert.rejects(upload(insecure, payload, fetchImpl), /https/)
  assert.equal(calls.length, 0)
})

test('error text never contains the token', async () => {
  const { fetchImpl } = recorder(500)
  await assert.rejects(upload(target, payload, fetchImpl), (error: Error) => {
    assert.ok(!error.message.includes('SECRET_MARKER'))
    return true
  })
})
