// i18next setup for the phone app: same resources as the web app, language persisted on the device.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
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

void i18n.use(initReactI18next).init({
  resources: resources as unknown as Record<
    string,
    { translation: Record<string, string> }
  >,
  lng: "en",
  fallbackLng: "en",
  // Keys are full English sentences, so "." and ":" must not be treated as separators.
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnNull: false,
  react: { useSuspense: false },
});

/** Applies the saved language, or the phone's language on first launch. */
export async function loadSavedLanguage(): Promise<void> {
  let saved: string | null = null;
  try {
    saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    saved = null;
  }
  const target = normalizeLanguageCode(saved ?? getLocales()[0]?.languageCode);
  if (target !== i18n.language) await i18n.changeLanguage(target);
}

export async function changeLanguageAndPersist(code: string): Promise<void> {
  const target = normalizeLanguageCode(code);
  await i18n.changeLanguage(target);
  await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, target).catch(
    () => undefined,
  );
}

export default i18n;
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
