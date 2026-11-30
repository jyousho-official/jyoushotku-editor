import { describe, expect, it } from 'vitest';
import { runText } from '../src/article';
import { deserialize, serialize } from '../src/markdown';
import { image, news, text, work } from './helpers';

const cases = [
  '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', 'a\\\nb', 'a\\', '  leading', 'trailing  ', '  both  edges  ', '\t  tab \t',
  '# head', '1. num', '- dash', '> quote', '```\ncode\n```', '&amp; &lt; &#x41;', 'a\n\n\nb\n', '**bold** _i_ ~~s~~',
  '[x](javascript:alert(1))', 'https://example.com/a_b', 'line1\n    indented', '<!-- c -->', '\tTab', 'a  \nb', '---',
  '|a|b|\n|-|-|', 'x\n#y', '\\<br>', 'www.example.com', '"quoted" -- ...', 'a<br>b', '\n\nfirst blank',
];

describe('body text round-trips as literal text', () => {
  it('preserves a body image inserted before the first line of a news item', () => {
    const article = news([image('body', 'body.png'), text('p', '本文')], ['top.png', 'body.png']);
    const md = serialize(article);
    const back = deserialize('news', article.id, md,
      new Set(['top.png', 'body.png'].map((name) => 'public/images/news/' + article.id + '/' + name)));
    expect(back.blocks.intro).toMatchObject([{ type: 'image', name: 'top.png' }]);
    expect(back.blocks.body).toMatchObject([{ type: 'image', name: 'body.png' }, { type: 'paragraph' }]);
    expect(serialize(back)).toBe(md);
  });

  it('can reopen older exports with encoded spaces and save them as literal spaces', () => {
    const value = '  先頭と末尾  ';
    const article = news([text('b', value)], ['a-b.png']);
    const md = serialize(article);
    expect(md).toContain(value);
    const old = md.replace('<span></span>' + value + '<span></span>', '&#x20; 先頭と末尾 &#x20;');
    expect(old).toContain('&#x20;');
    const back = deserialize('news', article.id, old, new Set(['public/images/news/' + article.id + '/a-b.png']));
    expect(serialize(back)).toBe(md);
  });

  it('keeps spaces at the edges of work list items', () => {
    const article = work(['a-b.png']);
    const value = '  技術  ツール  ';
    article.blocks.tools = [{ key: 'tools', type: 'bullets', items: [{ key: 'tool', runs: [{ type: 'text', text: value }] }] }];
    const md = serialize(article);
    expect(md).toContain(value);
    expect(md).not.toContain('&#x20;');
    const reopened = deserialize('works', 'sky2026', md, new Set(['public/images/works/sky2026/a-b.png']));
    const list = reopened.blocks.tools[0];
    expect('items' in list && runText(list.items[0].runs)).toBe(value);
  });

  it('treats intentionally pasted character references and HTML as literal text', () => {
    const value = '  &#x20; <span></span>  ';
    const article = news([text('b', value)], ['a-b.png']);
    const md = serialize(article);
    const back = deserialize('news', article.id, md, new Set(['public/images/news/' + article.id + '/a-b.png']));
    expect(back.blocks.body[0]).toMatchObject({ type: 'paragraph' });
    const block = back.blocks.body[0];
    expect('runs' in block && runText(block.runs)).toBe(value);
  });

  it.each(cases)('%j', (value) => {
    const alt = 'x](javascript:alert(1)) <b>';
    const article = news([text('b', value)], ['a-b.png']);
    article.blocks.intro = [image('intro', 'a-b.png', alt)];
    const md = serialize(article);
    expect(md).not.toMatch(/(^|[^\\])<(script|img|!--)/m);
    expect(md).not.toContain('&#x20;');
    const back = deserialize('news', article.id, md, new Set([`public/images/news/${article.id}/a-b.png`]));
    const body = back.blocks.body.map((block) => 'runs' in block ? runText(block.runs) : '').join('\n\n');
    expect(body).toBe(value);
    expect(back.blocks.intro[0]).toMatchObject({ type: 'image', alt });
  });
});
