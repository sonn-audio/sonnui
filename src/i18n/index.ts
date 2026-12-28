/**
 * The words on the screen, in the reader's language.
 *
 * Every text lives in a language file under `en/`, by the part of the app it belongs to, and is
 * asked for by its key: `t('log.title')`. The English files are the whole set; another language
 * has the same files with the same keys (`npm run i18n` keeps them so), and a key it leaves empty
 * reads in English until it is written.
 *
 * - A value is a string, with `{name}` for what is filled in: `t('server.ways.listedAs', { name })`.
 * - A value that depends on a count is an object of plural forms, picked by the language's rules:
 *   `{ "one": "{count} line", "other": "{count} lines" }`, asked as `t('log.lines', { count })`.
 * - A text with markup in it is asked with `t.rich`, which fills placeholders with elements.
 *
 * The language is the one chosen here before, else the browser's first one that is offered, else
 * English. Components read through `useT()`, which draws them again when the language changes;
 * code outside a component that is called while one draws may use `t` directly.
 */
import { Fragment, createElement, useSyncExternalStore, type ReactNode } from 'react';
import de from './de';
import en from './en';

type Messages = typeof en;
type Plural = { other: string; zero?: string; one?: string; two?: string; few?: string; many?: string };

/** The dotted path to every text, and to every text that takes a count. */
type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : T[K] extends Plural ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];
type PluralPaths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? never : T[K] extends Plural ? `${P}${K}` : PluralPaths<T[K], `${P}${K}.`>;
}[keyof T & string];

export type Key = Paths<Messages>;
export type PluralKey = PluralPaths<Messages>;
export type TextKey = Exclude<Key, PluralKey>;
type Params = Record<string, string | number>;

export interface Translate {
  (key: TextKey, params?: Params): string;
  (key: PluralKey, params: Params & { count: number }): string;
  /** A text whose placeholders are elements: `t.rich('x.open', { app: <b>Spotify</b> })`. */
  rich(key: Key, parts: Record<string, ReactNode>): ReactNode;
}

type Deep<T> = { [K in keyof T]?: T[K] extends string ? string : T[K] extends Plural ? Partial<Plural> : Deep<T[K]> };

export type Language = 'en' | 'de';

/** The languages offered, in their own words, as the menu under the name lists them. */
export const LANGUAGES: readonly { id: Language; name: string; locale: string }[] = [
  { id: 'en', name: 'English', locale: 'en-GB' },
  { id: 'de', name: 'Deutsch', locale: 'de-DE' },
];

const MESSAGES: Record<Language, Deep<Messages>> = { en, de };
const STORED = 'sonn-language';

function first(): Language {
  const offered = (id: string | null | undefined): Language | undefined => LANGUAGES.find((one) => one.id === id)?.id;
  try {
    const chosen = offered(window.localStorage.getItem(STORED));
    if (chosen) return chosen;
  } catch {
    // A browser that keeps nothing still reads.
  }
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const found = offered(tag?.split('-')[0]?.toLowerCase());
    if (found) return found;
  }
  return 'en';
}

let current: Language = first();
const listeners = new Set<() => void>();
document.documentElement.lang = current;

/** The language now on the screen. */
export const language = (): Language => current;

/** The locale for dates and numbers in that language: `date.toLocaleDateString(locale(), …)`. */
export const locale = (): string => LANGUAGES.find((one) => one.id === current)?.locale ?? 'en-GB';

export function setLanguage(next: Language): void {
  if (next === current) return;
  current = next;
  document.documentElement.lang = next;
  try {
    window.localStorage.setItem(STORED, next);
  } catch {
    // Chosen for this visit only.
  }
  listeners.forEach((heard) => heard());
}

function find(messages: Deep<Messages>, key: string): string | Partial<Plural> | undefined {
  let at: unknown = messages;
  for (const part of key.split('.')) {
    if (at === null || typeof at !== 'object') return undefined;
    at = (at as Record<string, unknown>)[part];
  }
  return typeof at === 'string' || (at !== null && typeof at === 'object') ? (at as string | Partial<Plural>) : undefined;
}

/** The text for a key in a language, its plural form picked; English where the language has none. */
function text(lang: Language, key: string, count: number | undefined): string {
  for (const messages of lang === 'en' ? [MESSAGES.en] : [MESSAGES[lang], MESSAGES.en]) {
    const found = find(messages, key);
    /* Empty is not written yet (`tools/i18n.mjs` leaves every key to write so): the next language says it. */
    if (typeof found === 'string') {
      if (found) return found;
    } else if (found) {
      const form = count === undefined ? 'other' : (new Intl.PluralRules(lang).select(count) as keyof Plural);
      const picked = found[form] || found.other;
      if (picked) return picked;
    }
  }
  if (import.meta.env.DEV) console.warn(`[i18n] no text for ${key}`);
  return key;
}

const PLACEHOLDER = /\{(\w+)\}/g;

function bind(lang: Language): Translate {
  const loc = LANGUAGES.find((one) => one.id === lang)?.locale ?? 'en-GB';
  const shown = (value: unknown, name: string): string =>
    typeof value === 'number' && name === 'count' ? value.toLocaleString(loc) : value === undefined ? `{${name}}` : String(value);
  const translate = ((key: string, params?: Params): string => {
    const count = typeof params?.count === 'number' ? params.count : undefined;
    const said = text(lang, key, count);
    return params ? said.replace(PLACEHOLDER, (_, name: string) => shown(params[name], name)) : said;
  }) as Translate;
  translate.rich = (key, parts) => {
    const count = typeof parts.count === 'number' ? parts.count : undefined;
    const pieces = text(lang, key, count).split(PLACEHOLDER);
    /* split with a group alternates: text, name, text, name, …, text. */
    return createElement(
      Fragment,
      null,
      ...pieces.map((piece, at) => (at % 2 === 0 ? piece : createElement(Fragment, { key: at }, typeof parts[piece] === 'number' ? shown(parts[piece], piece) : (parts[piece] ?? `{${piece}}`)))),
    );
  };
  return translate;
}

const bound = new Map<Language, Translate>();
const translator = (lang: Language): Translate => {
  let found = bound.get(lang);
  if (!found) bound.set(lang, (found = bind(lang)));
  return found;
};

/** Translate in the language now on the screen; in a component, prefer `useT()`. */
export const t: Translate = Object.assign(((key: string, params?: Params) => (translator(current) as (key: string, params?: Params) => string)(key, params)) as Translate, {
  rich: (key: Key, parts: Record<string, ReactNode>) => translator(current).rich(key, parts),
});

const subscribe = (heard: () => void): (() => void) => {
  listeners.add(heard);
  return () => listeners.delete(heard);
};

/** The translate function for a component; it draws again, with a new function, when the language changes. */
export function useT(): Translate {
  return translator(useSyncExternalStore(subscribe, language));
}

/** The language, for the choice that changes it. */
export function useLanguage(): [Language, (next: Language) => void] {
  return [useSyncExternalStore(subscribe, language), setLanguage];
}
