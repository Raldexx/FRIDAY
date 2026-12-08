import type { Language } from '@/store/system';
import type { I18n } from './types';
import { en } from './en';
import { tr } from './tr';
import { es } from './es';

export type { I18n } from './types';

export const TRANSLATIONS: Record<Language, I18n> = { en, tr, es };
