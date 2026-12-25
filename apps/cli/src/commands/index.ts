import { discover } from './discover.ts'
import { help } from './help.ts'
import { login, logout } from './login.ts'
import { profile } from './profile.ts'
import { schedule } from './schedule.ts'
import { setup } from './setup.ts'
import { source } from './source.ts'
import { status } from './status.ts'
import { sync } from './sync.ts'
import type { Command } from './types.ts'
import { version } from './version.ts'

export const commands: Record<string, Command> = { help, version, setup, login, logout, source, discover, sync, status, profile, schedule }
