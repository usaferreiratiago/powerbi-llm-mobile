// Polyfill for Intl.PluralRules (missing on some Hermes / Expo Go builds).
// Must be the first import.
import 'intl-pluralrules';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import i18n, { type InitOptions } from 'i18next';
import { initReactI18next } from 'react-i18next';

import {
  DEFAULT_LANGUAGE,
  resources,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from './resources';

export const LANGUAGE_STORAGE_KEY = 'app.language';

const isSupported = (value: unknown): value is SupportedLanguage =>
  typeof value === 'string' &&
  (SUPPORTED_LANGUAGES as readonly string[]).includes(value);

/** Maps "pt-BR", "es_MX", "en-US"... to one of the supported codes. */
const normalizeLanguage = (value?: string | null): SupportedLanguage | null => {
  if (!value) return null;
  const code = value.replace('_', '-').split('-')[0].toLowerCase();
  return isSupported(code) ? code : null;
};

/** Language of the device (first supported one in the user's preference list). */
export const getDeviceLanguage = (): SupportedLanguage => {
  try {
    for (const locale of getLocales()) {
      const lang =
        normalizeLanguage(locale.languageCode) ??
        normalizeLanguage(locale.languageTag);
      if (lang) return lang;
    }
  } catch {
    // ignore and use the default language
  }
  return DEFAULT_LANGUAGE;
};

const options = {
  resources,
  lng: getDeviceLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  load: 'languageOnly',
  defaultNS: 'translation',
  ns: ['translation'],

  // REQUIRED: keys are full sentences containing "." and ":".
  // Without these two lines i18next tries to split them as paths/namespaces
  // and returns the raw key (e.g. "Columns:", "Tables:", URLs).
  keySeparator: false,
  nsSeparator: false,

  interpolation: { escapeValue: false }, // React Native already escapes
  returnNull: false,
  returnEmptyString: false,

  // Resources are bundled, so initialise synchronously
  // (`initImmediate` for i18next <= 24, `initAsync` for >= 25).
  initImmediate: false,
  initAsync: false,

  react: { useSuspense: false },
} as InitOptions;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init(options);
}

/** Restores the language the user picked previously (call once on app start). */
export const loadStoredLanguage = async (): Promise<SupportedLanguage> => {
  try {
    const stored = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isSupported(stored) && stored !== i18n.language) {
      await i18n.changeLanguage(stored);
    }
  } catch {
    // keep device language
  }
  return (normalizeLanguage(i18n.language) ?? DEFAULT_LANGUAGE) as SupportedLanguage;
};

/** Changes the language and persists the choice. */
export const setAppLanguage = async (lang: SupportedLanguage): Promise<void> => {
  await i18n.changeLanguage(lang);
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // non-fatal
  }
};

// Restore saved preference as soon as the module is loaded.
void loadStoredLanguage();

export { SUPPORTED_LANGUAGES, type SupportedLanguage };
export default i18n;