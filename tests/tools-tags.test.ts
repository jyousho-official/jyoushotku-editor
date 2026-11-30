import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { serialize } from '../src/markdown';
import { work } from './helpers';

const frontmatter = (md: string) => parse(md.split('---\n')[1]) as Record<string, unknown>;

describe('tags are a dedicated field, not derived from 使用した技術・ツール', () => {
  it('keeps tools bullets in the body and writes article.tags as frontmatter tags', () => {
    const article = work(['p.png']);
    article.tags = ['展示'];
    article.blocks.tools = [{
      key: 't', type: 'bullets',
      items: ['Unity', 'Blender', 'Unity'].map((text, i) => ({
        key: 'ti' + i, runs: [{ type: 'text' as const, text }],
      })),
    }];
    const md = serialize(article);
    expect(frontmatter(md).tags).toEqual(['展示']);
    expect(md).toMatch(/## 使用した技術・ツール\n\n- Unity\n- Blender\n- Unity\n/);
  });
});
