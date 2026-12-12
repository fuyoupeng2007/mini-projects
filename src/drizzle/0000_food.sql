CREATE TABLE posts (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  zone TEXT NOT NULL,
  location TEXT NOT NULL,
  price REAL NOT NULL CHECK(price >= 0 AND price <= 9999),
  description TEXT NOT NULL,
  author TEXT NOT NULL,
  color TEXT NOT NULL,
  tags TEXT NOT NULL,
  rating REAL NOT NULL CHECK(rating >= 1 AND rating <= 5),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX posts_by_date ON posts (created_at DESC);
--> statement-breakpoint
CREATE TABLE comments (
  id TEXT PRIMARY KEY NOT NULL,
  post_id TEXT NOT NULL,
  author TEXT NOT NULL,
  color TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX comments_by_post ON comments (post_id, created_at);
--> statement-breakpoint
CREATE TABLE reactions (
  visitor TEXT NOT NULL,
  post_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('liked', 'saved')),
  PRIMARY KEY (visitor, post_id, kind)
);
--> statement-breakpoint
CREATE INDEX reactions_for_counts ON reactions (kind, post_id);
--> statement-breakpoint
CREATE TABLE daily_votes (
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 2),
  PRIMARY KEY (day, visitor)
);
