import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Cada entrada es una migración; nunca se editan las ya publicadas, se añaden nuevas. */
const MIGRATIONS = [
  `
  CREATE TABLE rooms (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    host_id TEXT NOT NULL,
    phase TEXT NOT NULL CHECK (phase IN ('lobby','voting','results','finished')),
    paused INTEGER NOT NULL DEFAULT 0,
    settings TEXT NOT NULL,
    current_round INTEGER NOT NULL DEFAULT 0,
    deadline INTEGER,
    remaining_ms INTEGER,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE players (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    nickname TEXT NOT NULL,
    nickname_key TEXT NOT NULL,
    avatar INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('active','left','kicked')),
    joined_at INTEGER NOT NULL,
    UNIQUE (room_id, nickname_key)
  );
  CREATE TABLE questions (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    text_key TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (room_id, text_key)
  );
  CREATE TABLE rounds (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    question_id TEXT NOT NULL UNIQUE REFERENCES questions(id) ON DELETE CASCADE,
    result TEXT,
    UNIQUE (room_id, position)
  );
  CREATE TABLE votes (
    round_id TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
    voter_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (round_id, voter_id)
  );
  `,
  `
  ALTER TABLE players ADD COLUMN power TEXT;
  ALTER TABLE players ADD COLUMN power_used INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE players ADD COLUMN drinks INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE rooms ADD COLUMN fx TEXT;
  `,
  `
  CREATE TABLE powers (
    id TEXT PRIMARY KEY,
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('ready','used','robbed','missed'))
  );
  CREATE INDEX powers_by_player ON powers(player_id);
  `,
];

export function openDatabase(file: string): DatabaseSync {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');

  const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  MIGRATIONS.slice(user_version).forEach((sql, i) => {
    db.exec(`BEGIN; ${sql}; PRAGMA user_version = ${user_version + i + 1}; COMMIT;`);
  });
  return db;
}
