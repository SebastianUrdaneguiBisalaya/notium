CREATE TABLE preferences_next (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    theme_mode TEXT NOT NULL DEFAULT 'system' CHECK (theme_mode IN ('light', 'dark', 'system')),
    language TEXT NOT NULL DEFAULT 'system' CHECK (language IN ('en', 'es', 'system')),
    time_zone TEXT,
    palette TEXT NOT NULL DEFAULT 'default',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    onboarding_completed INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_completed IN (0, 1))
);

INSERT INTO preferences_next (id, theme_mode, language, time_zone, palette, updated_at)
SELECT id, theme_mode, language, time_zone, palette, updated_at FROM preferences;

DROP TABLE preferences;
ALTER TABLE preferences_next RENAME TO preferences;
