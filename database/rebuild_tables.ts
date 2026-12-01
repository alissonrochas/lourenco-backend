import type { QueryClientContract, TransactionClientContract } from '@adonisjs/lucid/types/database'

export type Change = { table: string; from: string; to: string }

// SQLite cannot alter a CHECK. Rebuild from the stored definition, so every other
// column, constraint, foreign key, index and trigger stays exactly as it was.
async function rebuild(trx: TransactionClientContract, { table, from, to }: Change) {
  const objects = await trx
    .from('sqlite_master')
    .where('tbl_name', table)
    .whereNotNull('sql')
    .select('type', 'sql')
  const definition = String(objects.find((item) => item.type === 'table')?.sql).replace(
    /\r\n/g,
    '\n'
  )
  const temporary = `${table}_rebuild`
  const header = new RegExp(`^CREATE TABLE [\`"]?${table}[\`"]?`)
  if (!header.test(definition) || definition.split(from).length !== 2)
    throw new Error(`Unexpected definition for ${table}; nothing was changed.`)

  // Keep AUTOINCREMENT from reusing the ids of deleted rows.
  const sequence = await trx.from('sqlite_sequence').where('name', table).first()
  await trx.rawQuery(
    definition.replace(header, () => `CREATE TABLE \`${temporary}\``).replace(from, () => to)
  )
  // Rows the target rules reject abort here and roll everything back.
  await trx.rawQuery(`INSERT INTO ${temporary} SELECT * FROM ${table}`)
  await trx.rawQuery(`DROP TABLE ${table}`)
  await trx.rawQuery(`ALTER TABLE ${temporary} RENAME TO ${table}`)
  for (const item of objects) if (item.type !== 'table') await trx.rawQuery(item.sql)
  if (sequence) {
    await trx.from('sqlite_sequence').where('name', table).delete()
    await trx.table('sqlite_sequence').insert({ name: table, seq: sequence.seq })
  }
}

export async function apply(
  db: QueryClientContract,
  list: Change[],
  after?: (trx: TransactionClientContract) => Promise<void>
) {
  const [{ foreign_keys: enforced }] = await db.rawQuery('PRAGMA foreign_keys')
  // Dropping a parent table trips RESTRICT, and this PRAGMA is ignored inside a
  // transaction. That is why Lucid's own transaction is disabled below.
  await db.rawQuery('PRAGMA foreign_keys = OFF')
  try {
    await db.transaction(async (trx) => {
      for (const change of list) await rebuild(trx, change)
      if (after) await after(trx)
      const broken = await trx.rawQuery('PRAGMA foreign_key_check')
      if (broken.length > 0) throw new Error('Foreign key check failed; nothing was changed.')
    })
  } finally {
    if (enforced) await db.rawQuery('PRAGMA foreign_keys = ON')
  }
}
