CREATE TABLE campus_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT UNIQUE NOT NULL,
  salt BLOB NOT NULL,
  password_hash BLOB NOT NULL
);
--> statement-breakpoint
CREATE TABLE campus_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES campus_accounts (id),
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX campus_sessions_by_expiry ON campus_sessions (expires_at);
--> statement-breakpoint
CREATE TABLE campus_posts (
  id TEXT PRIMARY KEY NOT NULL,
  hall_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES campus_accounts (id),
  kind TEXT NOT NULL CHECK(kind IN ('note', 'review')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  dish_name TEXT NOT NULL,
  photo BLOB,
  photo_type TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX campus_posts_by_hall ON campus_posts (hall_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE campus_menu_photos (
  id TEXT PRIMARY KEY NOT NULL,
  body BLOB NOT NULL,
  media_type TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE campus_menu_entries (
  hall_id TEXT NOT NULL,
  photo_id TEXT NOT NULL REFERENCES campus_menu_photos (id),
  entry_key TEXT NOT NULL,
  dish_name TEXT NOT NULL,
  floor TEXT NOT NULL,
  window_name TEXT NOT NULL,
  meal TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  price REAL CHECK(price >= 0 AND price <= 9999),
  source TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  photo_region TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft', 'verified')),
  PRIMARY KEY (hall_id, photo_id, entry_key)
);
--> statement-breakpoint
CREATE INDEX campus_menu_entries_by_hall ON campus_menu_entries (hall_id, status, captured_at DESC);
--> statement-breakpoint
CREATE INDEX campus_menu_entries_by_photo ON campus_menu_entries (photo_id, status);
