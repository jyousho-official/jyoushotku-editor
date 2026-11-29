import { fromMarkdown } from 'mdast-util-from-markdown';
import { toMarkdown, type Unsafe } from 'mdast-util-to-markdown';
import { gfmFromMarkdown, gfmToMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import type { Heading, List, PhrasingContent, Root, RootContent } from 'mdast';
import { isMap, parseDocument, stringify, visit } from 'yaml';
import {
  articleName, articleSections, imageFolder, mergeTags, nameError, newArticle, toolTags, nextKey, prepareBodyInputs, sections, teams, validInlineUrl, validUrl, workSections,
  type Article, type Block, type Kind, type Run, type Team,
} from './article';

export type ImagePath = (name: string) => string;
export const encodedImageName = (name: string) => encodeURIComponent(name).replace(/[!'()*]/g,
  (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase());
export const siteImagePath = (article: Article, name: string) => `${imageFolder(article)}/${encodedImageName(name)}`;
export const reviewImagePath = (name: string) => `images/${encodedImageName(name)}`;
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

const heading = (value: string): Heading => ({ type: 'heading', depth: 2, children: [{ type: 'text', value }] });

export function articleBody(article: Article, imagePath: ImagePath): Root {
  const children = blockNodes(article.blocks.intro, imagePath);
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

export function serialize(article: Article, review: boolean): string {
  const imagePath = review ? reviewImagePath : (name: string) => siteImagePath(article, name);
  const data: Record<string, unknown> = {
    title: article.title, description: article.description, publishedAt: article.publishedAt, draft: article.draft,
  };
  if (article.kind === 'news') {
    if (article.updatedAt) data.updatedAt = article.updatedAt;
  } else {
    data.team = article.team;
    if (article.creator.trim()) data.creator = article.creator;
    if (article.cover) {
      data.image = review ? reviewImagePath(article.cover) : `${imageFolder(article)}/${article.cover}`;
      if (article.imageAlt.trim()) data.imageAlt = article.imageAlt;
    }
    if (article.featured) data.featured = true;
    const tags = toolTags(article);
    if (tags.length) data.tags = tags;
  }
  const markdown = toMarkdown(articleBody(article, imagePath), {
    bullet: '-', extensions: [gfmToMarkdown()], unsafe: smartPunctuationEscapes,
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
  return nodes.flatMap((node): Run[] => {
    if (node.type === 'text') return [{ type: 'text', text: node.value }];
    if (node.type === 'break' || (node.type === 'html' && node.value === '<br>')) return [{ type: 'break' }];
    if ((node.type === 'strong' || node.type === 'link') && node.children.every((child) => child.type === 'text')) {
      const text = node.children.map((child) => child.value).join('');
      if (node.type === 'strong') return [{ type: 'strong', text }];
      if (node.title == null && validInlineUrl(node.url)) return [{ type: 'link', text, url: node.url }];
    }
    return unsupported(node);
  });
}

function imageName(article: Article, path: string, where: string, available: Set<string>): string {
  let parts: string[];
  try {
    parts = path.split('/').map((part) => decodeURIComponent(part));
  } catch {
    return fail(`${where}のパスに壊れたURLエスケープがあります。`);
  }
  const name = parts.at(-1) ?? '';
  if (parts.length !== 5 || parts.slice(0, -1).join('/') !== imageFolder(article) || nameError(name)) {
    return fail(`${where}のパス「${path}」が不正です。画像は ${imageFolder(article)}/ の直下を参照してください。`);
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

export function deserialize(kind: Kind, id: string, input: string, available: Set<string>): Article {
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
  function readBoolean(key: string): boolean {
    const value = fields.get(key);
    if (!fields.has(key)) return false;
    if (typeof value !== 'boolean') return fail(`frontmatter の「${key}」に true または false を指定してください。`);
    return value;
  }
  const article = newArticle(kind);
  let legacyTags: string[] = [];
  article.id = id;
  article.imported = true;
  article.title = readString('title');
  article.description = readString('description');
  article.publishedAt = readString('publishedAt');
  article.draft = readBoolean('draft');
  for (const section of articleSections(kind)) article.blocks[section] = [];
  if (article.kind === 'news') {
    article.updatedAt = readString('updatedAt', true);
  } else {
    const team = fields.get('team');
    if (!Array.isArray(team) || team.some((value) => typeof value !== 'string' || !Object.hasOwn(teams, value)) ||
      new Set(team).size !== team.length) return fail('frontmatter の「team」に有効な班の配列を指定してください。');
    article.team = team as Team[];
    article.creator = readString('creator', true);
    article.featured = readBoolean('featured');
    const tags = fields.has('tags') ? fields.get('tags') : [];
    if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string' || !tag.trim())) {
      return fail('frontmatter の「tags」に空欄を含まない文字列の配列を指定してください。');
    }
    legacyTags = tags;
    const cover = readString('image', true);
    article.imageAlt = readString('imageAlt', true);
    if (cover) article.cover = imageName(article, cover, 'カバー画像', available);
    else if (article.imageAlt) fail('カバー画像の説明に対応するカバー画像がありません。');
  }
  if (id !== articleName(article)) fail('Markdownの識別子は小文字で指定してください。');
  unpackBody(article, source.slice(match[0].length), available);
  prepareBodyInputs(article);
  return article.kind === 'works' ? mergeTags(article, legacyTags) : article;
}
