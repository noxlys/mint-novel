'use strict';

const db = require('./db');
const { tables } = require('./reader-schema');

async function migrate() {
  const [role, ...extra] = process.argv.slice(2);
  if (extra.length || (role !== undefined && !/^[a-z_][a-z0-9_]{0,62}$/.test(role))) {
    throw new Error('Usage: node migrate.js [application_role]');
  }
  await db.initSchema();
  if (role) {
    const user = await db.get('SELECT rolsuper, rolbypassrls, rolname = current_user AS owner FROM pg_roles WHERE rolname = ?', [role]);
    if (!user || user.owner || user.rolsuper || user.rolbypassrls) throw new Error('Supply a separate non-privileged application role');
    // SELECT ... FOR UPDATE on readers requires an UPDATE privilege. The
    // application has no right to change books, articles, dictionary or meta.
    await db.transaction((client) => client.query(`
      GRANT SELECT ON books, articles, cards, packages, article_cards, dict, meta TO "${role}";
      GRANT SELECT, INSERT, DELETE, UPDATE(created_at) ON readers TO "${role}";
      GRANT SELECT, INSERT, UPDATE, DELETE ON reader_devices, reader_pairings, ${tables.join(', ')} TO "${role}";
      GRANT USAGE ON SEQUENCE readers_id_seq, notes_id_seq, star_words_id_seq, collect_words_id_seq,
        read_plans_id_seq TO "${role}";
    `));
  }
  console.log('Reader schema ready; ' + tables.length + ' tables protected by row security');
}

migrate().catch((error) => {
  console.error('Migration failed:', error.code || error.message);
  process.exitCode = 1;
}).finally(() => db.close());
