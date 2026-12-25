import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLogger } from '../src/logger.ts'

function setup(level: 'debug' | 'info' | 'warn' | 'error' = 'info') {
  const lines: string[] = []
  const logger = createLogger({
    sink: (line) => lines.push(line),
    level,
    base: { service: 'test' },
    context: () => ({ trace_id: 't1' }),
    clock: () => new Date('2026-11-21T00:00:00Z'),
  })
  return { lines, logger, records: () => lines.map((l) => JSON.parse(l) as Record<string, unknown>) }
}

test('writes one JSON record with base and context fields', () => {
  const { logger, records } = setup()
  logger.info('started', { port: 3000 })
  assert.deepEqual(records(), [{ time: '2026-11-21T00:00:00.000Z', level: 'info', msg: 'started', service: 'test', trace_id: 't1', port: 3000 }])
})

test('drops records below the level', () => {
  const { logger, lines } = setup('warn')
  logger.info('hidden')
  logger.warn('shown')
  assert.equal(lines.length, 1)
})

test('serializes and redacts errors and fields', () => {
  const { logger, records } = setup()
  logger.error('upload failed', { err: new Error('token Bearer abc'), token: 'secret' })
  const [record] = records()
  assert.equal(record?.token, '[REDACTED]')
  assert.ok(!JSON.stringify(record).includes('abc'))
  assert.equal((record?.err as { name: string }).name, 'Error')
})

test('child loggers add fields', () => {
  const { logger, records } = setup()
  logger.child({ module: 'health' }).info('ok')
  assert.equal(records()[0]?.module, 'health')
})
