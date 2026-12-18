import { useNavigate } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { translate } from "@notium/i18n";
import type { Locale, MessageKey } from "@notium/i18n";
import { I18nProvider, useLocale, useTranslation } from "@notium/i18n/react";
import type { Language, Preferences, ThemeMode } from "@notium/ipc";
import { completeOnboardingOptions, useMutation, useQueryClient } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@notium/ui/components/questionnaire";
import logo from "../../../../../public/notium-logo.png";
import { onboardingTransport } from "../../lib/transport";
import { getPalette, palettes } from "../preferences/palettes";
import {
  currentSystemTimeZone,
  resolveLocale,
  useSystemAppearance,
  useSystemLocale,
} from "../preferences/system";
import type { Appearance } from "../preferences/system";
import { PreviewChoice } from "./appearance-preview";

const languages: readonly Language[] = ["en", "es", "system"];
const appearances: readonly ThemeMode[] = ["light", "dark", "system"];
const appearanceLabels = {
  light: "onboarding.light",
  dark: "onboarding.dark",
  system: "onboarding.system",
} as const satisfies Record<ThemeMode, MessageKey>;
const languageLabels = {
  en: "onboarding.english",
  es: "onboarding.spanish",
  system: "onboarding.system",
} as const satisfies Record<Language, MessageKey>;
const steps = ["language", "appearance", "palette", "zone"];
const sampleDate = new Date("2026-06-15T15:30:00Z");
const customZoneValue = "custom";

function availableTimeZones(system: string, saved: string | null): string[] {
  const zones = new Set([
    "UTC",
    "America/Lima",
    system,
    ...(Intl.supportedValuesOf?.("timeZone") ?? []),
  ]);
  if (saved) zones.add(saved);
  return [...zones];
}

function sampleInZone(locale: Locale, timeZone: string): string | undefined {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: "long",
      timeStyle: "short",
    }).format(sampleDate);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
}

interface OnboardingFormProps {
  saved: Preferences;
}

export function OnboardingForm({ saved }: OnboardingFormProps) {
  const [language, setLanguage] = useState(saved.language);
  const systemLocale = useSystemLocale();

  return (
    <I18nProvider locale={resolveLocale(language, systemLocale)}>
      <SetupSteps saved={saved} language={language} setLanguage={setLanguage} />
    </I18nProvider>
  );
}

interface SetupStepsProps extends OnboardingFormProps {
  language: Language;
  setLanguage: (language: Language) => void;
}

function SetupSteps({ saved, language, setLanguage }: SetupStepsProps) {
  const t = useTranslation();
  const locale = useLocale();
  const systemLanguage = useSystemLocale();
  const systemAppearance = useSystemAppearance();
  const [theme, setTheme] = useState(saved.themeMode);
  const [palette, setPalette] = useState(saved.palette);
  const [zoneChoice, setZoneChoice] = useState(saved.timeZone ?? "");
  const [customZone, setCustomZone] = useState("");
  const [step, setStep] = useState("language");
  const [paletteAppearance, setPaletteAppearance] = useState<Appearance>();
  const [zones] = useState(() =>
    availableTimeZones(currentSystemTimeZone(), saved.timeZone ?? null),
  );
  const busy = useRef(false);
  const zoneId = useId();
  const customZoneId = useId();
  const navigate = useNavigate();
  const client = useQueryClient();
  const save = useMutation(completeOnboardingOptions(onboardingTransport, client));

  const activePalette = getPalette(palette);
  const effectiveAppearance = theme === "system" ? systemAppearance : theme;
  const previewAppearance = paletteAppearance ?? effectiveAppearance;
  const systemZone = currentSystemTimeZone();
  const isCustomZone = zoneChoice === customZoneValue;
  const timeZone = isCustomZone ? customZone.trim() : zoneChoice || null;
  const sample = sampleInZone(locale, timeZone ?? systemZone);
  const hasKnownPalette = palettes.some(({ id }) => id === palette);
  const stepIndex = steps.indexOf(step);
  const progress = t("onboarding.progress")
    .replace("{step}", String(stepIndex + 1))
    .replace("{total}", String(steps.length));

  function finish(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (step !== "zone" || busy.current || timeZone === "") return;
    busy.current = true;
    save.mutate(
      { language, themeMode: theme, timeZone, palette },
      {
        onSuccess: () => {
          void navigate({ to: "/", replace: true });
        },
        onSettled: () => {
          busy.current = false;
        },
      },
    );
  }

  return (
    <main
      lang={locale}
      className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center px-5 py-9 sm:px-10 sm:py-12"
    >
      <header className="mb-8 flex flex-col items-center gap-4 text-center">
        <img src={logo} alt="" width={56} height={56} className="size-14 rounded-2xl" />
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("onboarding.welcome")}
        </h1>
      </header>

      <Questionnaire
        item={step}
        onItemChange={setStep}
        onSubmit={finish}
        aria-busy={save.isPending}
      >
        <div className="mb-3 space-y-2">
          <p aria-live="polite" className="text-xs font-medium text-muted-foreground">
            {progress}
          </p>
          <progress
            value={stepIndex + 1}
            max={steps.length}
            aria-label={progress}
            className="onboarding-progress block h-1.5 w-full"
          />
        </div>

        <QuestionnaireItem name="language" required>
          <QuestionnaireTitle>{t("onboarding.languageTitle")}</QuestionnaireTitle>
          <QuestionnaireDescription>
            {t("onboarding.languageDescription")}
          </QuestionnaireDescription>
          <QuestionnaireChoices className="sm:grid-cols-3">
            {languages.map((value) => (
              <QuestionnaireChoice
                key={value}
                value={value}
                checked={language === value}
                onChange={() => setLanguage(value)}
              >
                {t(languageLabels[value])}
                {value === "system" && (
                  <span className="text-xs text-muted-foreground">
                    {translate(systemLanguage, languageLabels[systemLanguage])}
                  </span>
                )}
              </QuestionnaireChoice>
            ))}
          </QuestionnaireChoices>
          <QuestionnaireError>{t("onboarding.chooseAnswer")}</QuestionnaireError>
        </QuestionnaireItem>

        <QuestionnaireItem name="appearance" required>
          <QuestionnaireTitle>{t("onboarding.appearanceTitle")}</QuestionnaireTitle>
          <QuestionnaireDescription>
            {t("onboarding.appearanceDescription")}
          </QuestionnaireDescription>
          <QuestionnaireChoices className="sm:grid-cols-3">
            {appearances.map((value) => {
              const appearance = value === "system" ? systemAppearance : value;
              return (
                <PreviewChoice
                  key={value}
                  value={value}
                  checked={theme === value}
                  onChange={() => setTheme(value)}
                  appearance={appearance}
                  color={activePalette[appearance]}
                >
                  {t(appearanceLabels[value])}
                  {value === "system" && (
                    <span className="text-xs text-muted-foreground">
                      {t(appearanceLabels[appearance])}
                    </span>
                  )}
                </PreviewChoice>
              );
            })}
          </QuestionnaireChoices>
          <QuestionnaireError>{t("onboarding.chooseAnswer")}</QuestionnaireError>
        </QuestionnaireItem>

        <QuestionnaireItem name="palette" required={hasKnownPalette}>
          <QuestionnaireTitle>{t("onboarding.paletteTitle")}</QuestionnaireTitle>
          <QuestionnaireDescription>
            {t("onboarding.paletteDescription")}
          </QuestionnaireDescription>
          <fieldset className="flex gap-2">
            <legend className="mb-2 text-xs text-muted-foreground">
              {t("onboarding.previewMode")}
            </legend>
            {(["light", "dark"] as const).map((mode) => (
              <Button
                key={mode}
                type="button"
                size="sm"
                variant={previewAppearance === mode ? "default" : "outline"}
                aria-pressed={previewAppearance === mode}
                onClick={() => setPaletteAppearance(mode)}
              >
                {t(appearanceLabels[mode])}
              </Button>
            ))}
          </fieldset>
          <QuestionnaireChoices className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
            {palettes.map(({ id, label, ...colors }) => (
              <PreviewChoice
                key={id}
                value={id}
                checked={palette === id}
                onChange={() => setPalette(id)}
                appearance={previewAppearance}
                color={colors[previewAppearance]}
              >
                {t(label)}
              </PreviewChoice>
            ))}
          </QuestionnaireChoices>
          <QuestionnaireError>{t("onboarding.chooseAnswer")}</QuestionnaireError>
          {!hasKnownPalette && (
            <p className="text-sm text-muted-foreground">
              {t("onboarding.legacyPalette")}
            </p>
          )}
        </QuestionnaireItem>

        <QuestionnaireItem name="zone">
          <QuestionnaireTitle>{t("onboarding.zoneTitle")}</QuestionnaireTitle>
          <QuestionnaireDescription>
            {t("onboarding.zoneDescription")}
          </QuestionnaireDescription>
          <label htmlFor={zoneId} className="text-sm font-medium">
            {t("onboarding.zoneLabel")}
          </label>
          <select
            id={zoneId}
            value={zoneChoice}
            disabled={save.isPending}
            onChange={(event) => setZoneChoice(event.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">
              {t("onboarding.system")} · {systemZone}
            </option>
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
            <option value={customZoneValue}>{t("onboarding.customZone")}</option>
          </select>
          {isCustomZone && (
            <div className="grid gap-2">
              <label htmlFor={customZoneId} className="text-sm font-medium">
                {t("onboarding.customZone")}
              </label>
              <input
                id={customZoneId}
                value={customZone}
                onChange={(event) => setCustomZone(event.target.value)}
                placeholder="America/Lima"
                spellCheck={false}
                disabled={save.isPending}
                className="rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          )}
          <p className="rounded-lg bg-muted px-4 py-3 text-sm">
            {sample ? (
              <>
                {t("onboarding.dateExample")}{" "}
                <span className="font-medium">{sample}</span>
              </>
            ) : (
              t("onboarding.dateUnavailable")
            )}
          </p>
        </QuestionnaireItem>

        {save.isError && (
          <p role="alert" className="text-sm text-destructive">
            {t("onboarding.saveError")}
          </p>
        )}
        <QuestionnaireActions className="mt-4 border-t pt-4">
          <QuestionnairePrevious disabled={save.isPending}>
            {t("onboarding.back")}
          </QuestionnairePrevious>
          <QuestionnaireNext>{t("onboarding.next")}</QuestionnaireNext>
          <QuestionnaireSubmit disabled={save.isPending || timeZone === ""}>
            {t(save.isPending ? "onboarding.saving" : "onboarding.finish")}
          </QuestionnaireSubmit>
        </QuestionnaireActions>
      </Questionnaire>
    </main>
  );
}
