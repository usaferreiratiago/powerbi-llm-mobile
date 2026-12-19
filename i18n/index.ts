// Polyfill for Intl.PluralRules (missing on some Hermes / Expo Go builds).
// Must be the first import.
import "intl-pluralrules";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n, { type InitOptions } from "i18next";
import { initReactI18next } from "react-i18next";

import { resources } from "./resources";

export const LANGUAGE_STORAGE_KEY = "app.language";

export const SUPPORTED_LANGUAGES = [
  "en",
  "pt",
  "es",
  "fr",
  "de",
  "it",
] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: SupportedLanguage = "en";

export interface LanguageOption {
  code: SupportedLanguage;
  shortLabel: string;
  label: string;
  nativeLabel: string;
}

const LANGUAGE_META: Record<SupportedLanguage, Omit<LanguageOption, "code">> = {
  en: {
    shortLabel: "EN (US)",
    label: "English (United States)",
    nativeLabel: "English (US)",
  },
  pt: {
    shortLabel: "PT (BR)",
    label: "Portuguese (Brazil)",
    nativeLabel: "Português (Brasil)",
  },
  es: {
    shortLabel: "ES",
    label: "Spanish",
    nativeLabel: "Español",
  },
  fr: {
    shortLabel: "FR",
    label: "French",
    nativeLabel: "Français",
  },
  de: {
    shortLabel: "DE",
    label: "German",
    nativeLabel: "Deutsch",
  },
  it: {
    shortLabel: "IT",
    label: "Italian",
    nativeLabel: "Italiano",
  },
};

export const LANGUAGE_OPTIONS: LanguageOption[] = SUPPORTED_LANGUAGES.map(
  (code) => ({
    code,
    shortLabel: LANGUAGE_META[code]?.shortLabel ?? code.toUpperCase(),
    label: LANGUAGE_META[code]?.label ?? code.toUpperCase(),
    nativeLabel: LANGUAGE_META[code]?.nativeLabel ?? code.toUpperCase(),
  }),
);

const isSupported = (value: unknown): value is SupportedLanguage =>
  typeof value === "string" &&
  (SUPPORTED_LANGUAGES as readonly string[]).includes(value);

/** Maps "pt-BR", "es_MX", "en-US"... to one of the supported codes. */
export const normalizeLanguageCode = (
  value?: string | null,
): SupportedLanguage => {
  if (!value) return DEFAULT_LANGUAGE;
  const code = value.replace("_", "-").split("-")[0].toLowerCase();
  return isSupported(code) ? code : DEFAULT_LANGUAGE;
};

/** Language of the device (first supported one in the user's preference list). */
export const getDeviceLanguage = (): SupportedLanguage => {
  try {
    for (const locale of getLocales()) {
      const candidate = locale.languageCode ?? locale.languageTag;
      if (!candidate) continue;
      const code = candidate.replace("_", "-").split("-")[0].toLowerCase();
      if (isSupported(code)) return code;
    }
  } catch {
    // ignore and fall back to English
  }
  return DEFAULT_LANGUAGE;
};

const options: InitOptions = {
  resources,
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  load: "languageOnly",
  defaultNS: "translation",
  ns: ["translation"],

  // REQUIRED: keys are full sentences containing "." and ":".
  // Without these two lines i18next tries to split them as paths/namespaces
  // and returns the raw key (e.g. "Columns:", "Tables:", URLs).
  keySeparator: false,
  nsSeparator: false,

  interpolation: { escapeValue: false }, // React Native already escapes
  returnNull: false,
  returnEmptyString: false,

  // Resources are bundled, so initialize synchronously.
  initAsync: false,

  react: { useSuspense: false },
};

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init(options);
}

let initPromise: Promise<SupportedLanguage> | null = null;

/** Restores the language the user picked previously; defaults to English ("en"). */
export const loadStoredLanguage = async (
  forceEnglish = false,
): Promise<SupportedLanguage> => {
  if (forceEnglish) {
    await changeLanguageAndPersist(DEFAULT_LANGUAGE);
    return DEFAULT_LANGUAGE;
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      const stored = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
      const target = stored
        ? normalizeLanguageCode(stored)
        : getDeviceLanguage() || DEFAULT_LANGUAGE;
      if (target !== i18n.language) {
        await i18n.changeLanguage(target);
      }
      return target;
    } catch {
      if (i18n.language !== DEFAULT_LANGUAGE) {
        await i18n.changeLanguage(DEFAULT_LANGUAGE);
      }
      return DEFAULT_LANGUAGE;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
};

/** Changes the language and persists the choice. */
export const changeLanguageAndPersist = async (lang: string): Promise<void> => {
  const target = normalizeLanguageCode(lang);
  await i18n.changeLanguage(target);
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, target);
  } catch {
    // non-fatal
  }
};

/** Alias kept for compatibility with callers expecting `setAppLanguage`. */
export const setAppLanguage = changeLanguageAndPersist;

let startupLanguageSyncScheduled = false;

/** Schedules a single post-import restore of the persisted language preference. */
export const scheduleStoredLanguageSync = (): void => {
  if (startupLanguageSyncScheduled) return;
  startupLanguageSyncScheduled = true;

  const run = () => {
    void loadStoredLanguage();
  };

  if (typeof queueMicrotask === "function") {
    queueMicrotask(run);
  } else {
    void Promise.resolve().then(run);
  }
};

scheduleStoredLanguageSync();

export default i18n;
