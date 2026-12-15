import assert from 'node:assert/strict'
import { test } from '@japa/runner'
import { mkdtemp, rm, chmod, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import app from '@adonisjs/core/services/app'

const require = createRequire(import.meta.url)
const Database = require('better-sqlite3')
function command(mode: string, source: string, destination: string) {
  return spawnSync(
    process.execPath,
    [app.makePath('deploy/sqlite-copy.mjs'), mode, source, destination],
    { encoding: 'utf8' }
  )
}

test('online WAL snapshot restores records, rejects overwrite and has private permissions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lourenco-backup-test-'))
  const source = join(root, 'source.sqlite3')
  const backup = join(root, 'backup.sqlite3')
  const restored = join(root, 'restored.sqlite3')
  const db = new Database(source)
  try {
    db.pragma('journal_mode = WAL')
    db.exec('CREATE TABLE records (id INTEGER PRIMARY KEY, value TEXT)')
    db.prepare('INSERT INTO records VALUES (?, ?)').run(1, 'synthetic')
    assert.equal(command('backup', source, backup).status, 0)
    const metadata = await stat(backup)
    assert.equal(metadata.mode & 0o777, 0o600)
    db.exec("INSERT INTO records VALUES (2, 'later')")
    assert.equal(command('restore', backup, restored).status, 0)
    const snapshot = new Database(restored, { readonly: true })
    try {
      assert.deepEqual(snapshot.prepare('SELECT * FROM records').all(), [
        { id: 1, value: 'synthetic' },
      ])
    } finally {
      snapshot.close()
    }
    assert.notEqual(command('restore', backup, source).status, 0)
    assert.equal(db.prepare('SELECT COUNT(*) AS total FROM records').get().total, 2)
    assert.notEqual(command('backup', source, backup).status, 0)
    assert.notEqual(command('backup', 'relative.sqlite3', join(root, 'new.sqlite3')).status, 0)
  } finally {
    db.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('backup refuses an unsafe destination directory and missing source', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lourenco-backup-test-'))
  try {
    const source = join(root, 'source.sqlite3')
    const db = new Database(source)
    db.exec('CREATE TABLE records (id INTEGER)')
    db.close()
    await chmod(root, 0o777)
    assert.notEqual(command('backup', source, join(root, 'snapshot.sqlite3')).status, 0)
    await chmod(root, 0o700)
    assert.notEqual(
      command('backup', join(root, 'absent.sqlite3'), join(root, 'snapshot.sqlite3')).status,
      0
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
