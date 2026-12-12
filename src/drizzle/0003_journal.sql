CREATE TABLE campus_meal_log (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES campus_accounts (id),
  food_key TEXT NOT NULL,
  dish_id TEXT,
  dish_name TEXT NOT NULL,
  hall_id TEXT,
  place TEXT NOT NULL,
  category TEXT NOT NULL,
  meal_date TEXT NOT NULL,
  meal_slot TEXT NOT NULL CHECK(meal_slot IN ('breakfast','lunch','dinner','late')),
  created_at INTEGER NOT NULL,
  UNIQUE(account_id, meal_date, meal_slot, food_key)
);

CREATE INDEX campus_meal_log_by_account_date ON campus_meal_log (account_id, meal_date DESC, created_at DESC);

CREATE TABLE campus_dish_discoveries (
  account_id TEXT NOT NULL REFERENCES campus_accounts (id),
  dish_id TEXT NOT NULL,
  dish_name TEXT NOT NULL,
  hall_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, dish_id)
);
