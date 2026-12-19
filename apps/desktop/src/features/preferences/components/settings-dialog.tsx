import { cn } from "cn";
import { XIcon } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import type { MessageKey } from "@notium/i18n";
import { useTranslation } from "@notium/i18n/react";
import type { Language, Preferences, PreferencesInput, ThemeMode } from "@notium/ipc";
import {
  preferencesMutationOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@notium/query";
import { Button } from "@notium/ui/components/button";
import { Card } from "@notium/ui/components/card";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@notium/ui/components/combobox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@notium/ui/components/dialog";
import { Input } from "@notium/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@notium/ui/components/select";
import { preferencesTransport } from "../../../lib/transport";
import { getPalette, palettes } from "../palettes";
import { preferencesQuery } from "../queries";
import { currentSystemTimeZone, useSystemAppearance } from "../system";
import type { Appearance } from "../system";
import { AboutSection } from "./about-section";
import { CompactDatabase } from "./compact-database";
import { InterfacePreview } from "./interface-preview";

type Section = "appearance" | "language" | "dateTime" | "storage" | "about";
const sections: readonly Section[] = [
  "appearance",
  "language",
  "dateTime",
  "storage",
  "about",
];
const sectionSettings = {
  appearance: ["settings.theme", "settings.palette"],
  language: ["settings.interfaceLanguage"],
  dateTime: ["settings.timeZone", "settings.customTimeZone"],
  storage: ["settings.compact"],
  about: ["about.version", "about.updates"],
} as const satisfies Record<Section, readonly MessageKey[]>;
const themeModes: readonly ThemeMode[] = ["system", "light", "dark"];
const languages: readonly Language[] = ["system", "en", "es"];
const systemZone = "system";
const customZone = "custom";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
}

function PreferenceSelect({
  label,
  value,
  items,
  disabled,
  onValueChange,
}: {
  label: string;
  value: string;
  items: readonly { value: string; label: string }[];
  disabled: boolean;
  onValueChange(value: string): void;
}) {
  return (
    <div className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm font-medium">{label}</span>
      <Select
        items={items}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== null) onValueChange(next);
        }}
      >
        <SelectTrigger aria-label={label} className="w-full sm:w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function TimeZoneCombobox({
  label,
  value,
  items,
  disabled,
  onValueChange,
}: {
  label: string;
  value: string;
  items: readonly { value: string; label: string }[];
  disabled: boolean;
  onValueChange(value: string): void;
}) {
  const t = useTranslation();
  const values = items.map((item) => item.value);
  const labels = new Map(items.map((item) => [item.value, item.label]));

  return (
    <div className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm font-medium">{label}</span>
      <Combobox
        items={values}
        value={value}
        itemToStringLabel={(item) => labels.get(item) ?? item}
        onValueChange={(next) => {
          if (next !== null) onValueChange(next);
        }}
      >
        <ComboboxInput
          aria-label={label}
          placeholder={t("settings.searchTimeZone")}
          disabled={disabled}
          className="w-full sm:w-64"
        />
        <ComboboxContent>
          <ComboboxEmpty>{t("settings.noTimeZones")}</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item}>
                {labels.get(item) ?? item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

function PreviewOption({
  label,
  selected,
  appearance,
  color,
  disabled,
  onSelect,
}: {
  label: string;
  selected: boolean;
  appearance: Appearance;
  color: string | null;
  disabled: boolean;
  onSelect(): void;
}) {
  return (
    <Card size="sm" className="py-0">
      <Button
        type="button"
        variant="ghost"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onSelect}
        className={cn(
          "h-auto w-full flex-col items-stretch gap-3 rounded-xl p-3 text-left whitespace-normal",
          selected && "ring-2 ring-primary",
        )}
      >
        <span>{label}</span>
        <InterfacePreview appearance={appearance} color={color} className="w-full" />
      </Button>
    </Card>
  );
}

function SettingsContent({ saved }: { saved: Preferences }) {
  const t = useTranslation();
  const systemAppearance = useSystemAppearance();
  const client = useQueryClient();
  const update = useMutation(
    preferencesMutationOptions(preferencesTransport, client, "preferences.saved"),
  );
  const [section, setSection] = useState<Section>("appearance");
  const [search, setSearch] = useState("");
  const [zoneChoice, setZoneChoice] = useState(saved.timeZone ?? systemZone);
  const [custom, setCustom] = useState("");
  const [paletteAppearance, setPaletteAppearance] = useState<Appearance>();
  const effectiveAppearance =
    saved.themeMode === "system" ? systemAppearance : saved.themeMode;
  const previewAppearance = paletteAppearance ?? effectiveAppearance;
  const activePalette = getPalette(saved.palette);
  const zones = [
    "UTC",
    "America/Lima",
    currentSystemTimeZone(),
    ...(Intl.supportedValuesOf?.("timeZone") ?? []),
  ];
  const zoneNames = [...new Set(saved.timeZone ? [...zones, saved.timeZone] : zones)];
  const zoneItems = [
    {
      value: systemZone,
      label: `${t("onboarding.system")} · ${currentSystemTimeZone()}`,
    },
    { value: customZone, label: t("settings.customTimeZone") },
    ...zoneNames.map((zone) => ({ value: zone, label: zone })),
  ];
  const searchText = search.trim().toLocaleLowerCase();
  const visibleSections = sections.filter((item) => {
    const groupLabel = t(`settings.${item}`);
    return (
      groupLabel.toLocaleLowerCase().includes(searchText) ||
      sectionSettings[item].some((key) => t(key).toLocaleLowerCase().includes(searchText))
    );
  });
  const paletteItems: { value: string; label: string }[] = palettes.map((palette) => ({
    value: palette.id,
    label: t(palette.label),
  }));
  if (!palettes.some((palette) => palette.id === saved.palette)) {
    paletteItems.unshift({ value: saved.palette, label: saved.palette });
  }

  function save(changes: Partial<PreferencesInput>): void {
    if (update.isPending) return;
    update.mutate({
      themeMode: saved.themeMode,
      language: saved.language,
      palette: saved.palette,
      timeZone: saved.timeZone,
      ...changes,
    });
  }

  function changeZone(value: string): void {
    setZoneChoice(value);
    if (value !== customZone) save({ timeZone: value === systemZone ? null : value });
  }

  function saveCustom(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const zone = custom.trim();
    if (zone) save({ timeZone: zone });
  }

  return (
    <div className="grid min-h-0 flex-1 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <nav
        aria-label={t("library.settings")}
        className="flex flex-col gap-1 border-b p-4 sm:border-r sm:border-b-0"
      >
        <Input
          aria-label={t("settings.search")}
          placeholder={t("settings.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mb-2"
        />
        {visibleSections.map((item) => (
          <Button
            key={item}
            type="button"
            variant={section === item ? "secondary" : "ghost"}
            className="justify-start"
            onClick={() => setSection(item)}
          >
            {t(`settings.${item}`)}
          </Button>
        ))}
        {visibleSections.length === 0 && (
          <p className="px-2 py-3 text-sm text-muted-foreground">
            {t("settings.noResults")}
          </p>
        )}
      </nav>
      <div className="min-h-0 overflow-y-auto p-5 sm:p-8">
        <h3 className="text-lg font-semibold">{t(`settings.${section}`)}</h3>
        <div className="mt-5">
          {section === "appearance" && (
            <div className="space-y-8">
              <fieldset>
                <legend className="mb-3 text-sm font-medium">
                  {t("settings.theme")}
                </legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {themeModes.map((value) => {
                    const appearance = value === "system" ? systemAppearance : value;
                    return (
                      <PreviewOption
                        key={value}
                        label={t(`onboarding.${value}`)}
                        selected={saved.themeMode === value}
                        appearance={appearance}
                        color={activePalette[appearance]}
                        disabled={update.isPending}
                        onSelect={() => save({ themeMode: value })}
                      />
                    );
                  })}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-3 text-sm font-medium">
                  {t("settings.palette")}
                </legend>
                <fieldset className="mb-3 flex gap-2">
                  <legend className="sr-only">{t("onboarding.previewMode")}</legend>
                  {(["light", "dark"] as const).map((mode) => (
                    <Button
                      key={mode}
                      type="button"
                      size="sm"
                      variant={previewAppearance === mode ? "default" : "outline"}
                      aria-pressed={previewAppearance === mode}
                      onClick={() => setPaletteAppearance(mode)}
                    >
                      {t(`onboarding.${mode}`)}
                    </Button>
                  ))}
                </fieldset>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {paletteItems.map((palette) => (
                    <PreviewOption
                      key={palette.value}
                      label={palette.label}
                      selected={saved.palette === palette.value}
                      appearance={previewAppearance}
                      color={getPalette(palette.value)[previewAppearance]}
                      disabled={update.isPending}
                      onSelect={() => save({ palette: palette.value })}
                    />
                  ))}
                </div>
              </fieldset>
            </div>
          )}
          {section === "language" && (
            <PreferenceSelect
              label={t("settings.interfaceLanguage")}
              value={saved.language}
              disabled={update.isPending}
              items={languages.map((value) => ({
                value,
                label: t(
                  `onboarding.${value === "en" ? "english" : value === "es" ? "spanish" : "system"}`,
                ),
              }))}
              onValueChange={(value) => {
                if (value === "system" || value === "en" || value === "es")
                  save({ language: value });
              }}
            />
          )}
          {section === "storage" && <CompactDatabase />}
          {section === "about" && <AboutSection />}
          {section === "dateTime" && (
            <>
              <TimeZoneCombobox
                label={t("settings.timeZone")}
                value={zoneChoice}
                disabled={update.isPending}
                items={zoneItems}
                onValueChange={changeZone}
              />
              {zoneChoice === customZone && (
                <form
                  onSubmit={saveCustom}
                  className="flex flex-col gap-3 pt-4 sm:flex-row"
                >
                  <Input
                    aria-label={t("settings.customTimeZone")}
                    placeholder="America/Lima"
                    value={custom}
                    onChange={(event) => setCustom(event.target.value)}
                    disabled={update.isPending}
                  />
                  <Button type="submit" disabled={!custom.trim() || update.isPending}>
                    {t(update.isPending ? "library.saving" : "settings.saveTimeZone")}
                  </Button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const t = useTranslation();
  const { data } = useQuery(preferencesQuery);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(42rem,calc(100dvh-2rem))] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
      >
        <DialogHeader className="flex-row items-center justify-between border-b px-5 py-4">
          <DialogTitle>{t("library.settings")}</DialogTitle>
          <DialogDescription className="sr-only">
            {t("library.settings")}
          </DialogDescription>
          <DialogClose
            render={
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={t("settings.close")}
              />
            }
          >
            <XIcon />
          </DialogClose>
        </DialogHeader>
        {data && <SettingsContent saved={data} />}
      </DialogContent>
    </Dialog>
  );
}
