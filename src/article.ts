export const limit = 100 * 1024 * 1024;
export const club = '情報処理研究会';
export const teams = {
  programming: 'プログラミング班',
  illustration: 'イラスト班',
  cg: 'CG班',
  video: '動画班',
  music: '音楽班',
} as const;
export type Team = keyof typeof teams;
export type Kind = 'news' | 'works';

export const sections = {
  body: {
    title: '本文',
    hint: '何のお知らせかを最初に書き、日時・場所・参加方法など、読む人に必要な情報を続けてください。',
    example: '例：12月5日（土）13時から、部室で見学会を開きます。参加を希望する方は当日、直接部室へお越しください。',
  },
  intro: { title: '冒頭画像', hint: '記事の本文の最初に表示する画像を選び、何が写っているかを入力してください。' },
  overview: {
    title: '作品概要',
    hint: '何を作ったか、どんな遊び方や使い方ができるかを、初めて見る人に向けて書いてください。',
    example: '例：小型飛行機を操作するゲームです。画面をタップして障害物を避け、ゴールを目指します。',
  },
  tools: { title: '使用した技術・ツール', hint: '使った技術や制作ソフトを、1項目ずつ入力してください。各項目はサイトのタグにも表示されます。', example: '例：Unity（ゲーム制作）' },
  details: { title: '工夫した点', hint: '何をどう工夫したかを、1項目ずつ入力してください。', example: '例：初めての人でも操作しやすいよう、ボタンを1つに絞った。' },
} as const;
export type Section = keyof typeof sections;
export const workSections = ['overview', 'tools', 'details'] as const;
export function articleSections(kind: Kind): Section[] {
  return kind === 'works' ? ['intro', ...workSections] : ['intro', 'body'];
}

export type Run =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'link'; text: string; url: string }
  | { type: 'break' };

export type Block = { key: string } & (
  | { type: 'paragraph' | 'h2' | 'h3'; runs: Run[] }
  | { type: 'bullets' | 'numbers'; items: { key: string; runs: Run[] }[] }
  | { type: 'image'; name: string; alt: string }
);

export type Asset = { name: string; blob: Blob; url: string };
type Common = {
  id: string;
  imported: boolean;
  title: string;
  description: string;
  publishedAt: string;
  draft: boolean;
  blocks: Record<Section, Block[]>;
  images: Asset[];
};
export type News = Common & { kind: 'news'; updatedAt: string };
export type Work = Common & {
  kind: 'works';
  team: Team[];
  creator: string;
  cover: string;
  imageAlt: string;
  featured: boolean;
  workUrl: string;
};
export type Article = News | Work;

let key = 0;
export const nextKey = () => String(++key);
const emptyRuns = (): Run[] => [{ type: 'text', text: '' }];
export const listItem = () => ({ key: nextKey(), runs: emptyRuns() });

export function prepareBodyInputs(article: Article): Article {
  if (article.kind === 'works') {
    for (const section of ['tools', 'details'] as const) {
      const items = article.blocks[section].flatMap((block) => {
        if (block.type === 'image') {
          article.blocks.overview.push(block);
          return [];
        }
        if ('items' in block) return block.items;
        return [{ key: block.key, runs: block.runs }];
      });
      article.blocks[section] = [{ key: nextKey(), type: 'bullets', items: items.length ? items : [listItem()] }];
    }
  }
  return article;
}

const tagText = (runs: Run[]) => runText(runs).replace(/\s*\n\s*/g, ' ').trim();

// The site's `tags` frontmatter lists the same things as the body's tools section, so tags are derived from it.
export function toolTags(article: Work): string[] {
  const items = article.blocks.tools.flatMap((block) => 'items' in block ? block.items : []);
  return [...new Set(items.map((item) => tagText(item.runs)).filter(Boolean))];
}

// Legacy archives kept tags separately; append the ones missing from the tools list so nothing is lost.
export function mergeTags(article: Work, tags: string[]): Work {
  const list = article.blocks.tools.find((block) => block.type === 'bullets');
  if (!list || !('items' in list)) return article;
  const items = list.items.filter((item) => hasText(item.runs));
  const known = new Set(items.map((item) => tagText(item.runs)));
  for (const tag of tags.map((value) => value.trim())) {
    if (known.has(tag)) continue;
    known.add(tag);
    items.push({ key: nextKey(), runs: [{ type: 'text', text: tag }] });
  }
  list.items = items.length ? items : [listItem()];
  return article;
}

export function newArticle(kind: Kind): Article {
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
  const common: Common = {
    id: '', imported: false, title: '', description: '', publishedAt: date, draft: true,
    images: [], blocks: { body: [], intro: [], overview: [], tools: [], details: [] },
  };
  if (kind === 'news') {
    return prepareBodyInputs({ ...common, kind, id: 'news-' + crypto.randomUUID(), updatedAt: '' });
  }
  return prepareBodyInputs({
    ...common, kind, team: [], creator: '', cover: '', imageAlt: '', featured: false, workUrl: '',
  });
}

export const kindLabel = { news: 'お知らせ', works: '作品紹介' };

// Linux/ext4 allows 255 bytes per file name; keep a margin for tools that add suffixes.
export const nameByteLimit = 200;
export function nameError(name: string): string {
  if (!name || name === '.' || name === '..' || /[<>:"/\\|?*#%\p{Cc}]/u.test(name) || /[. ]$/.test(name)) {
    return 'パス区切り、制御文字、<>:"|?*#% や、末尾の点・半角空白を除いてください。';
  }
  if (new TextEncoder().encode(name).length > nameByteLimit) {
    return `名前が長すぎます（UTF-8で${nameByteLimit}バイトまで。日本語ならおよそ66文字まで）。短い名前に変えてください。`;
  }
  if (/^(?:con|prn|aux|nul|conin$|conout$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(name.split('.')[0].trimEnd())) {
    return 'Windows の予約名です。別の名前を指定してください。';
  }
  return '';
}

export const imageKey = (name: string) => name.normalize('NFC').toLowerCase();
export const sameImageName = (a: string, b: string) => imageKey(a) === imageKey(b);

export function idError(kind: Kind, id: string): string {
  if (kind === 'works') {
    return /^[a-z0-9]+$/i.test(id) ? nameError(id) : '作品ID（URLに使う名前）は半角英数字で入力してください。作品名の英語表記やローマ字がおすすめです。';
  }
  return /^news-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ? '' : 'お知らせの識別子が不正です。';
}

export const articleName = (article: Article) => article.id.toLowerCase();
export const imageFolder = (article: Article) => `/images/${article.kind}/${articleName(article)}`;
export const articlePath = (article: Article) => `src/content/${article.kind}/${articleName(article)}.md`;

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function validUrl(value: string): boolean {
  if (!/^https?:\/\/[^/\s\\]/i.test(value) || /[\s\\\p{Cc}]/u.test(value)) return false;
  try {
    return Boolean(new URL(value).hostname);
  } catch {
    return false;
  }
}

export function validInlineUrl(value: string): boolean {
  if (!value || /[\s\\\p{Cc}]/u.test(value)) return false;
  if (/^https?:/i.test(value)) return validUrl(value);
  if (value.startsWith('//')) return validUrl('https:' + value);
  if (/^(?:mailto|tel):/i.test(value)) {
    try {
      return Boolean(new URL(value).pathname);
    } catch {
      return false;
    }
  }
  return !/^[a-z][a-z0-9+.-]*:/i.test(value);
}

export function imageUses(article: Article): Map<string, string[]> {
  const uses = new Map<string, string[]>();
  const add = (name: string, label: string) => uses.set(name, [...(uses.get(name) ?? []), label]);
  if (article.kind === 'works' && article.cover) add(article.cover, 'カバー');
  for (const section of articleSections(article.kind)) {
    article.blocks[section].forEach((block, index) => {
      if (block.type === 'image') add(block.name, `${sections[section].title}・ブロック ${index + 1}`);
    });
  }
  return uses;
}

export const runText = (runs: Run[]) => runs.map((run) => run.type === 'break' ? '\n' : run.text).join('');
export const hasText = (runs: Run[]) => runs.some((run) => run.type !== 'break' && run.text.trim());
export function hasContent(block: Block): boolean {
  if (block.type === 'image') return true;
  if ('items' in block) return block.items.some((item) => hasText(item.runs));
  return hasText(block.runs);
}

export type Issue = { field: string; message: string };
export function validate(article: Article, mode: 'export' | 'import' = 'export'): Issue[] {
  const issues: Issue[] = [];
  const add = (field: string, message: string) => issues.push({ field, message });
  if (!article.title.trim()) add('title', 'タイトルを入力してください。');
  if (!article.description.trim()) add('description', '一覧に載せる説明を入力してください。');
  const identityError = idError(article.kind, article.id);
  if (identityError) add('article-id', identityError);
  if (!validDate(article.publishedAt)) add('publishedAt', '実在する公開日を入力してください。');
  if (article.kind === 'news' && article.updatedAt && !validDate(article.updatedAt)) {
    add('updatedAt', '実在する更新日を入力してください。');
  }
  const images = new Set(article.images.map((asset) => asset.name));
  if (article.kind === 'works' && !article.team.length) add('team', '所属班を1つ以上選んでください。');

  for (const section of articleSections(article.kind)) {
    const blocks = article.blocks[section];
    if (mode === 'export' && section === 'intro' && !blocks.some((block) => block.type === 'image')) {
      add('section-intro', '冒頭画像を1枚以上選んでください。');
    }
    if (section === 'body' || section === 'overview') {
      const filled = blocks.some((block) => block.type !== 'image' && hasContent(block));
      const legacyImages = mode === 'import' && (blocks.some(hasContent) ||
        (section === 'body' && article.blocks.intro.some(hasContent)));
      if (!filled && !legacyImages) add(`section-${section}`, `${sections[section].title}に文章を書いてください。`);
    }
    if (mode === 'export' && (section === 'tools' || section === 'details') &&
      !blocks.some((block) => block.type === 'bullets' && hasContent(block))) {
      add(`section-${section}`, `${sections[section].title}の項目を1つ以上入力してください。`);
    }
    blocks.forEach((block) => {
      const field = `block-${block.key}`;
      if (block.type === 'image') {
        if (!images.has(block.name)) add(field, `「${block.name}」が画像棚にありません。画像を選び直してください。`);
        if (!block.alt.trim()) {
          add(field, section === 'intro'
            ? '冒頭画像の説明（代替テキスト）を入力してください。'
            : '本文画像の代替テキストを入力してください。');
        }
        return;
      }
      const lines = 'items' in block ? block.items.map((item) => item.runs) : [block.runs];
      lines.forEach((runs) => runs.forEach((run) => {
        if (run.type !== 'link' || (!run.text.trim() && !run.url.trim())) return;
        if (!run.text.trim() || !validInlineUrl(run.url.trim())) {
          add(field, 'リンクの表示文字と、有効なリンク先を入力してください。');
        }
      }));
    });
  }
  if (article.kind === 'works' && article.workUrl.trim() && !validUrl(article.workUrl.trim())) {
    add('workUrl', 'http:// または https:// で始まる絶対URLを1つ入力してください。');
  }
  // The image shelf and cover come last on screen.
  article.images.forEach((asset, index) => {
    const other = article.images.slice(0, index).find((previous) => sameImageName(previous.name, asset.name));
    if (other) add('images', `「${other.name}」と「${asset.name}」は大文字・小文字などの違いしかないため、WindowsやMacで上書きされます。片方を改名してください。`);
  });
  if (article.kind === 'works' && article.cover && !images.has(article.cover)) add('cover', 'カバー画像を画像棚から選んでください。');
  return issues;
}

export function releaseImages(images: Asset[]) {
  images.forEach((asset) => URL.revokeObjectURL(asset.url));
}

export async function loadImage(rawName: string, file: Blob, sourceName = rawName): Promise<Asset> {
  const name = rawName.normalize('NFC');
  const invalidName = nameError(name);
  if (invalidName) throw new Error(`「${name}」を取り込めません。${invalidName}`);
  const imageType = (filename: string) => {
    const ext = /\.(jpe?g|png|webp)$/i.exec(filename)?.[1].toLowerCase();
    return ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext ? `image/${ext}` : '';
  };
  const mime = imageType(sourceName);
  if (!mime) throw new Error(`「${sourceName}」は JPEG、PNG、WebP のいずれかを選んでください。`);
  if (mime !== imageType(name)) throw new Error('差し替え元と同じ画像形式を選んでください。');
  if (file.size > limit) throw new Error(`「${name}」が100 MiBを超えています。`);
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (bytes: number[], offset = 0) => bytes.every((byte, index) => head[index + offset] === byte);
  const matches = mime === 'image/jpeg' ? starts([255, 216, 255]) :
    mime === 'image/png' ? starts([137, 80, 78, 71, 13, 10, 26, 10]) :
    starts([82, 73, 70, 70]) && starts([87, 69, 66, 80], 8);
  if (!matches) throw new Error(`「${name}」の拡張子と実際の画像形式が一致しません。`);
  const blob = file.slice(0, file.size, mime);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { name, blob, url };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(`「${name}」は破損しているか、Chromeで読み込めない画像です。`);
  }
}
