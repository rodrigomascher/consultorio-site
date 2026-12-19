-- Esquema do banco (Cloudflare D1). Pode ser executado mais de uma vez sem problema.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  pw_salt TEXT NOT NULL,
  pw_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- Textos e configurações editáveis (chave/valor)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Fotos (guardadas no próprio banco, em base64; o painel reduz cada foto antes de enviar)
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  alt TEXT NOT NULL DEFAULT '',
  section TEXT NOT NULL DEFAULT 'galeria',   -- principal | sobre | galeria | blog
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  cover_photo_id INTEGER REFERENCES photos(id) ON DELETE SET NULL,
  published INTEGER NOT NULL DEFAULT 0,
  published_at INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,          -- AAAA-MM-DD
  time TEXT NOT NULL,          -- HH:MM
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pendente',  -- pendente | confirmado | cancelado | concluido
  created_at INTEGER NOT NULL
);
-- Impede dois agendamentos ativos no mesmo horário
CREATE UNIQUE INDEX IF NOT EXISTS uq_appt_active
  ON appointments(date, time) WHERE status IN ('pendente', 'confirmado');

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Limite de tentativas (login e formulários públicos)
CREATE TABLE IF NOT EXISTS hits (
  ip TEXT NOT NULL,
  kind TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hits ON hits(ip, kind, ts);
