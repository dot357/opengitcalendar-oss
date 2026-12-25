import { run } from '../src/cli.ts'
import type { Deps } from '../src/commands/types.ts'
import type { FetchLike } from '../src/net/uploader.ts'
import type { SecretStore } from '../src/os/keychain.ts'

export function capture() {
  let text = ''
  return { writer: { write: (chunk: string) => (text += chunk) }, text: () => text }
}

export function memorySecrets(initial: Record<string, string> = {}): SecretStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    get: async (account) => data.get(account),
    set: async (account, secret) => void data.set(account, secret),
    delete: async (account) => void data.delete(account),
  }
}

export interface Call {
  method: string
  url: URL
  headers: Record<string, string>
  body: string | undefined
}

type Handler = (call: Call) => { status: number; json?: unknown } | undefined

/** A fake API: records every request and answers from `handler` (404 when it returns undefined). */
export function fakeServer(handler: Handler) {
  const calls: Call[] = []
  const fetch: FetchLike = async (url, init) => {
    const call: Call = {
      method: init.method ?? 'GET',
      url,
      headers: Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>)),
      body: typeof init.body === 'string' ? init.body : undefined,
    }
    calls.push(call)
    // Coverage: nothing verified unless a test says otherwise.
    const reply = handler(call) ?? (call.url.pathname.endsWith('/coverage') ? { status: 200, json: { covered: [] } } : { status: 404, json: { error: 'not_found' } })
    return new Response(reply.json === undefined ? null : JSON.stringify(reply.json), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    })
  }
  return { calls, fetch }
}

export const ENDPOINT = 'https://api.example.test'

/** Runs the CLI with fakes everywhere. */
export async function cli(argv: string[], deps: Partial<Deps> & { stateDir: string }, options: { isTTY?: boolean; env?: NodeJS.ProcessEnv } = {}) {
  const out = capture()
  const err = capture()
  let clock = Date.parse('2026-11-22T12:00:00Z')
  const full: Partial<Deps> = {
    sleep: async (ms) => void (clock += ms),
    now: () => new Date(clock),
    openUrl: async () => undefined,
    prompt: async () => '',
    gitEmails: async () => [],
    scheduler: { install: async () => undefined, remove: async () => undefined, installed: async () => false },
    entry: () => ({ node: '/usr/bin/node', script: '/usr/lib/node_modules/opengitcalendar/dist/main.js' }),
    ...deps,
  }
  const code = await run(argv, out.writer, err.writer, {
    env: { OGC_API_URL: ENDPOINT, ...options.env },
    isTTY: options.isTTY ?? false,
    deps: full,
  })
  return { code, stdout: out.text(), stderr: err.text() }
}
