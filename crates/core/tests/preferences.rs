use std::error::Error;

use notium_core::{
    initialize,
    preferences::{self, Language, PreferencesError, PreferencesInput, ThemeMode},
};

#[test]
fn new_databases_start_with_default_preferences() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let stored = preferences::get(&database).await?;
            assert_eq!(stored.theme_mode, ThemeMode::System);
            assert_eq!(stored.language, Language::System);
            assert!(!stored.onboarding_completed);
            assert_eq!(stored.time_zone, None);
            assert_eq!(stored.palette, "default");
            assert!(stored.updated_at.ends_with('Z'));
            Ok(())
        })
}

#[test]
fn updates_persist_across_reopening() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let updated = preferences::update(
                &database,
                &PreferencesInput {
                    theme_mode: ThemeMode::Dark,
                    language: Language::Es,
                    time_zone: Some(" america/lima ".to_owned()),
                    palette: "rose-pine".to_owned(),
                },
            )
            .await?;
            assert_eq!(updated.time_zone.as_deref(), Some("America/Lima"));
            drop(database);

            let database = initialize(directory.path()).await?;
            let stored = preferences::get(&database).await?;
            assert_eq!(stored, updated);
            assert_eq!(stored.theme_mode, ThemeMode::Dark);
            assert_eq!(stored.language, Language::Es);
            assert_eq!(stored.palette, "rose-pine");

            let reset = preferences::update(
                &database,
                &PreferencesInput {
                    theme_mode: ThemeMode::Light,
                    language: Language::En,
                    time_zone: None,
                    palette: "default".to_owned(),
                },
            )
            .await?;
            assert_eq!(reset.theme_mode, ThemeMode::Light);
            assert_eq!(reset.time_zone, None);
            Ok(())
        })
}

#[test]
fn invalid_values_leave_preferences_unchanged() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let before = preferences::get(&database).await?;
            let input = |time_zone: &str, palette: &str| PreferencesInput {
                theme_mode: ThemeMode::Dark,
                language: Language::Es,
                time_zone: Some(time_zone.to_owned()),
                palette: palette.to_owned(),
            };

            assert!(matches!(
                preferences::update(&database, &input("Mars/Olympus", "mint")).await,
                Err(PreferencesError::InvalidTimeZone(zone)) if zone == "Mars/Olympus"
            ));
            assert!(matches!(
                preferences::update(&database, &input("Europe/Madrid", "Not A Slug")).await,
                Err(PreferencesError::InvalidPalette)
            ));
            assert_eq!(preferences::get(&database).await?, before);
            Ok(())
        })
}

#[test]
fn completing_onboarding_validates_and_persists_atomically() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(directory.path()).await?;
            let before = preferences::get(&database).await?;
            let mut input = PreferencesInput {
                theme_mode: ThemeMode::Dark,
                language: Language::System,
                time_zone: Some("Invalid/Zone".to_owned()),
                palette: "lavender".to_owned(),
            };

            assert!(
                preferences::complete_onboarding(&database, &input)
                    .await
                    .is_err()
            );
            assert_eq!(preferences::get(&database).await?, before);

            input.time_zone = None;
            let saved = preferences::complete_onboarding(&database, &input).await?;
            assert!(saved.onboarding_completed);
            assert_eq!(saved.theme_mode, ThemeMode::Dark);
            assert_eq!(saved.language, Language::System);
            assert_eq!(saved.palette, "lavender");
            assert_eq!(saved.time_zone, None);
            drop(database);

            let database = initialize(directory.path()).await?;
            assert_eq!(preferences::get(&database).await?, saved);
            assert!(
                preferences::update(&database, &input)
                    .await?
                    .onboarding_completed
            );
            Ok(())
        })
}
