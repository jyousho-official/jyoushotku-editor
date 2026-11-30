import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { imageNameError, loadImage, nameError, validate } from '../src/article';
import { exportArchive, importArchive } from '../src/archive';
import { png, work } from './helpers';

const nfc = 'が.png';
const nfd = nfc.normalize('NFD');

function siteZip(names: { ref: string; entry: string }[]) {
  const refs = names.map(({ ref }, i) => `![a${i}](/images/works/sky2026/${encodeURIComponent(ref)})`).join('\n\n');
  const md = `---\ntitle: "t"\ndescription: "d"\npublishedAt: "2026-11-29"\ndraft: true\nteam:\n  - "cg"\n---\n\n${refs}\n\n## 作品概要\n\nov\n\n## 使用した技術・ツール\n\n- T\n\n## 工夫した点\n\n- D\n`;
  const items: Zippable = { 'src/content/works/sky2026.md': strToU8(md) };
  for (const { entry } of names) items[`public/images/works/sky2026/${entry}`] = [png, { level: 0 }];
  return new File([zipSync(items) as Uint8Array<ArrayBuffer>], '解凍厳禁_sky2026.zip');
}

describe('image names that collide on Windows/macOS', () => {
  it('validation rejects names that differ only in case', () => {
    const issues = validate(work(['P.png', 'p.png']));
    expect(issues.some((issue) => issue.field === 'images')).toBe(true);
  });

  it('validation rejects NFC/NFD variants of the same name', () => {
    const issues = validate(work([nfc, nfd]));
    expect(issues.some((issue) => issue.field === 'images')).toBe(true);
  });

  it('export refuses a case-only collision instead of writing both files', async () => {
    await expect(exportArchive(work(['P.png', 'p.png']))).rejects.toThrow(/大文字・小文字/);
  });

  it('loadImage stores the NFC form of the file name', async () => {
    const loaded = await loadImage(nfd, new Blob([png]));
    expect(loaded.name).toBe(nfc);
  });

  it('archive import normalizes NFD names to NFC', async () => {
    const article = await importArchive(siteZip([{ ref: nfd, entry: nfd }]));
    expect(article.images.map((image) => image.name)).toEqual([nfc]);
    expect(article.blocks.intro.map((block) => block.type === 'image' && block.name)).toEqual([nfc]);
  });

  it('archive import rejects two used images that differ only in case', async () => {
    await expect(importArchive(siteZip([{ ref: 'P.png', entry: 'P.png' }, { ref: 'p.png', entry: 'p.png' }])))
      .rejects.toThrow(/大文字・小文字/);
  });

  it('distinct names still export and re-import (regression)', async () => {
    const site = await exportArchive(work(['a-b.png', 'c.png']));
    expect(site.name).toBe('sky2026.zip');
    const bytes = await site.blob.arrayBuffer();
    expect(Object.keys(unzipSync(new Uint8Array(bytes))).sort()).toEqual([
      'public/images/works/sky2026/a-b.png', 'public/images/works/sky2026/c.png', 'src/content/works/sky2026.md',
    ]);
    const back = await importArchive(new File([bytes], site.name));
    expect(back.id).toBe('sky2026');
    expect(back.images.map((image) => image.name)).toEqual(['a-b.png', 'c.png']);
  });

  it('still recognizes an old review ZIP by its contents', async () => {
    const bytes = zipSync({ 'sky2026.md': strToU8('review'), 'images/': new Uint8Array() });
    await expect(importArchive(new File([bytes as Uint8Array<ArrayBuffer>], 'renamed.zip')))
      .rejects.toThrow(/確認用ZIP/);
  });
});

const spaceMessage = (name: string) =>
  `「${name}」のファイル名にスペースが含まれています。スペースを消すか _ や - に変えてから選び直してください。`;

describe('image names must not contain spaces', () => {
  it('nameError still allows a mid-name ASCII space so article IDs are unchanged', () => {
    expect(nameError('a b.png')).toBe('');
  });

  it.each(['a b.png', 'a\u3000b.png', 'a\tb.png', 'a\u00A0b.png'])('rejects %j on insert (loadImage)', async (name) => {
    expect(imageNameError(name)).toBe(spaceMessage(name));
    await expect(loadImage(name, new Blob([png]))).rejects.toThrow(spaceMessage(name));
  });

  it.each(['a b.png', 'a\u3000b.png', 'a\u00A0b.png'])('rejects %j in a ZIP archive', async (name) => {
    await expect(importArchive(siteZip([{ ref: name, entry: name }]))).rejects.toThrow(spaceMessage(name));
  });

  it('validate rejects a work whose cover image name has a space', () => {
    const issues = validate(work(['a b.png']));
    expect(issues.map((issue) => issue.message)).toContain(spaceMessage('a b.png'));
  });
});
