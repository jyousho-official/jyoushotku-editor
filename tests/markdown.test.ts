import { describe, expect, it } from 'vitest';
import { runText } from '../src/article';
import { deserialize, serialize } from '../src/markdown';
import { image, news, text } from './helpers';

const cases = [
  '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', 'a\\\nb', 'a\\', '  leading', 'trailing  ',
  '# head', '1. num', '- dash', '> quote', '```\ncode\n```', '&amp; &lt; &#x41;', 'a\n\n\nb\n', '**bold** _i_ ~~s~~',
  '[x](javascript:alert(1))', 'https://example.com/a_b', 'line1\n    indented', '<!-- c -->', '\tTab', 'a  \nb', '---',
  '|a|b|\n|-|-|', 'x\n#y', '\\<br>', 'www.example.com', '"quoted" -- ...', 'a<br>b', '\n\nfirst blank',
];

describe('body text round-trips as literal text', () => {
  it.each(cases)('%j', (value) => {
    const alt = 'x](javascript:alert(1)) <b>';
    const article = news([text('b', value)], ['a b.png']);
    article.blocks.intro = [image('intro', 'a b.png', alt)];
    const md = serialize(article, false);
    expect(md).not.toMatch(/(^|[^\\])<(script|img|!--)/m);
    const back = deserialize('news', article.id, md, new Set([`public/images/news/${article.id}/a b.png`]));
    const body = back.blocks.body.map((block) => 'runs' in block ? runText(block.runs) : '').join('\n\n');
    expect(body).toBe(value);
    expect(back.blocks.intro[0]).toMatchObject({ type: 'image', alt });
  });
});
