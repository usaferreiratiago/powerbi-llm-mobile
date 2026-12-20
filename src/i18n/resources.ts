import de from "./locales/de.json";
import enUS from "./locales/en-US.json";
import es from "./locales/es.json";
import fr from "./locales/fr.json";
import it from "./locales/it.json";
import pl from "./locales/pl.json";
import ptBR from "./locales/pt-BR.json";

export const resources = {
  "en-US": { translation: enUS },
  "pt-BR": { translation: ptBR },
  es: { translation: es },
  fr: { translation: fr },
  de: { translation: de },
  it: { translation: it },
  pl: { translation: pl },
} as const;

export type SupportedLanguage = keyof typeof resources;
{
  /* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
}
