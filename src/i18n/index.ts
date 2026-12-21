/* eslint-disable import/no-named-as-default-member */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { resources, type SupportedLanguage } from "./resources";

const LANGUAGE_KEY = "ledger.language";

export type { SupportedLanguage };

export interface LanguageOption {
  [x: string]: ReactNode;
  code: SupportedLanguage;
  shortLabel: string;
  label: string;
  nativeLabel: string;
}

const LANGUAGE_META: Record<string, Omit<LanguageOption, "code">> = {
  "en-US": {
    shortLabel: "EN (US)",
    label: "English (United States)",
    nativeLabel: "English (US)",
  },
  "pt-BR": {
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
  pl: {
    shortLabel: "PL",
    label: "Polish",
    nativeLabel: "Polski",
  },
};

const supported = Object.keys(resources) as SupportedLanguage[];

const DEFAULT_LANGUAGE: SupportedLanguage = supported.includes("en-US")
  ? "en-US"
  : supported[0];

export const LANGUAGE_OPTIONS: LanguageOption[] = supported.map((code) => ({
  code,
  shortLabel: LANGUAGE_META[code]?.shortLabel ?? code.toUpperCase(),
  label: LANGUAGE_META[code]?.label ?? code,
  nativeLabel: LANGUAGE_META[code]?.nativeLabel ?? code,
}));

export function normalizeLanguageCode(
  value?: string | null,
): SupportedLanguage {
  const normalized = (value ?? "").replace("_", "-").toLowerCase();

  let candidate: string = DEFAULT_LANGUAGE;

  if (normalized.startsWith("pt")) candidate = "pt-BR";
  else if (normalized.startsWith("en")) candidate = "en-US";
  else if (normalized.startsWith("es")) candidate = "es";
  else if (normalized.startsWith("fr")) candidate = "fr";
  else if (normalized.startsWith("de")) candidate = "de";
  else if (normalized.startsWith("it")) candidate = "it";
  else if (normalized.startsWith("pl")) candidate = "pl";

  if (supported.includes(candidate as SupportedLanguage)) {
    return candidate as SupportedLanguage;
  }

  return DEFAULT_LANGUAGE;
}

let initializationPromise: Promise<void> | null = null;

export function initializeI18n(): Promise<void> {
  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    let initialLanguage = DEFAULT_LANGUAGE;

    try {
      const deviceLocale = getLocales()[0]?.languageTag;

      initialLanguage = normalizeLanguageCode(deviceLocale);

      const storedLanguage = await AsyncStorage.getItem(LANGUAGE_KEY);

      if (storedLanguage) {
        initialLanguage = normalizeLanguageCode(storedLanguage);
      }
    } catch (error) {
      console.warn("Unable to load language preference:", error);
    }

    if (!i18n.isInitialized) {
      await i18n.use(initReactI18next).init({
        resources,
        lng: initialLanguage,
        fallbackLng: DEFAULT_LANGUAGE,
        supportedLngs: supported,
        load: "currentOnly",
        defaultNS: "translation",
        ns: ["translation"],
        interpolation: {
          escapeValue: false,
        },
        returnNull: false,
        react: {
          useSuspense: false,
          bindI18n: "languageChanged",
          bindI18nStore: "added removed",
        },
      });
    } else {
      await i18n.changeLanguage(initialLanguage);
    }

    console.log("i18n initialized:", i18n.language);
  })().catch((error) => {
    initializationPromise = null;
    throw error;
  });

  return initializationPromise;
}

export async function setAppLanguage(
  language: SupportedLanguage,
): Promise<void> {
  const target = normalizeLanguageCode(language);

  await initializeI18n();

  if (!supported.includes(target)) {
    throw new Error(`Unsupported language: ${target}`);
  }

  // Change the language globally.
  await i18n.changeLanguage(target);

  // Persist the selected language.
  await AsyncStorage.setItem(LANGUAGE_KEY, target);

  console.log("Application language changed:", i18n.language);
}

export async function getSavedLanguage(): Promise<SupportedLanguage> {
  try {
    const savedLanguage = await AsyncStorage.getItem(LANGUAGE_KEY);

    if (savedLanguage) {
      return normalizeLanguageCode(savedLanguage);
    }
  } catch (error) {
    console.warn("Unable to retrieve saved language:", error);
  }

  return DEFAULT_LANGUAGE;
}

export default i18n;
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
