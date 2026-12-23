-- The waitlist's only table: an email address and when it joined.
CREATE TABLE IF NOT EXISTS waitlist (email TEXT PRIMARY KEY, at TEXT NOT NULL) WITHOUT ROWID;
