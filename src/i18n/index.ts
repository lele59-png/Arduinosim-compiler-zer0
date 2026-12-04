import { ms } from './ms';
import { en } from './en';
import type { TranslationDictionary } from './types';

export type LanguageCode = 'ms' | 'en';

export const dictionaries: Record<LanguageCode, TranslationDictionary> = {
  ms,
  en,
};

export function getTranslation(lang: LanguageCode): TranslationDictionary {
  return dictionaries[lang] ?? ms;
}

export type { TranslationDictionary };
