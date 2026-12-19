CREATE TABLE campus_dish_visits (
  dish_id TEXT NOT NULL,
  visitor TEXT NOT NULL,
  day INTEGER NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (dish_id, visitor, day)
);

CREATE TABLE campus_dish_saves (
  dish_id TEXT NOT NULL,
  visitor TEXT NOT NULL,
  saved_at INTEGER,
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (dish_id, visitor)
);

CREATE TABLE campus_dish_reviews (
  dish_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES campus_accounts (id),
  verdict TEXT NOT NULL CHECK(verdict IN ('yes', 'maybe', 'no')),
  body TEXT NOT NULL,
  photo BLOB,
  photo_type TEXT,
  photo_id TEXT UNIQUE,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (dish_id, account_id)
);

CREATE TABLE campus_menu_reports (
  id TEXT PRIMARY KEY NOT NULL,
  dish_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES campus_accounts (id),
  kind TEXT NOT NULL CHECK(kind IN ('price', 'window', 'unseen')),
  price REAL CHECK(price >= 0 AND price <= 9999),
  unit TEXT NOT NULL,
  floor TEXT NOT NULL,
  window_name TEXT NOT NULL,
  body TEXT NOT NULL,
  photo BLOB,
  photo_type TEXT,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
  verified_at INTEGER
);

CREATE INDEX campus_menu_reports_by_dish ON campus_menu_reports (dish_id, kind, status, created_at DESC);
