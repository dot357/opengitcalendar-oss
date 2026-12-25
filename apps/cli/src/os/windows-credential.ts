import { exec as defaultExec, type Exec } from './exec.ts'
import { KeychainError, check, type SecretStore } from './secret-store.ts'

/**
 * Windows Credential Manager (generic credentials, current user, this machine)
 * through PowerShell and the advapi32 Cred* API. Windows has no built-in
 * command that reads a generic credential back, so a tiny C# shim is compiled
 * by Add-Type on each call. The script goes in as -EncodedCommand, the target
 * name in an env var and the secret on stdin; the secret is never in argv.
 */
const SHIM = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class OgcCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWriteW(ref CREDENTIAL c, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredReadW(string target, int type, int flags, out IntPtr c);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr p);
  public static void Write(string target, string secret) {
    byte[] blob = Encoding.UTF8.GetBytes(secret);
    IntPtr p = Marshal.AllocHGlobal(blob.Length);
    try {
      Marshal.Copy(blob, 0, p, blob.Length);
      CREDENTIAL c = new CREDENTIAL { Type = 1, TargetName = target, CredentialBlobSize = blob.Length, CredentialBlob = p, Persist = 2, UserName = "opengitcalendar" };
      if (!CredWriteW(ref c, 0)) throw new Exception("write " + Marshal.GetLastWin32Error());
    } finally { Marshal.FreeHGlobal(p); }
  }
  public static string Read(string target) {
    IntPtr p;
    if (!CredReadW(target, 1, 0, out p)) return null;
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      byte[] blob = new byte[c.CredentialBlobSize];
      Marshal.Copy(c.CredentialBlob, blob, 0, blob.Length);
      return Encoding.UTF8.GetString(blob);
    } finally { CredFree(p); }
  }
  public static void Delete(string target) { CredDeleteW(target, 1, 0); }
}
'@
`

const SCRIPTS = {
  get: `${SHIM}$s = [OgcCred]::Read($env:OGC_CRED_TARGET); if ($null -eq $s) { exit 3 }; [Console]::Out.Write($s)`,
  set: `${SHIM}[OgcCred]::Write($env:OGC_CRED_TARGET, [Console]::In.ReadToEnd())`,
  delete: `${SHIM}[OgcCred]::Delete($env:OGC_CRED_TARGET)`,
}

export const credentialTarget = (service: string, account: string): string => `${service}:${account}`

/**
 * `wsl`: the CLI runs inside WSL and reaches the same Windows Credential
 * Manager through WSL interop. Linux env vars cross to Windows programs only
 * when listed in WSLENV, so the target name is added there; the secret still
 * goes on stdin, never in argv or env.
 */
export function windowsCredentialManager(service: string, exec: Exec = defaultExec, options: { wsl?: boolean } = {}): SecretStore {
  const wsl = options.wsl === true
  return {
    async get(account) {
      check(account)
      const result = await run(exec, service, 'get', account, undefined, wsl)
      if (result.code === 3) return undefined
      if (result.code !== 0) throw new KeychainError(`credential read failed (code ${result.code})`)
      return result.stdout.replace(/\r?\n$/, '')
    },
    async set(account, secret) {
      check(account, secret)
      const result = await run(exec, service, 'set', account, secret, wsl)
      if (result.code !== 0) throw new KeychainError(`credential write failed (code ${result.code})`)
    },
    async delete(account) {
      check(account)
      await run(exec, service, 'delete', account, undefined, wsl)
    },
  }
}

async function run(exec: Exec, service: string, op: keyof typeof SCRIPTS, account: string, secret: string | undefined, wsl: boolean) {
  const env: NodeJS.ProcessEnv = { ...process.env, OGC_CRED_TARGET: credentialTarget(service, account) }
  if (wsl) env.WSLENV = ['OGC_CRED_TARGET', ...(process.env.WSLENV ?? '').split(':').filter((v) => v !== '' && v !== 'OGC_CRED_TARGET')].join(':')
  try {
    return await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encode(SCRIPTS[op])], {
      env,
      ...(secret === undefined ? {} : { input: secret }),
    })
  } catch {
    throw new KeychainError('the Windows credential store could not be reached (powershell.exe)')
  }
}

/** -EncodedCommand takes base64 of UTF-16LE: no quoting issues, and still no secret in argv. */
function encode(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64')
}
