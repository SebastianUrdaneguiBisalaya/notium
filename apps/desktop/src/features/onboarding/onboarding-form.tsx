import { useNavigate } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, KeyboardEvent } from "react";
import { translate } from "@notium/i18n";
import type { Locale, MessageKey } from "@notium/i18n";
import { I18nProvider, useLocale, useTranslation } from "@notium/i18n/react";
import type { Language, Preferences, ThemeMode } from "@notium/ipc";
import { completeOnboardingOptions, useMutation, useQueryClient } from "@notium/query";
import { Button } from "@notium/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@notium/ui/components/card";
import { Input } from "@notium/ui/components/input";
import { Progress, ProgressLabel } from "@notium/ui/components/progress";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@notium/ui/components/select";
import { Skeleton } from "@notium/ui/components/skeleton";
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
const systemZoneValue = "system";

function keepSelectArrowKeys(event: KeyboardEvent): void {
  // Questionnaire uses horizontal arrows to move between steps.
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") event.stopPropagation();
}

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
  const [zoneChoice, setZoneChoice] = useState(saved.timeZone ?? systemZoneValue);
  const [customZone, setCustomZone] = useState("");
  const [step, setStep] = useState("language");
  const contentRef = useRef<HTMLDivElement>(null);
  const [firstStepHeight, setFirstStepHeight] = useState<number | null>(null);
  const [paletteAppearance, setPaletteAppearance] = useState<Appearance>();
  const [zones] = useState(() =>
    availableTimeZones(currentSystemTimeZone(), saved.timeZone ?? null),
  );
  const busy = useRef(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const save = useMutation(completeOnboardingOptions(onboardingTransport, client));

  const activePalette = getPalette(palette);
  const effectiveAppearance = theme === "system" ? systemAppearance : theme;
  const previewAppearance = paletteAppearance ?? effectiveAppearance;
  const systemZone = currentSystemTimeZone();
  const isCustomZone = zoneChoice === customZoneValue;
  const timeZone = isCustomZone
    ? customZone.trim()
    : zoneChoice === systemZoneValue
      ? null
      : zoneChoice;
  const zoneItems = [
    { value: systemZoneValue, label: `${t("onboarding.system")} · ${systemZone}` },
    { value: customZoneValue, label: t("onboarding.customZone") },
    ...zones.map((value) => ({ value, label: value })),
  ];
  const sample = sampleInZone(locale, timeZone ?? systemZone);
  const hasKnownPalette = palettes.some(({ id }) => id === palette);
  const stepIndex = steps.indexOf(step);
  const progress = t("onboarding.progress")
    .replace("{step}", String(stepIndex + 1))
    .replace("{total}", String(steps.length));

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (step !== "language" || !content) return;
    // The first step sets the vertical inset for the entire questionnaire.
    const measure = () => {
      setFirstStepHeight(content.getBoundingClientRect().height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [step]);

  const layoutStyle: CSSProperties & { "--first-step-height"?: string } = {
    "--first-step-height": firstStepHeight === null ? undefined : `${firstStepHeight}px`,
  };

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
      style={layoutStyle}
      className={`onboarding-layout mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 sm:px-10 ${firstStepHeight === null ? "justify-center" : ""}`}
    >
      <div ref={contentRef}>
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
          <Progress
            value={stepIndex + 1}
            max={steps.length}
            className="[&_[data-slot=progress-indicator]]:bg-foreground motion-reduce:[&_[data-slot=progress-indicator]]:transition-none"
          >
            <ProgressLabel className="text-xs text-muted-foreground" aria-live="polite">
              {progress}
            </ProgressLabel>
          </Progress>

          <Card size="sm">
            <CardContent className="grid gap-4">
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

              {[
                {
                  name: "appearance",
                  title: t("onboarding.appearanceTitle"),
                  description: t("onboarding.appearanceDescription"),
                  selected: theme,
                  required: true,
                  grid: "sm:grid-cols-3",
                  choices: appearances.map((value) => {
                    const appearance = value === "system" ? systemAppearance : value;
                    return {
                      value,
                      appearance,
                      color: activePalette[appearance],
                      label: t(appearanceLabels[value]),
                      hint:
                        value === "system" ? t(appearanceLabels[appearance]) : undefined,
                      select: () => setTheme(value),
                    };
                  }),
                },
                {
                  name: "palette",
                  title: t("onboarding.paletteTitle"),
                  description: t("onboarding.paletteDescription"),
                  selected: palette,
                  required: hasKnownPalette,
                  grid: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
                  choices: palettes.map(({ id, label, ...colors }) => ({
                    value: id,
                    appearance: previewAppearance,
                    color: colors[previewAppearance],
                    label: t(label),
                    hint: undefined,
                    select: () => setPalette(id),
                  })),
                },
              ].map(({ name, title, description, selected, required, grid, choices }) => (
                <QuestionnaireItem key={name} name={name} required={required}>
                  <QuestionnaireTitle>{title}</QuestionnaireTitle>
                  <QuestionnaireDescription>{description}</QuestionnaireDescription>
                  {name === "palette" && (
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
                  )}
                  <QuestionnaireChoices className={grid}>
                    {choices.map(({ value, appearance, color, label, hint, select }) => {
                      const style: CSSProperties & { "--palette-color"?: string } = {
                        "--palette-color": color ?? undefined,
                      };
                      return (
                        <div key={value} className="relative">
                          <QuestionnaireChoice
                            value={value}
                            checked={selected === value}
                            onChange={select}
                            className="h-full pb-22 motion-reduce:transition-none"
                          >
                            {label}
                            {hint && (
                              <span className="text-xs text-muted-foreground">
                                {hint}
                              </span>
                            )}
                          </QuestionnaireChoice>
                          <div
                            aria-hidden="true"
                            style={style}
                            className={`interface-preview pointer-events-none absolute inset-x-3 bottom-3 grid h-17 grid-cols-[1fr_2fr] overflow-hidden rounded-md border bg-background ${appearance === "dark" ? "dark" : ""} ${color === null ? "" : "interface-palette"}`}
                          >
                            <div className="flex flex-col gap-1.5 border-r bg-sidebar p-2">
                              <Skeleton className="h-1.5 w-3/4 animate-none bg-sidebar-primary" />
                              <Skeleton className="h-1 w-full animate-none bg-sidebar-accent" />
                              <Skeleton className="h-1 w-2/3 animate-none bg-sidebar-accent" />
                            </div>
                            <div className="flex flex-col gap-1.5 p-2">
                              <Skeleton className="h-2 w-3/5 animate-none bg-primary" />
                              <Skeleton className="h-1.5 w-4/5 animate-none bg-secondary" />
                              <Skeleton className="h-1.5 w-2/3 animate-none bg-accent" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </QuestionnaireChoices>
                  <QuestionnaireError>{t("onboarding.chooseAnswer")}</QuestionnaireError>
                  {name === "palette" && !hasKnownPalette && (
                    <p className="text-sm text-muted-foreground">
                      {t("onboarding.legacyPalette")}
                    </p>
                  )}
                </QuestionnaireItem>
              ))}

              <QuestionnaireItem name="zone">
                <QuestionnaireTitle>{t("onboarding.zoneTitle")}</QuestionnaireTitle>
                <QuestionnaireDescription>
                  {t("onboarding.zoneDescription")}
                </QuestionnaireDescription>
                <Select
                  items={zoneItems}
                  value={zoneChoice}
                  disabled={save.isPending}
                  onValueChange={(value) => {
                    if (value !== null) setZoneChoice(value);
                  }}
                >
                  <SelectTrigger
                    aria-label={t("onboarding.zoneLabel")}
                    className="w-full"
                    onKeyDown={keepSelectArrowKeys}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent
                    lang={locale}
                    alignItemWithTrigger={false}
                    className="max-h-64"
                    onKeyDown={keepSelectArrowKeys}
                  >
                    {zoneItems.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {isCustomZone && (
                  <Input
                    aria-label={t("onboarding.customZone")}
                    value={customZone}
                    onChange={(event) => setCustomZone(event.target.value)}
                    placeholder="America/Lima"
                    spellCheck={false}
                    disabled={save.isPending}
                    className="motion-reduce:transition-none"
                  />
                )}
                <Card size="sm" aria-live="polite" aria-atomic="true">
                  <CardHeader>
                    <CardTitle>{t("onboarding.dateExample")}</CardTitle>
                    {sample && (
                      <CardDescription>{timeZone ?? systemZone}</CardDescription>
                    )}
                  </CardHeader>
                  <CardContent className="font-medium tabular-nums">
                    {sample ?? t("onboarding.dateUnavailable")}
                  </CardContent>
                </Card>
              </QuestionnaireItem>

              {save.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {t("onboarding.saveError")}
                </p>
              )}
            </CardContent>
          </Card>
          <QuestionnaireActions className="mt-1 border-t pt-4">
            <QuestionnairePrevious disabled={save.isPending}>
              {t("onboarding.back")}
            </QuestionnairePrevious>
            <QuestionnaireNext>{t("onboarding.next")}</QuestionnaireNext>
            <QuestionnaireSubmit disabled={save.isPending || timeZone === ""}>
              {t(save.isPending ? "onboarding.saving" : "onboarding.finish")}
            </QuestionnaireSubmit>
          </QuestionnaireActions>
        </Questionnaire>
      </div>
    </main>
  );
}
