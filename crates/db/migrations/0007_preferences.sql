-- Interface preferences for the local user. The table holds a single row.
CREATE TABLE preferences (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    theme_mode TEXT NOT NULL DEFAULT 'system' CHECK (theme_mode IN ('light', 'dark', 'system')),
    language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'es')),
    -- An IANA time zone name, or NULL to follow the operating system.
    time_zone TEXT,
    palette TEXT NOT NULL DEFAULT 'default',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO preferences (id) VALUES (1);
