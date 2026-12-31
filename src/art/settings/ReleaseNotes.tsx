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
import { compareVersions, isPrerelease, readVersion } from '@/api/versions';
import { locale, useT } from '@/i18n';
import { useApi } from '@/state/ServerContext';

/** Whose notes, and which: those after `from` up to `to`, or without `from` those of `to` alone. */
export type NotesAsked = { part: NotedPart; from: string | null; to: string };

const REPOS: Record<NotedPart, string> = { core: 'sonn-audio/core', sonnUi: 'sonn-audio/sonnui', speakers: 'sonn-audio/sonn-client' };

/** The releases an update brings; a beta among them only for who runs or takes one. */
function between(releases: ReleaseNotes[], { from, to }: NotesAsked): ReleaseNotes[] {
  if (!from) return releases.filter((release) => release.version === to);
  const betas = isPrerelease(from) || isPrerelease(to);
  return releases
    .filter((release) => compareVersions(release.version, from) > 0 && compareVersions(release.version, to) <= 0 && (betas || !release.prerelease))
    .sort((a, b) => compareVersions(b.version, a.version));
}

export function ReleaseNotesPage({ part, from, to }: NotesAsked) {
  const api = useApi();
  const t = useT();
  const [releases, setReleases] = useState<ReleaseNotes[] | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    setReleases(null);
    api.releaseNotes(part).then(
      (read) => live && setReleases(read),
      () => live && setReleases('failed'),
    );
    return () => {
      live = false;
    };
  }, [api, part]);

  if (releases === null) {
    return (
      <span className="cx-first-say cx-first-wait" role="status">
        <i aria-hidden="true" />
        {t('updates.notes.reading')}
      </span>
    );
  }
  const shown = releases === 'failed' ? [] : between(releases, { part, from, to });
  if (shown.length === 0) {
    return (
      <p className="cx-rel">
        {t('updates.notes.notRead')}{' '}
        <a href={`https://github.com/${REPOS[part]}/releases/tag/v${to.replace(/^v/i, '')}`} target="_blank" rel="noreferrer">
          {t('updates.notes.onGitHub')}
        </a>
      </p>
    );
  }
  return (
    <>
      {shown.map((release) => {
        const blocks = read(release.notes);
        return (
          <section key={release.version}>
            <span className="cx-sx-lbl">
              {readVersion(release.version).number}
              {release.publishedAt && <span className="cx-rel-date">{new Date(release.publishedAt).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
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

/** What a release tool writes around the words: its own title, commits, comparisons. */
function written(notes: string): string[] {
  return notes
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((line) => !/^#+\s*\[?v?\d+\.\d+\.\d+/.test(line) && !/^\*\*Full Changelog\*\*/i.test(line))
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
