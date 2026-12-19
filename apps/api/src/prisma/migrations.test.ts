import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Static guards over the migration SQL. They need no database, so they run on
// every `pnpm test`. Behavior against a real database is covered by the
// integration harness.
const migrationsDir = join(__dirname, '..', '..', 'prisma', 'migrations');

const sql = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => readFileSync(join(migrationsDir, entry.name, 'migration.sql'), 'utf8'))
  .join('\n');

function tableColumns(): Map<string, string[]> {
  const tables = new Map<string, string[]>();
  for (const match of sql.matchAll(/CREATE TABLE "(\w+)" \(([\s\S]*?)\n\);/g)) {
    const [, name, body] = match;
    const columns = [...(body ?? '').matchAll(/^\s+"(\w+)"\s/gm)].map((column) => column[1] ?? '');
    tables.set(name ?? '', columns);
  }
  return tables;
}

function indexLeadingColumns(table: string): string[] {
  const pattern = new RegExp(`CREATE (?:UNIQUE )?INDEX "\\w+" ON "${table}"\\("(\\w+)"`, 'g');
  return [...sql.matchAll(pattern)].map((match) => match[1] ?? '');
}

describe('migrations', () => {
  const tables = tableColumns();

  it('creates the expected tables', () => {
    expect([...tables.keys()].sort()).toEqual([
      'goals',
      'meeting_participants',
      'meetings',
      'messages',
      'notes',
      'organization_invitations',
      'organizations',
      'users',
    ]);
  });

  it('puts organization_id on every tenant table', () => {
    for (const [table, columns] of tables) {
      if (table === 'organizations') continue;
      expect(columns, `${table} needs organization_id`).toContain('organization_id');
    }
  });

  it('indexes every foreign key column', () => {
    const foreignKeys = [
      ...sql.matchAll(/ALTER TABLE "(\w+)" ADD CONSTRAINT "\w+" FOREIGN KEY \("(\w+)"\)/g),
    ];
    expect(foreignKeys.length).toBeGreaterThan(0);

    for (const [, table, column] of foreignKeys) {
      expect(
        indexLeadingColumns(table ?? ''),
        `${table}.${column} needs an index starting with it`,
      ).toContain(column);
    }
  });

  it('keeps the join code unique and the invite identity check', () => {
    expect(sql).toContain('CREATE UNIQUE INDEX "meetings_join_code_key"');
    expect(sql).toContain('"meeting_participants_identity_check"');
    expect(sql).toContain('"messages_body_check"');
    expect(sql).toContain('"goals_title_check"');
    expect(sql).toContain('"goals_pair_check"');
  });

  it('indexes the history list: its sort expression and invitee emails', () => {
    expect(sql).toContain('"meetings_org_start_time_idx"');
    expect(sql).toContain('COALESCE("scheduled_at", "created_at")');
    expect(indexLeadingColumns('meeting_participants')).toContain('invite_email');
  });
});
