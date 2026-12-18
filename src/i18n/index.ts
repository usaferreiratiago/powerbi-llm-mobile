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

  if (normalized === "pt" || normalized.startsWith("pt-br")) {
    return "pt-BR";
  }

  if (normalized === "en" || normalized.startsWith("en-us")) {
    return "en-US";
  }

  const baseLanguage = normalized.split("-")[0];

  if (supported.includes(baseLanguage as SupportedLanguage)) {
    return baseLanguage as SupportedLanguage;
  }

  return "en-US";
}

const locales = getLocales();
const deviceLocale = locales[0]?.languageTag ?? locales[0]?.languageCode;

const initialLanguage = normalizeLanguage(deviceLocale);

void i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage,
  fallbackLng: "en-US",
  supportedLngs: supported,
  load: "currentOnly",
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
});

void AsyncStorage.getItem(LANGUAGE_KEY).then((storedLanguage) => {
  if (!storedLanguage) {
    return;
  }

  const migratedLanguage = normalizeLanguage(storedLanguage);

  void i18n.changeLanguage(migratedLanguage);

  if (storedLanguage !== migratedLanguage) {
    void AsyncStorage.setItem(LANGUAGE_KEY, migratedLanguage);
  }
});

export async function setAppLanguage(
  language: SupportedLanguage,
): Promise<void> {
  await i18n.changeLanguage(language);
  await AsyncStorage.setItem(LANGUAGE_KEY, language);
}

export default i18n;
