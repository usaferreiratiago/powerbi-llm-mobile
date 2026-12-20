/* eslint-disable import/no-named-as-default-member */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { resources, type SupportedLanguage } from "./resources";

const LANGUAGE_KEY = "ledger.language";

const supported = Object.keys(resources) as SupportedLanguage[];

function normalizeLanguage(value?: string | null): SupportedLanguage {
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

    let initialLanguage = normalizeLanguage(deviceLocale);

    try {
      const storedLanguage = await AsyncStorage.getItem(LANGUAGE_KEY);

      if (storedLanguage) {
        initialLanguage = normalizeLanguage(storedLanguage);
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
  await initializeI18n();

  await i18n.changeLanguage(language);

  await AsyncStorage.setItem(LANGUAGE_KEY, language);
}

export default i18n;

{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
