import { exec as defaultExec, type Exec } from './exec.ts'

/** Opens an http(s) URL in the default browser, without a shell (no `cmd /c start`, which parses `&`). */
export function openUrlCommand(url: string, platform: NodeJS.Platform): [string, string[]] {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('only http(s) links can be opened')
  if (platform === 'darwin') return ['open', [parsed.href]]
  if (platform === 'win32') return ['rundll32.exe', ['url.dll,FileProtocolHandler', parsed.href]]
  return ['xdg-open', [parsed.href]]
}

export async function openUrl(url: string, platform: NodeJS.Platform = process.platform, exec: Exec = defaultExec): Promise<void> {
  const [file, args] = openUrlCommand(url, platform)
  const result = await exec(file, args)
  if (result.code !== 0) throw new Error('browser could not be opened')
}
