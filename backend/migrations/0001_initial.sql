-- A família tem somente dois espaços de dispositivo.
CREATE TABLE IF NOT EXISTS devices (
  slot INTEGER PRIMARY KEY CHECK (slot IN (1,2)),
  token_hash TEXT UNIQUE,
  enrollment_hash TEXT UNIQUE,
  enrollment_expires INTEGER,
  linked_at INTEGER
);
INSERT OR IGNORE INTO devices(slot) VALUES(1),(2);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  singleton INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK(singleton = 1),
  host_slot INTEGER NOT NULL CHECK(host_slot IN (1,2)),
  host_name TEXT NOT NULL,
  host_seen INTEGER NOT NULL,
  guest_slot INTEGER CHECK(guest_slot IN (1,2)),
  guest_name TEXT,
  guest_seen INTEGER,
  invite_hash TEXT NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  sender INTEGER NOT NULL CHECK(sender IN (1,2)),
  kind TEXT NOT NULL CHECK(kind IN ('message','signal')),
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_room_id ON events(room_id,id);
CREATE INDEX IF NOT EXISTS events_room_sender_time ON events(room_id,sender,created_at);
-- Limites de uso. Identificadores são hashes; janelas expiram.
CREATE TABLE IF NOT EXISTS rate_limits (
  k TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_expiration ON rate_limits(expires);
