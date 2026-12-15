import { join, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { copySqlite } from './sqlite-copy.mjs'

// Local snapshot only. Off-host encryption/transfer and age alerts are launch gates.
try {
  const source = process.env.SQLITE_DATABASE_PATH
  const directory = process.env.BACKUP_DIRECTORY
  if (!source || !directory || !isAbsolute(source) || !isAbsolute(directory))
    throw new Error('Absolute paths required')
  const file = join(
    directory,
    `snapshot-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}.sqlite3`
  )
  console.log(JSON.stringify({ file, ...(await copySqlite(source, file)) }))
} catch {
  console.error('Local backup failed. Check paths, protected destination and disk space.')
  process.exitCode = 1
}
