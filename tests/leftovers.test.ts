import { describe, expect, it } from 'vitest';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { toString } from 'mdast-util-to-string';
import type { RootContent } from 'mdast';
import { nameError, validate } from '../src/article';
import { deserialize, serialize } from '../src/markdown';
import { work } from './helpers';

// Same rule as the official site's src/plugins/work-url.mjs at the reference commit.
const URL_ONLY = /^https?:\/\/\S+$/;
function siteButtonUrl(md: string, withGfm: boolean): string {
  const body = md.slice(md.indexOf('\n---\n') + 5);
  const nodes: RootContent[] = (withGfm
    ? fromMarkdown(body, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })
    : fromMarkdown(body)).children;
  const heading = nodes.findIndex((node) => node.type === 'heading' && node.depth === 2 && toString(node).trim() === 'URL');
  const text = toString(nodes[heading + 1]).trim();
  return URL_ONLY.test(text) ? text : '';
}

describe('work URL as read by the site plugin', () => {
  it.each(['https://ex.com/?a=1&copy;=2', 'https://ex.com/?a=1&amp;b=2', 'https://youtu.be/x?si=a&t=10', 'https://example.com/a_b'])('%s', (url) => {
    const article = work(['p.png']);
    article.workUrl = url;
    const md = serialize(article, false);
    // Satteri's GFM settings are not visible from here, so the button URL must survive both parser modes.
    expect(siteButtonUrl(md, true)).toBe(url);
    expect(siteButtonUrl(md, false)).toBe(url);
    const back = deserialize('works', 'sky2026', md, new Set(['public/images/works/sky2026/p.png'])) as typeof article;
    expect(back.workUrl).toBe(url);
  });
});

describe('file name length', () => {
  it('rejects names over 200 UTF-8 bytes', () => {
    expect(nameError('あ'.repeat(66) + '.png')).toMatch(/200バイト/);
  });
  it('accepts names up to the limit', () => {
    expect(nameError('あ'.repeat(65) + '.png')).toBe('');
  });
});

describe('validation order follows the screen', () => {
  it('ID before date, sections before URL, image shelf last', () => {
    const article = work(['p.png']);
    Object.assign(article, { id: '', publishedAt: '', team: [], workUrl: 'ftp://x', cover: 'gone.png' });
    article.blocks.tools = [];
    const fields = validate(article).map((issue) => issue.field);
    expect(fields).toEqual(['article-id', 'publishedAt', 'team', 'section-tools', 'workUrl', 'cover']);
  });
});
