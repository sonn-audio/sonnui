/**
 * What changed, read where the update is taken.
 *
 * The notes of a release as they were written, set in the player's own type: every release between
 * the version that runs and the one that is ready, newest first, or of one version alone. The server
 * reads them from GitHub; a server from before it could leads there instead.
 *
 * They are markdown, of which releases use little: headings, lists, bold, code and links. That much is
 * read here, as elements and never as html.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { NotedPart, ReleaseNotes } from '@/api/client';
import { compareVersions, isDevBuild, isPrerelease, readVersion } from '@/api/versions';
import { locale, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/** Whose notes, and which: those after `from` up to `to`, or without `from` those of `to` alone. */
export type NotesAsked = { part: NotedPart; from: string | null; to: string };

const REPOS: Record<string, string> = { core: 'sonn-audio/core', sonnUi: 'sonn-audio/sonnui', speakers: 'sonn-audio/sonn-client' };

/** Where its releases stand on GitHub. A component's repository has the name of its package, and not every version of it a release. */
function onGitHub(part: NotedPart, version: string): string {
  const repo = REPOS[part];
  if (!repo) return `https://github.com/${part.replace(/^component:@?/, '')}/releases`;
  return `https://github.com/${repo}/${isDevBuild(version) ? 'commits/dev' : `releases/tag/v${version.replace(/^v/i, '')}`}`;
}

/** The releases between two versions, as last read: the points in the list and the page after them are one reading. */
const kept = new Map<string, ReleaseNotes[]>();

/** The notes asked for: null while they are read, `failed` when they cannot be. */
function useReleases(asked: NotesAsked): ReleaseNotes[] | 'failed' | null {
  const api = useApi();
  const { part, from, to } = asked;
  const key = `${part} ${from ?? ''} ${to}`;
  const [found, setFound] = useState<{ key: string; releases: ReleaseNotes[] | 'failed' } | null>(null);
  useEffect(() => {
    if (kept.has(key)) return undefined;
    let live = true;
    api.releaseNotes(part, from, to).then(
      (all) => {
        const releases = between(all, { part, from, to });
        if (releases.length > 0) kept.set(key, releases);
        if (live) setFound({ key, releases: releases.length > 0 ? releases : 'failed' });
      },
      () => live && setFound({ key, releases: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [api, key, part, from, to]);
  return kept.get(key) ?? (found?.key === key ? found.releases : null);
}

/** How many of its points stand at a part that is ready; the rest is on its page. */
const POINTS = 3;
/** How many of its subjects, when there are many. */
const SUBJECTS = 5;

/**
 * What an update brings, in a few lines: its first points, or what it is about when the notes are a
 * long read under headings. Nothing while they are read or when they cannot be.
 */
export function Points(asked: NotesAsked) {
  const t = useT();
  const releases = useReleases(asked);
  if (releases === null || releases === 'failed') return null;
  const blocks = releases.flatMap((release) => read(release.notes));
  const heads = [...new Set(blocks.flatMap((block) => (block.is === 'head' && !/^(new|fixed|features|bug fixes|other|performance improvements)$/i.test(block.text) ? [block.text] : [])))];
  if (heads.length > POINTS) {
    const named = heads.length > SUBJECTS + 1 ? [...heads.slice(0, SUBJECTS), t('updates.notes.subjects', { count: heads.length - SUBJECTS })] : heads;
    return <span className="cx-upd-points">{t('updates.notes.about', { what: new Intl.ListFormat(locale()).format(named) })}</span>;
  }
  const points = blocks.flatMap((block) => (block.is === 'list' ? block.items : []));
  if (points.length === 0) return null;
  return (
    <span className="cx-upd-points">
      {points.slice(0, POINTS).map((point, at) => (
        <span key={at} className="cx-upd-point">
          {plain(point)}
        </span>
      ))}
      {points.length > POINTS && <span className="cx-upd-rest">{t('updates.notes.more', { count: points.length - POINTS })}</span>}
    </span>
  );
}

/** A point as bare words, its first sentence: it stands in a button, where a link cannot. */
function plain(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').replace(/([.!?]) [A-Z].*$/, '$1');
}

/** The releases an update brings; a beta among them only for who runs or takes one. */
function between(releases: ReleaseNotes[], { from, to }: NotesAsked): ReleaseNotes[] {
  // Between dev builds the server compared for us: one answer, by the version it leads to.
  if (isDevBuild(to) || (from && isDevBuild(from))) return releases.filter((release) => release.version === to);
  if (!from) return releases.filter((release) => release.version === to);
  const betas = isPrerelease(from) || isPrerelease(to);
  return releases
    .filter((release) => compareVersions(release.version, from) > 0 && compareVersions(release.version, to) <= 0 && (betas || !release.prerelease))
    .sort((a, b) => compareVersions(b.version, a.version));
}

/** When it came out; a dev build says so in its version. */
function when(release: ReleaseNotes): Date | null {
  return release.publishedAt ? new Date(release.publishedAt) : readVersion(release.version).built;
}

export function ReleaseNotesPage({ part, from, to }: NotesAsked) {
  const t = useT();
  const releases = useReleases({ part, from, to });

  if (releases === null) {
    return (
      <span className="cx-first-say cx-first-wait" role="status">
        <i aria-hidden="true" />
        {t('updates.notes.reading')}
      </span>
    );
  }
  if (releases === 'failed') {
    return (
      <p className="cx-rel">
        {t('updates.notes.notRead')}{' '}
        <a href={onGitHub(part, to)} target="_blank" rel="noreferrer">
          {t('updates.notes.onGitHub')}
        </a>
      </p>
    );
  }
  return (
    <>
      {releases.map((release) => {
        const blocks = read(release.notes);
        return (
          <section key={release.version}>
            <span className="cx-sx-lbl">
              {isDevBuild(release.version) ? t('updates.devBuild') : readVersion(release.version).number}
              {when(release) && <span className="cx-rel-date">{when(release)?.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
            </span>
            <div className="cx-rel">{blocks.length > 0 ? blocks.map(draw) : <p>{t('updates.notes.none')}</p>}</div>
          </section>
        );
      })}
    </>
  );
}

// --- the markdown of a release ---------------------------------------------------

type Block = { is: 'head'; text: string } | { is: 'text'; text: string } | { is: 'code'; text: string } | { is: 'list'; items: string[] };

/** Without what stands around the words: a release tool's title, commits and comparisons, and the core it needs, which the server sees to. */
function written(notes: string): string[] {
  return notes
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((line) => !/^#+\s*\[?v?\d+\.\d+\.\d+/.test(line) && !/^\*\*Full Changelog\*\*/i.test(line) && !/^Needs (server )?core \S+ or later\.$/.test(line.trim()))
    .map((line) => line.replace(/\s*\(\[[0-9a-f]{7,40}\]\([^)]*\)\)(, closes .*)?$/i, ''));
}

function read(notes: string): Block[] {
  const blocks: Block[] = [];
  let code: string[] | null = null;
  /* Whether the line before was empty: then text starts anew instead of going on. */
  let apart = true;
  for (const line of written(notes)) {
    if (/^\s*```/.test(line)) {
      if (code) blocks.push({ is: 'code', text: code.join('\n') });
      code = code ? null : [];
      apart = true;
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const text = line.trim();
    const last = blocks[blocks.length - 1];
    const head = /^#{1,6}\s+(.*)$/.exec(text) ?? /^\*\*([^*]+)\*\*:?$/.exec(text);
    const item = /^[-*+]\s+(.*)$/.exec(text);
    if (!text || /^([-*_])\1{2,}$/.test(text)) {
      apart = true;
      continue;
    }
    if (head) blocks.push({ is: 'head', text: head[1] ?? '' });
    else if (item) {
      // A commit's scope says where in the code, not what changed.
      const words = (item[1] ?? '').replace(/^\*\*[\w-]+:\*\*\s*(.)/, (_, first: string) => first.toUpperCase());
      if (last?.is === 'list') last.items.push(words);
      else blocks.push({ is: 'list', items: [words] });
    } else if (!apart && last?.is === 'list') last.items.push(`${last.items.pop() ?? ''} ${text}`);
    else if (!apart && last?.is === 'text') last.text += ` ${text}`;
    else blocks.push({ is: 'text', text });
    apart = false;
  }
  if (code?.length) blocks.push({ is: 'code', text: code.join('\n') });
  // A heading with nothing under it is what was left of something else.
  return blocks.filter((block, at) => block.is !== 'head' || (blocks[at + 1] !== undefined && blocks[at + 1]?.is !== 'head'));
}

function draw(block: Block, at: number): ReactNode {
  if (block.is === 'list') {
    return (
      <ul key={at}>
        {block.items.map((item, n) => (
          <li key={n}>{inline(item)}</li>
        ))}
      </ul>
    );
  }
  if (block.is === 'head') return <h4 key={at}>{inline(block.text)}</h4>;
  if (block.is === 'code') return <pre key={at}>{block.text}</pre>;
  return <p key={at}>{inline(block.text)}</p>;
}

/** Bold, code and links within a line. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^)\s]+\))/).map((bit, at) => {
    const link = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/.exec(bit);
    if (link) {
      return (
        <a key={at} href={link[2]} target="_blank" rel="noreferrer">
          {link[1]}
        </a>
      );
    }
    if (/^\*\*[^*]+\*\*$/.test(bit)) return <b key={at}>{bit.slice(2, -2)}</b>;
    if (/^`[^`]+`$/.test(bit)) return <code key={at}>{bit.slice(1, -1)}</code>;
    return bit;
  });
}
