-- Atualização aditiva: conserva a migração V2, sem remover tabelas.
CREATE TABLE IF NOT EXISTS v3_profiles (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  nickname_key TEXT UNIQUE NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  token_hash TEXT UNIQUE,
  public_key TEXT,
  linked_at INTEGER,
  last_seen INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v3_requests (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES v3_profiles(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  public_key TEXT NOT NULL,
  check_code TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected'))
);
CREATE INDEX IF NOT EXISTS v3_requests_profile ON v3_requests(profile_id,state,expires);
CREATE TABLE IF NOT EXISTS v3_admin_sessions (
  token_hash TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v3_rooms (
  id TEXT PRIMARY KEY,
  pair_key TEXT UNIQUE NOT NULL,
  from_id TEXT NOT NULL REFERENCES v3_profiles(id),
  to_id TEXT NOT NULL REFERENCES v3_profiles(id),
  invite_kind TEXT NOT NULL CHECK(invite_kind IN ('chat','video')),
  status TEXT NOT NULL CHECK(status IN ('pending','open')),
  created_at INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS v3_rooms_from ON v3_rooms(from_id,expires);
CREATE INDEX IF NOT EXISTS v3_rooms_to ON v3_rooms(to_id,expires);
CREATE TABLE IF NOT EXISTS v3_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES v3_rooms(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES v3_profiles(id),
  kind TEXT NOT NULL CHECK(kind IN ('message','signal')),
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS v3_events_room_id ON v3_events(room_id,id);
CREATE INDEX IF NOT EXISTS v3_events_room_kind ON v3_events(room_id,kind,id);
CREATE INDEX IF NOT EXISTS v3_events_sender_time ON v3_events(sender_id,created_at);
CREATE TABLE IF NOT EXISTS v3_reads (
  room_id TEXT NOT NULL REFERENCES v3_rooms(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES v3_profiles(id),
  last_id INTEGER NOT NULL,
  PRIMARY KEY(room_id,profile_id)
);
CREATE TABLE IF NOT EXISTS v3_push (
  profile_id TEXT PRIMARY KEY REFERENCES v3_profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS v3_rate (
  k TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS v3_rate_expires ON v3_rate(expires);
