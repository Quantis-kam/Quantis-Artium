import fr from './fr.json';

export type Locale = 'fr';
export type Dictionary = typeof fr;

const DICTIONARIES: Record<Locale, Dictionary> = {
  fr,
};

export function getDictionary(locale: Locale = 'fr'): Dictionary {
  return DICTIONARIES[locale];
}

