/* eslint-disable import/no-named-as-default-member */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { resources, type SupportedLanguage } from "./resources";

const LANGUAGE_KEY = "ledger.language";

export type { SupportedLanguage };

export interface LanguageOption {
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
};

const supported = Object.keys(resources) as SupportedLanguage[];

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

  if (normalized.startsWith("pt")) return "pt-BR";
  if (normalized.startsWith("en")) return "en-US";
  if (normalized.startsWith("es")) return "es";
  if (normalized.startsWith("fr")) return "fr";
  if (normalized.startsWith("de")) return "de";
  if (normalized.startsWith("it")) return "it";

  return "en-US";
}

let initializationPromise: Promise<void> | null = null;

export function initializeI18n(): Promise<void> {
  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    const deviceLocale = getLocales()[0]?.languageTag;

    let initialLanguage = normalizeLanguageCode(deviceLocale);

    try {
      const storedLanguage = await AsyncStorage.getItem(LANGUAGE_KEY);

      if (storedLanguage) {
        initialLanguage = normalizeLanguageCode(storedLanguage);
      }
    } catch (error) {
      console.warn("Unable to load saved language:", error);
    }

    if (!i18n.isInitialized) {
      await i18n.use(initReactI18next).init({
        resources,
        lng: initialLanguage,
        fallbackLng: "en-US",
        supportedLngs: supported,
        load: "currentOnly",
        defaultNS: "translation",
        interpolation: {
          escapeValue: false,
        },
        returnNull: false,
        react: {
          useSuspense: false,
        },
      });
    } else {
      await i18n.changeLanguage(initialLanguage);
    }
  })();

  return initializationPromise;
}

export async function setAppLanguage(
  language: SupportedLanguage,
): Promise<void> {
  const target = normalizeLanguageCode(language);

  await initializeI18n();

  await i18n.changeLanguage(target);

  await AsyncStorage.setItem(LANGUAGE_KEY, target);
}

export default i18n;
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
