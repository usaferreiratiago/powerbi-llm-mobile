// i18next setup for the phone app: English-first, safe fallback, persisted on device.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n, { type InitOptions } from "i18next";
import { initReactI18next } from "react-i18next";

import { resources } from "./resources";

export const LANGUAGE_STORAGE_KEY = "app_language";

export type SupportedLocale = "en" | "pt" | "es" | "fr" | "de" | "it";

export interface LanguageOption {
  code: SupportedLocale;
  shortLabel: string;
  label: string;
  nativeLabel: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    code: "en",
    shortLabel: "EN (US)",
    label: "English (United States)",
    nativeLabel: "English (US)",
  },
  {
    code: "pt",
    shortLabel: "PT (BR)",
    label: "Portuguese (Brazil)",
    nativeLabel: "Português (Brasil)",
  },
  { code: "es", shortLabel: "ES", label: "Spanish", nativeLabel: "Español" },
  { code: "fr", shortLabel: "FR", label: "French", nativeLabel: "Français" },
  { code: "de", shortLabel: "DE", label: "German", nativeLabel: "Deutsch" },
  { code: "it", shortLabel: "IT", label: "Italian", nativeLabel: "Italiano" },
];

export function normalizeLanguageCode(code?: string | null): SupportedLocale {
  const base = (code ?? "").toLowerCase().split(/[-_]/)[0];
  return LANGUAGE_OPTIONS.some((option) => option.code === base)
    ? (base as SupportedLocale)
    : "en";
}

const initOptions: InitOptions = {
  resources: resources as InitOptions["resources"],
  lng: "en",
  fallbackLng: "en",
  defaultNS: "translation",
  ns: ["translation"],
  supportedLngs: LANGUAGE_OPTIONS.map((o) => o.code),
  nonExplicitSupportedLngs: true,
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
  react: { useSuspense: false },
};

export const i18nReady: Promise<unknown> = i18n.isInitialized
  ? Promise.resolve(i18n)
  : i18n.use(initReactI18next).init(initOptions);

/**
 * Loads persisted locale; defaults to "en" when unset or invalid.
 * Pass `forceEnglish = true` to lock the app to English and persist it.
 */
export async function loadSavedLanguage(
  forceEnglish = false,
): Promise<SupportedLocale> {
  await i18nReady;

  if (forceEnglish) {
    await changeLanguageAndPersist("en");
    return "en";
  }

  let saved: string | null = null;
  try {
    saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    saved = null;
  }

  let deviceLocale: string | undefined;
  try {
    deviceLocale = getLocales()[0]?.languageCode ?? undefined;
  } catch {
    deviceLocale = undefined;
  }

  const target: SupportedLocale = saved
    ? normalizeLanguageCode(saved)
    : normalizeLanguageCode(deviceLocale ?? "en");

  if (i18n.language !== target) {
    await i18n.changeLanguage(target);
  }
  return target;
}

export async function changeLanguageAndPersist(code: string): Promise<void> {
  await i18nReady;
  const target = normalizeLanguageCode(code);
  await i18n.changeLanguage(target);
  await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, target).catch(
    () => undefined,
  );
}

export default i18n;
