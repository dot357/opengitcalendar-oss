/**
 * Base class for errors the CLI raises on purpose. Their messages are written by
 * us and never contain repo names, paths, commit text, emails or tokens, so they
 * are safe to show. Any other error is shown by name only (EGRESS-04) unless the
 * user opts into OGC_DEBUG=1 on their own machine.
 */
export class CliError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'CliError'
  }
}
