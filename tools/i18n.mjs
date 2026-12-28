#!/usr/bin/env node
/*
 * The other languages, kept in step with the English.
 *
 * The English files (`src/i18n/en/<part>/<screen>.json`) are the whole set. Every other language is
 * a folder beside them (`src/i18n/de/`) with the same files and the same keys, a key left empty
 * where its text is not written yet: the screen shows the English there, and whoever wants to help
 * finds every text to write in place, empty.
 *
 * This makes each language match the English again: a new key comes in empty, a key the English no
 * longer has goes, a file the English no longer has goes, and a plural gets the forms its language
 * needs. A written text is never touched. Then it says how far each language is, per screen, and
 * where a text's placeholders differ from the English (a `{count}` left out shows the wrong number).
 *
 * usage: node tools/i18n.mjs [--check]
 * --check changes nothing, and exits 1 when a language is out of step or a placeholder is wrong.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n');
const english = join(root, 'en');
const check = process.argv.includes('--check');
const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];

const files = (dir, base = dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? files(path, base) : name.endsWith('.json') ? [relative(base, path)] : [];
      })
    : [];
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const isPlural = (value) => value !== null && typeof value === 'object' && 'other' in value && Object.keys(value).every((key) => FORMS.includes(key));
const holes = (text) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].sort().join(',');
/* In a plural the number may be a word ("eine Zeile"), so `{count}` is not asked of it. */
const besidesCount = (text) => holes(text).split(',').filter((name) => name && name !== 'count').join(',');

let wrong = 0;

/* The English file's name is the key its texts are asked by (`log.json` → `log.title`): the other
   languages gather their files by name, so a file gathered under another name would be lost. */
for (const part of readdirSync(english).filter((name) => name.endsWith('.ts') && name !== 'index.ts')) {
  for (const [, name, file] of readFileSync(join(english, part), 'utf8').matchAll(/import (\w+) from '\.\/[^']*?([^/']+)\.json'/g)) {
    if (name !== file) {
      console.error(`en/${part}: ${file}.json is gathered as ${name}; name the file ${name}.json`);
      wrong += 1;
    }
  }
}

const languages = readdirSync(root).filter((name) => name !== 'en' && statSync(join(root, name)).isDirectory());

for (const language of languages) {
  const dir = join(root, language);
  const forms = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
  const counts = [];
  let changed = 0;

  /* One value of the English, matched by what the language has: written texts kept, the rest empty. */
  const match = (en, have, at, note) => {
    if (typeof en === 'string') {
      const text = typeof have === 'string' ? have : '';
      note.total += 1;
      if (text) {
        note.done += 1;
        if (holes(text) !== holes(en)) note.holes.push(at);
      }
      return text;
    }
    if (isPlural(en)) {
      const out = {};
      const given = have !== null && typeof have === 'object' ? have : {};
      for (const form of FORMS.filter((one) => forms.includes(one) || one === 'other')) out[form] = typeof given[form] === 'string' ? given[form] : '';
      note.total += 1;
      if (Object.values(out).every(Boolean)) {
        note.done += 1;
        if (Object.values(out).some((text) => besidesCount(text) !== besidesCount(en.other))) note.holes.push(at);
      }
      return out;
    }
    const out = {};
    const given = have !== null && typeof have === 'object' && !isPlural(have) ? have : {};
    for (const [key, value] of Object.entries(en)) out[key] = match(value, given[key], `${at}.${key}`, note);
    return out;
  };

  const wanted = files(english);
  for (const file of wanted) {
    const path = join(dir, file);
    const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
    const note = { done: 0, total: 0, holes: [] };
    const after = `${JSON.stringify(match(read(join(english, file)), before === null ? {} : JSON.parse(before), file.replace(/\.json$/, '').split('/').pop(), note), null, 2)}\n`;
    counts.push({ file, ...note });
    if (after !== before) {
      changed += 1;
      if (!check) {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, after);
      }
    }
  }
  for (const file of files(dir).filter((one) => !wanted.includes(one))) {
    changed += 1;
    if (!check) rmSync(join(dir, file));
  }

  const done = counts.reduce((sum, one) => sum + one.done, 0);
  const total = counts.reduce((sum, one) => sum + one.total, 0);
  console.log(`\n${language}: ${done} of ${total} texts written (${Math.floor((done / total) * 100)}%)`);
  for (const one of counts) console.log(`  ${String(one.done).padStart(4)} / ${String(one.total).padEnd(4)} ${one.file}`);
  for (const one of counts) {
    for (const at of one.holes) {
      console.error(`  ${language}/${one.file}: ${at} has other placeholders than the English`);
      wrong += 1;
    }
  }
  if (changed) {
    console.log(check ? `  ${changed} file(s) out of step with the English: run npm run i18n` : `  ${changed} file(s) brought in step with the English`);
    if (check) wrong += 1;
  }
}

process.exit(wrong ? 1 : 0);
