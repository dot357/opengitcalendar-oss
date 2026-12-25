// @ts-check
// Deterministic egress guard (spec 01, spec 05 D10, SECURITY-REVIEW.md EGRESS-01/07).
// apps/cli: network only in src/net/. Processes only in two named files:
//   src/git/run.ts (git) and src/os/exec.ts (keychain tools, browser opener).
// packages/*: pure, neither network nor child_process. One exception: the SDK's
//   packages/sdk/src/data.ts makes its single request to /v1/sdk/:handle (OGC-8).
// All of these are open (MIT) code and may not import the proprietary apps.

const NODE_NETWORK = ['http', 'https', 'http2', 'net', 'tls', 'dgram', 'dns']
const NODE_PROCESS = ['child_process', 'worker_threads', 'cluster']
/** npm clients that would bypass the node: bans. */
const NPM_NETWORK = ['undici', 'node-fetch', 'axios', 'got', 'ws', 'ky']
/** Every specifier form: `http`, `node:http`, and the npm names. */
const NETWORK_MODULES = [...NODE_NETWORK, ...NODE_NETWORK.map((name) => `node:${name}`), ...NPM_NETWORK]
const PROCESS_MODULES = [...NODE_PROCESS, ...NODE_PROCESS.map((name) => `node:${name}`)]
const NETWORK_GLOBALS = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Request']
const GLOBAL_OBJECTS = ['globalThis', 'self', 'window', 'global']

/** Files that may start processes. Each is a thin wrapper; everything else gets it injected. */
const PROCESS_FILES = ['apps/cli/src/git/run.ts', 'apps/cli/src/os/exec.ts']

/** @param {string[]} names @param {string} message */
const banModules = (names, message) => names.map((name) => ({ name, message }))

/** @param {string} message */
const banGlobals = (message) => NETWORK_GLOBALS.map((name) => ({ name, message }))

/** `globalThis.fetch(...)` and friends, which no-restricted-globals does not see. @param {string} message */
const banGlobalProperties = (message) =>
  GLOBAL_OBJECTS.flatMap((object) => NETWORK_GLOBALS.map((property) => ({ object, property, message })))

/** Escapes a module name for a regex. @param {string} name */
const re = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Dynamic `import('x')` and `require('x')` of banned modules, and any dynamic
 * import with a non-literal specifier (it could be anything).
 * @param {string[]} names @param {string} message
 */
const banDynamic = (names, message) => {
  if (names.length === 0) return []
  const alternation = `^(${names.map(re).join('|')})$`
  return [
    { selector: `ImportExpression[source.type='Literal'][source.value=/${alternation}/]`, message },
    { selector: `CallExpression[callee.name='require'][arguments.0.type='Literal'][arguments.0.value=/${alternation}/]`, message },
    { selector: "ImportExpression[source.type!='Literal']", message: 'Dynamic import with a computed specifier is not allowed in open code (EGRESS-01/07).' },
    { selector: "MemberExpression[object.name='process'][property.name='binding']", message },
  ]
}

// Open (MIT) code must never depend on the proprietary apps (D6).
// Matches workspace names, paths through apps/api|web, and relative hops like ../../api from apps/cli.
const PROPRIETARY_IMPORT = String.raw`(^|/)apps/(api|web)(/|$)|^@opengitcalendar/(api|web)(/|$)|^(\.\./)+(api|web)(/|$)`
const BOUNDARY_MSG = 'Open packages (packages/*, apps/cli) must never import from the proprietary apps/api or apps/web.'

const NET_MSG = 'Network access is only allowed in apps/cli/src/net/ (privacy promise, EGRESS-01).'
const PROC_MSG = `Processes are only allowed in ${PROCESS_FILES.join(' and ')} (EGRESS-07).`
const PURE_MSG = 'packages/* are pure: no network, no processes.'
const SDK_NETWORK_FILE = 'packages/sdk/src/data.ts'
const TEST_MSG = 'CLI tests use injected fakes: no real network; processes only in test/git/fixture.ts.'

/**
 * @param {{ network: boolean, process: boolean, message?: string }} ban
 * @returns {import('eslint').Linter.RulesRecord}
 */
const rules = ({ network, process, message }) => {
  const netMsg = message ?? NET_MSG
  const procMsg = message ?? PROC_MSG
  return {
    'no-restricted-imports': [
      'error',
      {
        paths: [...(network ? banModules(NETWORK_MODULES, netMsg) : []), ...(process ? banModules(PROCESS_MODULES, procMsg) : [])],
        patterns: [{ regex: PROPRIETARY_IMPORT, message: BOUNDARY_MSG }],
      },
    ],
    'no-restricted-globals': ['error', ...(network ? banGlobals(netMsg) : [])],
    'no-restricted-properties': ['error', ...(network ? banGlobalProperties(netMsg) : [])],
    'no-restricted-syntax': [
      'error',
      ...banDynamic([...(network ? NETWORK_MODULES : []), ...(process ? PROCESS_MODULES : [])], network ? netMsg : procMsg),
    ],
  }
}

/** @type {import('eslint').Linter.Config[]} */
export const egressRules = [
  {
    files: ['packages/*/src/**/*.ts'],
    ignores: [SDK_NETWORK_FILE],
    rules: rules({ network: true, process: true, message: PURE_MSG }),
  },
  // The embed runs in a browser and loads one profile: fetch here only, never processes.
  {
    files: [SDK_NETWORK_FILE],
    rules: rules({ network: false, process: true, message: PURE_MSG }),
  },
  {
    files: ['apps/cli/src/**/*.ts'],
    ignores: ['apps/cli/src/net/**', ...PROCESS_FILES],
    rules: rules({ network: true, process: true }),
  },
  {
    files: ['apps/cli/src/net/**/*.ts'],
    rules: rules({ network: false, process: true }),
  },
  {
    files: PROCESS_FILES,
    rules: rules({ network: true, process: false }),
  },
  // Tests inject fake fetches and never use the real network. Only the fixture
  // builder may run git, to create throwaway repos.
  {
    files: ['apps/cli/test/**/*.ts'],
    ignores: ['apps/cli/test/git/fixture.ts'],
    rules: rules({ network: true, process: true, message: TEST_MSG }),
  },
  {
    files: ['apps/cli/test/git/fixture.ts'],
    rules: rules({ network: true, process: false, message: TEST_MSG }),
  },
]
