import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { DataPaths, runInTransaction } from './database';

function findMigrationsDir(): string {
  const candidates = [
    path.join(__dirname, 'migrations'),
    path.join(process.cwd(), 'server', 'db', 'migrations'),
  ];
  const found = candidates.find((dir) => fs.existsSync(dir));
  if (!found) {
    throw new Error('Migrations directory not found');
  }
  return found;
}

function getMigrationFiles(migrationsDir: string): Array<{ version: number; name: string; fullPath: string }> {
  return fs
    .readdirSync(migrationsDir)
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort()
    .map((file) => {
      const version = Number(file.split('_')[0]);
      return {
        version,
        name: file,
        fullPath: path.join(migrationsDir, file),
      };
    });
}

export function runMigrations(db: DatabaseSync, paths: DataPaths): { applied: string[] } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations ORDER BY version ASC')
    .all() as Array<{ version: number }>;
  const appliedSet = new Set(appliedRows.map((row) => row.version));

  const migrationsDir = findMigrationsDir();
  const pending = getMigrationFiles(migrationsDir).filter(
    (m) => !appliedSet.has(m.version)
  );

  if (pending.length === 0) {
    return { applied: [] };
  }

  // Section 4: Take an automatic safe SQLite backup before applying migrations to an existing DB.
  if (appliedSet.size > 0 && fs.existsSync(paths.dbFile)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const preBackupPath = path.join(
      paths.preMigrationBackupDir,
      `pre-migration-${stamp}.db`
    );
    const escapedPath = preBackupPath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedPath}';`);
  }

  const appliedNames: string[] = [];
  for (const migration of pending) {
    const sql = fs.readFileSync(migration.fullPath, 'utf8');
    runInTransaction(db, () => {
      db.exec(sql);
      db.prepare(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
      ).run(migration.version, migration.name, new Date().toISOString());
    });
    appliedNames.push(migration.name);
  }

  return { applied: appliedNames };
}
