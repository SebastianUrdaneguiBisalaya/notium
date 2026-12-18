# Shared translations

The English dictionary defines `MessageKey`. The Spanish dictionary must satisfy
the same `Dictionary` type. Add every user-facing message to both dictionaries;
application code uses typed keys rather than maintaining translated strings.

The core entry exports `translate(locale, key)` and `systemLocale(languages)`.
It does not read browser globals or depend on desktop storage. System resolution
returns the first supported English/Spanish preference, falling back to English.

The `/react` entry exports `I18nProvider`, `useLocale` and `useTranslation`.
Each app resolves its own language preference and passes the resolved locale to
the provider. This keeps the same dictionaries reusable by desktop and web.
