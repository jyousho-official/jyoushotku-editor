import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { parse } from 'yaml';
import { runText, type Work } from '../src/article';
import { exportArchives, importArchive } from '../src/archive';
import { serialize } from '../src/markdown';
import { png, work } from './helpers';

const toolItems = (article: Work) => article.blocks.tools.flatMap((block) => 'items' in block ? block.items.map((item) => runText(item.runs)) : []);
const frontmatter = (md: string) => parse(md.split('---\n')[1]) as Record<string, unknown>;

function legacyZip(tags: string[], tools: string) {
  const md = `---\ntitle: "t"\ndescription: "d"\npublishedAt: "2026-11-29"\ndraft: false\nteam:\n  - "cg"\n` +
    `tags:\n${tags.map((tag) => `  - "${tag}"`).join('\n')}\n---\n\n![a](/images/works/sky2026/p.png)\n\n` +
    `## 作品概要\n\nov\n\n## 使用した技術・ツール\n\n${tools}\n\n## 工夫した点\n\n- D\n`;
  return new File([zipSync({
    'src/content/works/sky2026.md': strToU8(md),
    'public/images/works/sky2026/p.png': [png, { level: 0 }],
  }) as Uint8Array<ArrayBuffer>], '解凍厳禁_sky2026.zip');
}

describe('tags and 使用した技術・ツール are one field', () => {
  it('legacy archive: tags missing from the tools list are appended, duplicates dropped, order kept', async () => {
    const article = await importArchive(legacyZip(['Unity', 'Blender', '動画'], '- Unity\n- Blender\n- CLIP STUDIO PAINT')) as Work;
    expect(toolItems(article)).toEqual(['Unity', 'Blender', 'CLIP STUDIO PAINT', '動画']);
    const md = serialize(article, false);
    expect(frontmatter(md).tags).toEqual(['Unity', 'Blender', 'CLIP STUDIO PAINT', '動画']);
    expect(md).toContain('## 使用した技術・ツール\n\n- Unity\n- Blender\n- CLIP STUDIO PAINT\n- 動画\n');
  });

  it('legacy archive with prose tools keeps the prose and every tag', async () => {
    const article = await importArchive(legacyZip(['Live2D', 'Ollama'], 'プログラミング: Claude Code<br>\nAI: Ollama')) as Work;
    // `<br>` followed by a source newline was already read as a blank line before this change.
    expect(toolItems(article)).toEqual(['プログラミング: Claude Code\n\nAI: Ollama', 'Live2D', 'Ollama']);
  });

  it('export writes tools as body bullets and as de-duplicated frontmatter tags', async () => {
    const article = work(['p.png']);
    article.blocks.tools = [{ key: 't', type: 'bullets', items: ['Unity', 'Blender', 'Unity', '', 'Web\nAPI'].map((text, i) => ({
      key: 'ti' + i, runs: [{ type: 'text' as const, text }],
    })) }];
    const md = serialize(article, false);
    expect(frontmatter(md).tags).toEqual(['Unity', 'Blender', 'Web API']);
    expect(md).toMatch(/## 使用した技術・ツール\n\n- Unity\n- Blender\n- Unity\n- Web<br>API\n/);
    const [, site] = await exportArchives(article);
    const back = await importArchive(new File([await site.blob.arrayBuffer()], site.name)) as Work;
    expect(serialize(back, false)).toBe(md);
  });
});
