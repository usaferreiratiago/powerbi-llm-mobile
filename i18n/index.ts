// i18next setup for the Ledger mobile app.
// Uses the same translation resources as the web application and persists
// the selected language on the device.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import {
  DEFAULT_LANGUAGE,
  resources,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "./resources";

export const LANGUAGE_STORAGE_KEY = "ledger.language";

export type SupportedLocale = SupportedLanguage;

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
  {
    code: "es",
    shortLabel: "ES",
    label: "Spanish",
    nativeLabel: "Español",
  },
  {
    code: "fr",
    shortLabel: "FR",
    label: "French",
    nativeLabel: "Français",
  },
  {
    code: "de",
    shortLabel: "DE",
    label: "German",
    nativeLabel: "Deutsch",
  },
  {
    code: "it",
    shortLabel: "IT",
    label: "Italian",
    nativeLabel: "Italiano",
  },
];

/**
 * Converts device/app locale values such as en-US, pt-BR, pt_BR or fr
 * into one of the language codes supported by resources.ts.
 */
export function normalizeLanguageCode(code?: string | null): SupportedLocale {
  const base = (code ?? "").trim().toLowerCase().split(/[-_]/)[0];

  return SUPPORTED_LANGUAGES.includes(base as SupportedLocale)
    ? (base as SupportedLocale)
    : DEFAULT_LANGUAGE;
}

/**
 * i18next initialization promise.
 * Callers that need a ready translation instance should await this promise.
 */
export const i18nReady = i18n.use(initReactI18next).init({
  resources,
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  load: "languageOnly",

  // Translation keys are complete English sentences and may contain "." or ":".
  keySeparator: false,
  nsSeparator: false,

  interpolation: {
    escapeValue: false,
  },

  returnNull: false,

  react: {
    useSuspense: false,
  },
});

/**
 * Loads the saved language. If this is the first launch, uses the phone's
 * preferred language. Unsupported device languages fall back to English.
 */
export async function loadSavedLanguage(): Promise<void> {
  await i18nReady;

  let savedLanguage: string | null = null;

  try {
    savedLanguage = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // Storage may be temporarily unavailable; use the device language.
  }

  const deviceLanguage = getLocales()[0]?.languageCode;
  const targetLanguage = normalizeLanguageCode(savedLanguage ?? deviceLanguage);

  if (i18n.language !== targetLanguage) {
    await i18n.changeLanguage(targetLanguage);
  }
}

/**
 * Changes the active language and persists the selection.
 * The UI language is changed even if device storage is unavailable.
 */
export async function changeLanguageAndPersist(code: string): Promise<void> {
  await i18nReady;

  const targetLanguage = normalizeLanguageCode(code);

  await i18n.changeLanguage(targetLanguage);

  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, targetLanguage);
  } catch {
    // Keep the selected language active for this session.
  }
}

export default i18n;
