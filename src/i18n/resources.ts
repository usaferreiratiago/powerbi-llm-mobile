import de from './locales/de.json';
import enUS from './locales/en-US.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import it from './locales/it.json';
import ptBR from './locales/pt-BR.json';

export const resources = {
  'en-US': { translation: enUS },
  'pt-BR': { translation: ptBR },
  es: { translation: es },
  fr: { translation: fr },
  de: { translation: de },
  it: { translation: it },
} as const;

export type SupportedLanguage = keyof typeof resources;

export const languageOptions: {
  code: SupportedLanguage;
  label: string;
  nativeName: string;
}[] = [
  { code: 'en-US', label: 'EN (US)', nativeName: 'English (United States)' },
  { code: 'pt-BR', label: 'PT (BR)', nativeName: 'Português (Brasil)' },
  { code: 'es', label: 'ES', nativeName: 'Español' },
  { code: 'fr', label: 'FR', nativeName: 'Français' },
  { code: 'de', label: 'DE', nativeName: 'Deutsch' },
  { code: 'it', label: 'IT', nativeName: 'Italiano' },
];
