//! Interface preferences for the local user: theme, language, time zone, and palette.
//!
//! Preferences live in a single database row that a migration creates with
//! defaults, so reading them never needs a first-run setup step.

use serde::{Deserialize, Serialize};
use specta::Type;
use turso::{Connection, params, transaction::Transaction};

/// How the interface chooses between light and dark colors.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ThemeMode {
    /// Always use light colors.
    Light,
    /// Always use dark colors.
    Dark,
    /// Follow the operating system appearance.
    #[default]
    System,
}

impl ThemeMode {
    fn as_str(self) -> &'static str {
        match self {
            Self::Light => "light",
            Self::Dark => "dark",
            Self::System => "system",
        }
    }

    fn parse(value: &str) -> turso::Result<Self> {
        match value {
            "light" => Ok(Self::Light),
            "dark" => Ok(Self::Dark),
            "system" => Ok(Self::System),
            other => Err(unexpected("theme mode", other)),
        }
    }
}

/// The interface language.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum Language {
    /// English.
    En,
    /// Spanish.
    Es,
    /// Follow the operating system language.
    #[default]
    System,
}

impl Language {
    fn as_str(self) -> &'static str {
        match self {
            Self::En => "en",
            Self::Es => "es",
            Self::System => "system",
        }
    }

    fn parse(value: &str) -> turso::Result<Self> {
        match value {
            "en" => Ok(Self::En),
            "es" => Ok(Self::Es),
            "system" => Ok(Self::System),
            other => Err(unexpected("language", other)),
        }
    }
}

/// The stored interface preferences.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Preferences {
    /// Light, dark, or system appearance.
    pub theme_mode: ThemeMode,
    /// Interface language.
    pub language: Language,
    /// Canonical IANA time zone name used to display UTC timestamps, or none
    /// to follow the operating system.
    pub time_zone: Option<String>,
    /// Identifier of the color palette the frontend applies.
    pub palette: String,
    /// ISO 8601 UTC time of the last update.
    pub updated_at: String,
    /// Whether the user has finished first-run setup.
    pub onboarding_completed: bool,
}

/// The complete set of preferences to store.
#[derive(Clone, Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PreferencesInput {
    /// Light, dark, or system appearance.
    pub theme_mode: ThemeMode,
    /// Interface language.
    pub language: Language,
    /// IANA time zone name such as `America/Lima`, or none to follow the
    /// operating system.
    pub time_zone: Option<String>,
    /// Palette identifier: lowercase ASCII letters, digits, and inner hyphens,
    /// at most 64 characters.
    pub palette: String,
}

/// A failure from a preferences operation.
#[derive(Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "detail", rename_all = "camelCase")]
pub enum PreferencesError {
    /// The time zone is not a known IANA time zone name.
    #[error("Unknown time zone: {0}")]
    InvalidTimeZone(String),
    /// The palette identifier is not a valid slug.
    #[error("Palette must be lowercase letters, digits, and inner hyphens")]
    InvalidPalette,
    /// Turso could not complete the operation.
    #[error("Database operation failed: {0}")]
    Database(String),
}

impl From<turso::Error> for PreferencesError {
    fn from(error: turso::Error) -> Self {
        Self::Database(error.to_string())
    }
}

type Result<T> = std::result::Result<T, PreferencesError>;

const MAX_PALETTE_LENGTH: usize = 64;

/// Reads the stored preferences.
///
/// # Errors
///
/// Returns an error if the preferences row is missing or storage fails.
pub async fn get(connection: &Connection) -> Result<Preferences> {
    let mut rows = connection
        .query(
            "SELECT theme_mode, language, time_zone, palette, updated_at, onboarding_completed
             FROM preferences WHERE id = 1",
            (),
        )
        .await?;
    let row = rows
        .next()
        .await?
        .ok_or_else(|| PreferencesError::Database("Preferences row is missing".to_owned()))?;
    Ok(Preferences {
        theme_mode: ThemeMode::parse(&row.get::<String>(0)?)?,
        language: Language::parse(&row.get::<String>(1)?)?,
        time_zone: row.get(2)?,
        palette: row.get(3)?,
        updated_at: row.get(4)?,
        onboarding_completed: row.get::<i64>(5)? != 0,
    })
}

/// Validates and stores every preference, then returns the stored values.
///
/// The time zone is stored with its canonical IANA spelling.
///
/// # Errors
///
/// Returns an error if the time zone or palette is invalid, leaving the stored
/// preferences unchanged, or if storage fails.
pub async fn update(
    transaction: &Transaction<'_>,
    input: &PreferencesInput,
) -> Result<Preferences> {
    store(transaction, input, false).await
}

/// Stores the chosen preferences and marks onboarding complete in the same transaction.
///
/// # Errors
/// Returns an error if validation or storage fails.
pub async fn complete_onboarding(
    transaction: &Transaction<'_>,
    input: &PreferencesInput,
) -> Result<Preferences> {
    store(transaction, input, true).await
}

async fn store(
    transaction: &Transaction<'_>,
    input: &PreferencesInput,
    complete: bool,
) -> Result<Preferences> {
    let time_zone = input
        .time_zone
        .as_deref()
        .map(canonical_time_zone)
        .transpose()?;
    let palette = validate_palette(&input.palette)?;
    transaction
        .execute(
            "UPDATE preferences
             SET theme_mode = ?1, language = ?2, time_zone = ?3, palette = ?4,
                 onboarding_completed = CASE WHEN ?5 THEN 1 ELSE onboarding_completed END,
                 updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = 1",
            params![
                input.theme_mode.as_str(),
                input.language.as_str(),
                time_zone.as_deref(),
                palette,
                i64::from(complete)
            ],
        )
        .await?;
    get(transaction).await
}

fn canonical_time_zone(name: &str) -> Result<String> {
    let invalid = || PreferencesError::InvalidTimeZone(name.to_owned());
    let time_zone = jiff::tz::db().get(name.trim()).map_err(|_| invalid())?;
    time_zone.iana_name().map(str::to_owned).ok_or_else(invalid)
}

fn validate_palette(palette: &str) -> Result<&str> {
    let valid = !palette.is_empty()
        && palette.len() <= MAX_PALETTE_LENGTH
        && !palette.starts_with('-')
        && !palette.ends_with('-')
        && palette
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-');
    if valid {
        Ok(palette)
    } else {
        Err(PreferencesError::InvalidPalette)
    }
}

fn unexpected(kind: &str, value: &str) -> turso::Error {
    turso::Error::Misuse(format!("Unexpected stored {kind}: {value}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonicalizes_known_time_zones() {
        assert_eq!(
            canonical_time_zone("america/lima").ok().as_deref(),
            Some("America/Lima")
        );
        assert!(matches!(
            canonical_time_zone("Mars/Olympus"),
            Err(PreferencesError::InvalidTimeZone(_))
        ));
        assert!(canonical_time_zone("").is_err());
    }

    #[test]
    fn accepts_only_palette_slugs() {
        for palette in ["default", "rose-pine", "mint2"] {
            assert!(validate_palette(palette).is_ok(), "{palette}");
        }
        for palette in [
            "",
            "Rose",
            "rose pine",
            "-rose",
            "rose-",
            "rosé",
            &"a".repeat(65),
        ] {
            assert!(validate_palette(palette).is_err(), "{palette}");
        }
    }
}
