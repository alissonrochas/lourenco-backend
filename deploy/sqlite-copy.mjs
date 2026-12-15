import Database from 'better-sqlite3'
import { createReadStream } from 'node:fs'
import { isAbsolute, dirname } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { open, unlink, link, stat, realpath, chmod } from 'node:fs/promises'

/** Online SQLite backup API; restore creates a NEW file, never overwrites a live DB. */
export async function copySqlite(source, destination) {
  if (!isAbsolute(source) || !isAbsolute(destination)) throw new Error('Use absolute paths')
  const original = await realpath(source)
  const directory = await realpath(dirname(destination))
  if ((await stat(directory)).mode & 0o022)
    throw new Error('Destination directory must not be group/world writable')
  const temporary = `${destination}.partial-${randomUUID()}`
  let allocated = false
  let db
  try {
    const file = await open(temporary, 'wx', 0o600)
    allocated = true
    await file.close()
    db = new Database(original, { readonly: true, fileMustExist: true })
    await db.backup(temporary)
    const check = new Database(temporary, { readonly: true, fileMustExist: true })
    try {
      if (
        check.pragma('integrity_check', { simple: true }) !== 'ok' ||
        check.pragma('foreign_key_check').length
      )
        throw new Error('Snapshot failed integrity checks')
    } finally {
      check.close()
    }
    await chmod(temporary, 0o600)
    const saved = await open(temporary, 'r')
    try {
      await saved.sync()
    } finally {
      await saved.close()
    }
    // link is atomic and fails on EEXIST, including symlinks. No overwrite race.
    await link(temporary, destination)
    const folder = await open(directory, 'r')
    try {
      await folder.sync()
    } finally {
      await folder.close()
    }
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(destination)) hash.update(chunk)
    return { sha256: hash.digest('hex') }
  } finally {
    db?.close()
    if (allocated) await unlink(temporary).catch(() => {})
  }
}

if (
  process.argv[1] &&
  (await realpath(process.argv[1])) === (await realpath(new URL(import.meta.url)))
) {
  const [mode, source, destination, ...extra] = process.argv.slice(2)
  if (!['backup', 'restore'].includes(mode) || !source || !destination || extra.length) {
    console.error(
      'Usage: node deploy/sqlite-copy.mjs backup|restore /absolute/source /absolute/NEW-destination'
    )
    process.exitCode = 1
  } else {
    try {
      console.log(JSON.stringify({ mode, ...(await copySqlite(source, destination)) }))
    } catch {
      console.error('SQLite copy refused or failed; destination must be new and paths protected.')
      process.exitCode = 1
    }
  }
}
