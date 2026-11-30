import { fromMarkdown } from 'mdast-util-from-markdown';
import { defaultHandlers, toMarkdown, type Unsafe } from 'mdast-util-to-markdown';
import { gfmFromMarkdown, gfmToMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import type { Heading, List, Paragraph, PhrasingContent, Root, RootContent } from 'mdast';
import { isMap, parseDocument, stringify, visit } from 'yaml';
import {
  articleName, articleSections, coverImage, filledList, formatCreators, hasContent, imageFolder, imageNameError, newArticle, nextKey, parseCreators, prepareBodyInputs, sections, teams, validInlineUrl, validUrl, workSections,
  type Article, type Block, type Kind, type Run, type Team,
} from './article';

export type ImagePath = (name: string) => string;
export const encodedImageName = (name: string) => encodeURIComponent(name).replace(/[!'()*]/g,
  (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase());
export const siteImagePath = (article: Article, name: string) => `${imageFolder(article)}/${encodedImageName(name)}`;
// Retain the parser's syntax checks without linkifying text after escapes are decoded.
const gfmSyntax = gfmFromMarkdown().map(({ transforms: _, ...extension }) => extension);
const parseBody = (source: string) => fromMarkdown(source, {
  extensions: [gfm()], mdastExtensions: gfmSyntax,
});
const smartPunctuationEscapes: Unsafe[] = [
  { character: '"', inConstruct: 'phrasing' },
  { character: "'", inConstruct: 'phrasing' },
  { character: '-', after: '-', inConstruct: 'phrasing' },
  { character: '.', after: '[.][.]', inConstruct: 'phrasing' },
];

const spaceSpanStart = '<span>';
const spaceSpanEnd = '</span>';

// An empty inline span keeps Markdown from treating line-edge spaces as syntax.
function preserveBoundarySpaces<T extends Paragraph | Heading>(node: T): T {
  const first = node.children[0];
  const last = node.children.at(-1);
  const leading = first?.type === 'text' && /^[ \t]/.test(first.value);
  const trailing = last?.type === 'text' && /[ \t]$/.test(last.value);
  if (!leading && !trailing) return node;
  const marker: PhrasingContent = { type: 'html', value: spaceSpanStart + spaceSpanEnd };
  return {
    ...node,
    children: [...(leading ? [marker] : []), ...node.children, ...(trailing ? [marker] : [])],
  };
}

function inline(runs: Run[], singleLine = false): PhrasingContent[] {
  const nodes: PhrasingContent[] = [];
  const text = (value: string) => {
    if (!value) return;
    const last = nodes.at(-1);
    if (last?.type === 'text') last.value += value;
    else nodes.push({ type: 'text', value });
  };
  const lineBreak = () => {
    if (singleLine) text(' ');
    else nodes.push({ type: 'html', value: '<br>' });
  };
  for (const run of runs) {
    if (run.type === 'break') {
      lineBreak();
      continue;
    }
    if (run.type === 'text') {
      run.text.split(/\r\n?|\n/).forEach((line, index) => {
        if (index) lineBreak();
        text(line);
      });
      continue;
    }
    const label = run.text.replace(/\r\n?|\n/g, ' ');
    const value = label.trim();
    if (!value) continue;
    const children = [{ type: 'text' as const, value }];
    text(label.match(/^\s*/)?.[0] ?? '');
    if (run.type === 'strong') {
      const previous = nodes.at(-1);
      if (previous?.type === 'strong' && previous.children[0]?.type === 'text') previous.children[0].value += value;
      else nodes.push({ type: 'strong', children });
    } else if (validInlineUrl(run.url.trim())) {
      nodes.push({ type: 'link', url: run.url.trim(), children });
    } else {
      text(value);
    }
    text(label.match(/\s*$/)?.[0] ?? '');
  }
  return nodes.some((node) => node.type === 'text' ? node.value.trim() : node.type !== 'html') ? nodes : [];
}

function blockNodes(blocks: Block[], imagePath: ImagePath): RootContent[] {
  const children: RootContent[] = [];
  for (const block of blocks) {
    if (block.type === 'image') {
      children.push({ type: 'paragraph', children: [{ type: 'image', url: imagePath(block.name), alt: block.alt }] });
    } else if ('items' in block) {
      const items = block.items.map((item) => inline(item.runs)).filter((item) => item.length);
      if (items.length) children.push({
        type: 'list', ordered: block.type === 'numbers', start: block.type === 'numbers' ? 1 : null,
        spread: false, children: items.map((item) => ({
          type: 'listItem', spread: false, children: [{ type: 'paragraph', children: item }],
        })),
      });
    } else {
      const content = inline(block.runs, block.type !== 'paragraph');
      if (!content.length) continue;
      if (block.type === 'paragraph') children.push({ type: 'paragraph', children: content });
      else children.push({ type: 'heading', depth: block.type === 'h2' ? 2 : 3, children: content });
    }
  }
  return children;
}

const newsBodyStart = '<!-- article-body -->';

const heading = (value: string): Heading => ({ type: 'heading', depth: 2, children: [{ type: 'text', value }] });

export function articleBody(article: Article, imagePath: ImagePath): Root {
  const intro = coverImage(article) ? article.blocks.intro.slice(1) : article.blocks.intro;
  const children = blockNodes(intro, imagePath);
  if (article.kind === 'news') {
    children.push(...blockNodes(article.blocks.body, imagePath));
    return { type: 'root', children };
  }
  for (const section of workSections) {
    const blocks = blockNodes(article.blocks[section], imagePath);
    if (blocks.length) children.push(heading(sections[section].title), ...blocks);
  }
  return { type: 'root', children };
}

// The site's work-url plugin reads the paragraph text. A bare URL like `?a=1&copy;=2` turns into `©` when the
// parser has no GFM autolinks, so URLs with entity-like text are written as `<url>`, which every parser keeps literal.
const entityLike = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/i;
const escapeWorkUrl = (url: string) => entityLike.test(url) ? `<${url}>` : url;
const unescapeWorkUrl = (line: string) => /^<[^<>]*>$/.test(line) ? line.slice(1, -1) : line;

export function workLink(article: Article): string {
  if (article.kind !== 'works') return '';
  const value = article.workUrl.trim();
  if (!validUrl(value)) return '';
  return value.replace(/^https?/i, (scheme) => scheme.toLowerCase())
    .replace(/["'<>`]/g, (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase());
}

export function serialize(article: Article): string {
  const data: Record<string, unknown> = {
    title: article.title, description: article.description, publishedAt: article.publishedAt,
  };
  const imagePath = (name: string) => siteImagePath(article, name);
  if (article.kind === 'news') {
    if (article.updatedAt) data.updatedAt = article.updatedAt;
  } else {
    data.team = article.team;
    const creator = formatCreators(article.creators);
    if (creator) data.creator = creator;
    const tags = filledList(article.tags);
    if (tags.length) data.tags = tags;
    const cover = coverImage(article);
    if (cover) {
      data.image = imagePath(cover.name);
      data.imageAlt = cover.alt.trim();
    }
  }
  const body = articleBody(article, imagePath);
  if (article.kind === 'news' && article.blocks.body.find(hasContent)?.type === 'image') {
    const introLength = article.blocks.intro.length;
    body.children.splice(introLength, 0, { type: 'html', value: newsBodyStart });
  }
  const markdown = toMarkdown(body, {
    bullet: '-', extensions: [gfmToMarkdown()], unsafe: smartPunctuationEscapes,
    handlers: {
      paragraph: (node: Paragraph, parent, state, info) =>
        defaultHandlers.paragraph(preserveBoundarySpaces(node), parent, state, info),
      heading: (node: Heading, parent, state, info) =>
        defaultHandlers.heading(preserveBoundarySpaces(node), parent, state, info),
    },
  });
  const url = workLink(article);
  return `---\n${stringify(data, { lineWidth: 0, defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN' })}---\n\n${markdown}` +
    (url ? `\n## URL\n\n${escapeWorkUrl(url)}\n` : '');
}

function fail(message: string): never {
  throw new Error(message);
}

function unsupported(node: { position?: { start: { line: number } }; type: string }): never {
  const where = node.position ? `本文の ${node.position.start.line} 行目に` : '本文に';
  return fail(`${where}エディタで表現できない構文（${node.type}）があります。`);
}

function unpackRuns(nodes: PhrasingContent[]): Run[] {
  const runs: Run[] = [];
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (node.type === 'text') {
      runs.push({ type: 'text', text: node.value });
    } else if (node.type === 'break' || (node.type === 'html' && node.value === '<br>')) {
      runs.push({ type: 'break' });
    } else if (node.type === 'html' && node.value === spaceSpanStart) {
      const close = nodes[index + 1];
      const adjacent = index === 0 ? nodes[2] : nodes[index - 1];
      const protectsSpace = adjacent?.type === 'text' && (index === 0
        ? /^[ \t]/.test(adjacent.value)
        : index === nodes.length - 2 && /[ \t]$/.test(adjacent.value));
      if (close?.type !== 'html' || close.value !== spaceSpanEnd || !protectsSpace) return unsupported(node);
      index++;
    } else if ((node.type === 'strong' || node.type === 'link') && node.children.every((child) => child.type === 'text')) {
      const text = node.children.map((child) => child.value).join('');
      if (node.type === 'strong') runs.push({ type: 'strong', text });
      else if (node.title == null && validInlineUrl(node.url)) runs.push({ type: 'link', text, url: node.url });
      else return unsupported(node);
    } else {
      return unsupported(node);
    }
  }
  return runs;
}

function imageName(article: Article, path: string, where: string, available: Set<string>): string {
  let parts: string[];
  try {
    parts = path.split('/').map((part) => decodeURIComponent(part));
  } catch {
    return fail(`${where}のパスに壊れたURLエスケープがあります。`);
  }
  const name = parts.at(-1) ?? '';
  if (parts.length !== 5 || parts.slice(0, -1).join('/') !== imageFolder(article)) {
    return fail(`${where}のパス「${path}」が不正です。画像は ${imageFolder(article)}/ の直下を参照してください。`);
  }
  const invalidName = imageNameError(name);
  if (invalidName) {
    return fail(/\s/u.test(name) ? invalidName : `「${name}」を取り込めません。${invalidName}`);
  }
  const entry = `public${imageFolder(article)}/${name}`;
  if (!available.has(entry)) fail(`${where}が参照する ${entry} がZIP内にありません。`);
  return name.normalize('NFC');
}

function listBlock(node: List): Block {
  if (node.ordered && node.start !== 1) return unsupported(node);
  return {
    key: nextKey(), type: node.ordered ? 'numbers' : 'bullets',
    items: node.children.map((item) => {
      const paragraph = item.children[0];
      if (item.checked != null || item.children.length !== 1 || paragraph.type !== 'paragraph') return unsupported(item);
      return { key: nextKey(), runs: unpackRuns(paragraph.children) };
    }),
  };
}

const plainHeading = (node: RootContent) => node.type === 'heading' && node.depth === 2 &&
  node.children.length === 1 && node.children[0].type === 'text' ? node.children[0].value : '';

function splitWorkUrl(body: string): { markdown: string; url: string } {
  const lines = body.trimEnd().split('\n');
  const url = unescapeWorkUrl(lines.at(-1) ?? '');
  if (lines.at(-3) === '## URL' && lines.at(-2) === '' && validUrl(url)) {
    return { markdown: lines.slice(0, -3).join('\n'), url };
  }
  return { markdown: body, url: '' };
}

function unpackBody(article: Article, body: string, available: Set<string>) {
  const { markdown, url } = article.kind === 'works' ? splitWorkUrl(body) : { markdown: body, url: '' };
  if (article.kind === 'works') article.workUrl = url;
  let current: keyof Article['blocks'] = 'intro';
  let sectionIndex = -1;
  let images = 0;
  for (const node of parseBody(markdown).children) {
    if (article.kind === 'news' && current === 'intro' && node.type === 'html' && node.value === newsBodyStart) {
      current = 'body';
      continue;
    }
    if (article.kind === 'works' && node.type === 'heading' && node.depth === 2) {
      const index = workSections.findIndex((section) => sections[section].title === plainHeading(node));
      if (index <= sectionIndex || (sectionIndex === -1 && index !== 0)) unsupported(node);
      sectionIndex = index;
      current = workSections[index];
      continue;
    }
    const first = node.type === 'paragraph' && node.children.length === 1 ? node.children[0] : undefined;
    if (first?.type === 'image' && first.title == null) {
      const alt = first.alt ?? '';
      article.blocks[current].push({
        key: nextKey(), type: 'image', name: imageName(article, first.url, `本文の${++images}枚目`, available), alt,
      });
      continue;
    }
    if (current === 'intro') {
      if (article.kind === 'works') unsupported(node);
      current = 'body';
    }
    if (node.type === 'list') article.blocks[current].push(listBlock(node));
    else if (node.type === 'paragraph') article.blocks[current].push({
      key: nextKey(), type: 'paragraph', runs: unpackRuns(node.children),
    });
    else if (node.type === 'heading' && (node.depth === 2 || node.depth === 3)) article.blocks[current].push({
      key: nextKey(), type: node.depth === 2 ? 'h2' : 'h3', runs: unpackRuns(node.children),
    });
    else unsupported(node);
  }
}

export function deserialize(
  kind: Kind, id: string, input: string, available: Set<string>, onLegacyCover?: (name: string) => void,
): Article {
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(source);
  if (!match) return fail('Markdownの先頭に正しいYAML frontmatterがありません。');
  const doc = parseDocument(match[1], { schema: 'core' });
  if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) return fail('YAML frontmatterが不正です。');
  visit(doc, {
    Alias: () => fail('YAMLのエイリアスには対応していません。'),
    Node: (_, node) => { if (node.tag || ('anchor' in node && node.anchor)) fail('YAMLのタグやアンカーには対応していません。'); },
  });
  const fields = doc.toJS({ mapAsMap: true, maxAliasCount: 0 }) as Map<unknown, unknown>;
  const allowed = ['title', 'description', 'publishedAt', 'draft', ...(kind === 'works'
    ? ['team', 'creator', 'image', 'imageAlt', 'featured', 'tags']
    : ['updatedAt'])];
  for (const key of fields.keys()) {
    if (typeof key !== 'string' || !allowed.includes(key)) fail(`frontmatter に未対応の項目「${String(key)}」があります。`);
  }
  function readString(key: string, optional = false): string {
    const value = fields.get(key);
    if (!fields.has(key) && optional) return '';
    if (typeof value !== 'string') return fail(`frontmatter の「${key}」に文字列を指定してください。`);
    return value;
  }
  // Accept legacy settings when reading old ZIPs. The site defaults both to false.
  function checkLegacyBoolean(key: string) {
    if (fields.has(key) && typeof fields.get(key) !== 'boolean') {
      fail(`frontmatter の「${key}」に true または false を指定してください。`);
    }
  }
  const article = newArticle(kind);
  let coverName = '';
  let coverAlt = '';
  article.id = id;
  article.imported = true;
  article.title = readString('title');
  article.description = readString('description');
  article.publishedAt = readString('publishedAt');
  checkLegacyBoolean('draft');
  for (const section of articleSections(kind)) article.blocks[section] = [];
  if (article.kind === 'news') {
    article.updatedAt = readString('updatedAt', true);
  } else {
    const team = fields.get('team');
    if (!Array.isArray(team) || team.some((value) => typeof value !== 'string' || !Object.hasOwn(teams, value)) ||
      new Set(team).size !== team.length) return fail('frontmatter の「team」に有効な班の配列を指定してください。');
    article.team = team as Team[];
    article.creators = parseCreators(readString('creator', true));
    checkLegacyBoolean('featured');
    const tags = fields.has('tags') ? fields.get('tags') : [];
    if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string' || !tag.trim())) {
      return fail('frontmatter の「tags」に空欄を含まない文字列の配列を指定してください。');
    }
    article.tags = filledList(tags).length ? filledList(tags) : [''];
    const cover = readString('image', true);
    coverAlt = readString('imageAlt', true);
    if (cover) {
      coverName = imageName(article, cover, 'カバー画像', available);
      onLegacyCover?.(coverName);
    } else if (coverAlt) fail('カバー画像の説明に対応するカバー画像がありません。');
  }
  if (id !== articleName(article)) fail('Markdownの識別子は小文字で指定してください。');
  unpackBody(article, source.slice(match[0].length), available);
  if (article.kind === 'works' && coverName) {
    const first = article.blocks.intro[0];
    if (first?.type === 'image' && first.name === coverName) {
      if (coverAlt) first.alt = coverAlt;
    } else {
      article.blocks.intro.unshift({ key: nextKey(), type: 'image', name: coverName, alt: coverAlt });
    }
  }
  prepareBodyInputs(article);
  return article;
}
