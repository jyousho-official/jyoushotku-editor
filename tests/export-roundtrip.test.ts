import { describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { exportArchive, importArchive } from '../src/archive';
import { news, png, text, work } from './helpers';

const drift = vi.hoisted(() => ({ on: false }));
vi.mock('../src/markdown', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/markdown')>();
  return {
    ...original,
    deserialize: (...args: Parameters<typeof original.deserialize>) => {
      const article = original.deserialize(...args);
      if (drift.on) article.title += '（変化）';
      return article;
    },
  };
});

describe('export round-trip check', () => {
  it('stops when the re-read document would serialize differently', async () => {
    drift.on = true;
    await expect(exportArchive(work(['p.png']))).rejects.toThrow(/一致しない/);
  });
  it('exports normally when the document is stable', async () => {
    drift.on = false;
    await expect(exportArchive(work(['p.png']))).resolves.toMatchObject({ name: 'sky2026.zip', blob: expect.any(Blob) });
  });

  it('reopens a work whose cover is only in frontmatter and writes it back as image', async () => {
    const archive = await exportArchive(work(['p.png']));
    const entries = unzipSync(new Uint8Array(await archive.blob.arrayBuffer()));
    const markdown = 'src/content/works/sky2026.md';
    const original = strFromU8(entries[markdown]).replace(/^image: ".*"\nimageAlt: ".*"\n/m, '');
    entries[markdown] = strToU8(original.replace('\n---\n',
      '\nimage: "/images/works/sky2026/old-cover.png"\nimageAlt: "旧カバー"\n---\n\n![alt](/images/works/sky2026/p.png)'));
    entries['public/images/works/sky2026/old-cover.png'] = png;
    const article = await importArchive(new File([zipSync(entries) as Uint8Array<ArrayBuffer>], archive.name));
    expect(article.images.map((image) => image.name).sort()).toEqual(['old-cover.png', 'p.png']);
    expect(article.blocks.intro).toMatchObject([
      { type: 'image', name: 'old-cover.png', alt: '旧カバー' },
      { type: 'image', name: 'p.png' },
    ]);
    const updated = await exportArchive(article);
    const files = unzipSync(new Uint8Array(await updated.blob.arrayBuffer()));
    const md = strFromU8(files[markdown]);
    expect(md).toMatch(/^image: "\/images\/works\/sky2026\/old-cover\.png"$/m);
    expect(md).toMatch(/^imageAlt: "旧カバー"$/m);
    expect(Object.keys(files).sort()).toEqual([
      markdown, 'public/images/works/sky2026/old-cover.png', 'public/images/works/sky2026/p.png',
    ].sort());
  });

  it.each(['works', 'news'] as const)('exports %s for publication even when an old ZIP was marked as a draft', async (kind) => {
    const article = kind === 'works' ? work(['p.png']) : news([text('body', '本文')], ['p.png']);
    const archive = await exportArchive(article);
    const entries = unzipSync(new Uint8Array(await archive.blob.arrayBuffer()));
    const md = 'src/content/' + kind + '/' + archive.name.replace(/\.zip$/, '.md');
    const original = strFromU8(entries[md]);
    expect(original).not.toMatch(/^(draft|featured):/m);

    const legacy = '\ndraft: true' + (kind === 'works' ? '\nfeatured: true' : '');
    entries[md] = strToU8(original.replace('\n---\n', legacy + '\n---\n'));
    const reopened = await importArchive(new File([zipSync(entries) as Uint8Array<ArrayBuffer>], archive.name));
    const updated = await exportArchive(reopened);
    const files = unzipSync(new Uint8Array(await updated.blob.arrayBuffer()));
    expect(strFromU8(files[md])).toBe(original);
  });

  it('uses the existing news identifier and reopens the exported archive', async () => {
    const article = news([text('body', '本文')], ['cover.png']);
    const archive = await exportArchive(article);
    expect(archive.name).toBe(article.id + '.zip');
    const reopened = await importArchive(new File([archive.blob], archive.name));
    expect(reopened.id).toBe(article.id);
    expect(reopened.blocks.body).toMatchObject([{ type: 'paragraph', runs: [{ text: '本文' }] }]);
  });
});
