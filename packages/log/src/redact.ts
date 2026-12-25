/**
 * Removes secrets and personal data before anything is logged. Applied to every
 * field and error message the logger writes, so a call site cannot forget it.
 */
export const REDACTED = '[REDACTED]'

const SENSITIVE_KEY =
  /^(authorization|cookie|set-cookie|password|passwd|secret|token|access_?token|refresh_?token|id_?token|api_?key|client_?secret|code|state|email|e-mail|private_?key|session)$/i

const SECRET_PATTERNS: RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  /\bglpat-[A-Za-z0-9_-]{16,}\b/g,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  /([?&](?:token|access_token|code|state|key|sig|signature)=)[^&\s]+/gi,
]

const MAX_DEPTH = 6

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key)
}

export function redactString(text: string): string {
  return SECRET_PATTERNS.reduce(
    (out, pattern) => out.replace(pattern, (match, prefix?: string) => (typeof prefix === 'string' && match.startsWith(prefix) ? `${prefix}${REDACTED}` : REDACTED)),
    text,
  )
}

/** Deep copy with sensitive keys replaced and secret-looking strings masked. */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return redactString(value)
  if (value === null || typeof value !== 'object') return value
  if (depth >= MAX_DEPTH) return '[Truncated]'
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1))
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, isSensitiveKey(key) ? REDACTED : redact(item, depth + 1)]),
  )
}
