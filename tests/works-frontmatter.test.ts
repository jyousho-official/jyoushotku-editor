import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync, zipSync, strToU8 } from 'fflate';
import { parse } from 'yaml';
import { formatCreators, parseCreators, validate, type Work } from '../src/article';
import { exportArchive, importArchive } from '../src/archive';
import { serialize, deserialize } from '../src/markdown';
import { png, work } from './helpers';

const frontmatter = (md: string) => parse(md.split('---\n')[1]) as Record<string, unknown>;

function siteFiles(id: string, names: string[]) {
  return new Set(names.map((name) => `public/images/works/${id}/${name}`));
}

describe('creators, tags, and cover frontmatter', () => {
  it('joins and splits creator names the way existing site articles do', () => {
    expect(formatCreators(['わたりく', ' じょにー ', '', 'NNJ'])).toBe('わたりく、じょにー、NNJ');
    expect(parseCreators('わたりく、じょにー、NNJ、KAJU、くろろ')).toEqual(['わたりく', 'じょにー', 'NNJ', 'KAJU', 'くろろ']);
    expect(parseCreators('A, B，C')).toEqual(['A', 'B', 'C']);
    expect(parseCreators('  ')).toEqual(['']);
  });

  it('requires at least one creator and one tag, and rejects duplicates or comma-filled names', () => {
    const article = work(['p.png']);
    article.creators = ['', '  '];
    article.tags = [];
    const missing = validate(article).map((issue) => issue.message);
    expect(missing).toEqual(expect.arrayContaining([
      '制作者を1つ以上入力してください。',
      'タグを1つ以上入力してください。',
    ]));
    article.creators = ['わたりく', 'わたりく'];
    article.tags = ['Unity', 'Unity'];
    const dup = validate(article).map((issue) => issue.message);
    expect(dup).toEqual(expect.arrayContaining([
      '制作者「わたりく」が重複しています。',
      'タグ「Unity」が重複しています。',
    ]));
    article.creators = ['わたりく、じょにー'];
    article.tags = ['Unity'];
    expect(validate(article).map((issue) => issue.message)).toEqual(expect.arrayContaining([
      '制作者「わたりく、じょにー」に区切り文字を含めないでください。1人ずつ入力してください。',
    ]));
  });

  it('writes creator as a joined string, tags from the dedicated field, and cover as image/imageAlt', () => {
    const article = work(['cover.png', 'extra.png']);
    article.creators = ['わたりく', '', 'じょにー', '  '];
    article.tags = ['Unity', '', 'Blender'];
    article.blocks.intro[0].type === 'image' && (article.blocks.intro[0].alt = 'カバー写真');
    const md = serialize(article);
    expect(frontmatter(md)).toMatchObject({
      creator: 'わたりく、じょにー',
      tags: ['Unity', 'Blender'],
      image: '/images/works/sky2026/cover.png',
      imageAlt: 'カバー写真',
    });
    expect(md).not.toMatch(/^!\[カバー写真\]/m);
    expect(md).toContain('![alt](/images/works/sky2026/extra.png)');
    expect(md).toContain('## 作品概要');
    expect(md).toContain('## 使用した技術・ツール');
  });

  it('does not derive tags from 使用した技術・ツール bullets', () => {
    const article = work(['p.png']);
    article.tags = ['展示', 'ゲーム'];
    article.blocks.tools = [{
      key: 't', type: 'bullets',
      items: ['Unity', 'Blender'].map((text, i) => ({ key: 'ti' + i, runs: [{ type: 'text' as const, text }] })),
    }];
    const md = serialize(article);
    expect(frontmatter(md).tags).toEqual(['展示', 'ゲーム']);
    expect(md).toContain('## 使用した技術・ツール\n\n- Unity\n- Blender\n');
  });

  it('round-trips two creators, tags, and a cover that is omitted from the body', async () => {
    const article = work(['cover.png', 'extra.png']);
    article.creators = ['わたりく', 'じょにー'];
    article.tags = ['Unity', 'Blender'];
    article.blocks.intro[0].type === 'image' && (article.blocks.intro[0].alt = '表紙');
    const archive = await exportArchive(article);
    const files = unzipSync(new Uint8Array(await archive.blob.arrayBuffer()));
    const md = strFromU8(files['src/content/works/sky2026.md']);
    expect(frontmatter(md).image).toBe('/images/works/sky2026/cover.png');
    expect(md).not.toContain('![表紙](/images/works/sky2026/cover.png)');
    const back = await importArchive(new File([archive.blob], archive.name)) as Work;
    expect(back.creators).toEqual(['わたりく', 'じょにー']);
    expect(back.tags).toEqual(['Unity', 'Blender']);
    expect(back.blocks.intro).toMatchObject([
      { type: 'image', name: 'cover.png', alt: '表紙' },
      { type: 'image', name: 'extra.png' },
    ]);
    expect(serialize(back)).toBe(md);
  });

  it('imports a site-like article whose cover is only in frontmatter', () => {
    const md = `---
title: "t"
description: "d"
publishedAt: "2026-11-29"
team:
  - "cg"
creator: "わたりく、じょにー"
tags:
  - "Unity"
image: "/images/works/sky2026/cover.png"
imageAlt: "表紙"
---

## 作品概要

ov

## 使用した技術・ツール

- T

## 工夫した点

- D
`;
    const article = deserialize('works', 'sky2026', md, siteFiles('sky2026', ['cover.png'])) as Work;
    expect(article.creators).toEqual(['わたりく', 'じょにー']);
    expect(article.tags).toEqual(['Unity']);
    expect(article.blocks.intro).toMatchObject([{ type: 'image', name: 'cover.png', alt: '表紙' }]);
    expect(article.blocks.tools.some((block) => 'items' in block && block.items.some((item) =>
      item.runs.some((run) => run.type === 'text' && run.text === 'Unity')))).toBe(false);
  });

  it('does not duplicate the cover when the first body image is the same file', () => {
    const md = `---
title: "t"
description: "d"
publishedAt: "2026-11-29"
team:
  - "cg"
creator: "作者"
tags:
  - "tag"
image: "/images/works/sky2026/p.png"
imageAlt: "表紙"
---

![本文側](/images/works/sky2026/p.png)

## 作品概要

ov

## 使用した技術・ツール

- T

## 工夫した点

- D
`;
    const article = deserialize('works', 'sky2026', md, siteFiles('sky2026', ['p.png'])) as Work;
    expect(article.blocks.intro).toMatchObject([{ type: 'image', name: 'p.png', alt: '表紙' }]);
  });

  it('keeps a later body occurrence of the cover and still prepends it as the first intro image', () => {
    const md = `---
title: "t"
description: "d"
publishedAt: "2026-11-29"
team:
  - "cg"
creator: "作者"
tags:
  - "tag"
image: "/images/works/sky2026/stage1.png"
imageAlt: "ステージ"
---

![敵](/images/works/sky2026/enemy.png)

![ステージ](/images/works/sky2026/stage1.png)

## 作品概要

ov

## 使用した技術・ツール

- T

## 工夫した点

- D
`;
    const article = deserialize('works', 'sky2026', md, siteFiles('sky2026', ['stage1.png', 'enemy.png'])) as Work;
    expect(article.blocks.intro).toMatchObject([
      { type: 'image', name: 'stage1.png', alt: 'ステージ' },
      { type: 'image', name: 'enemy.png', alt: '敵' },
      { type: 'image', name: 'stage1.png', alt: 'ステージ' },
    ]);
  });

  it('fills tags from frontmatter and leaves 使用した技術・ツール alone on a legacy archive', async () => {
    const md = `---
title: "t"
description: "d"
publishedAt: "2026-11-29"
team:
  - "cg"
tags:
  - "Unity"
  - "動画"
---

![a](/images/works/sky2026/p.png)

## 作品概要

ov

## 使用した技術・ツール

- Unity
- Blender

## 工夫した点

- D
`;
    const file = new File([zipSync({
      'src/content/works/sky2026.md': strToU8(md),
      'public/images/works/sky2026/p.png': [png, { level: 0 }],
    }) as Uint8Array<ArrayBuffer>], 'sky2026.zip');
    const article = await importArchive(file) as Work;
    expect(article.tags).toEqual(['Unity', '動画']);
    const tools = article.blocks.tools[0];
    expect('items' in tools && tools.items.map((item) => item.runs.map((run) => run.type === 'text' ? run.text : '').join(''))).toEqual(['Unity', 'Blender']);
    expect(frontmatter(serialize(article)).tags).toEqual(['Unity', '動画']);
  });
});
