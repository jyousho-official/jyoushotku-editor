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
  blocks: Record<Section, Block[]>;
  images: Asset[];
};
export type News = Common & { kind: 'news'; updatedAt: string };
export type Work = Common & {
  kind: 'works';
  team: Team[];
  creators: string[];
  tags: string[];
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

/** The site schema stores `creator` as one string. Multiple names are joined with an ideographic comma. */
export const creatorJoin = '、';
const creatorSplit = /[、,，]/;
export const creatorSeparators = /[、,，]/;

export function filledList(values: string[]): string[] {
  return values.map((value) => value.trim()).filter(Boolean);
}

export function parseCreators(value: string): string[] {
  const names = filledList(value.split(creatorSplit));
  return names.length ? names : [''];
}

export function formatCreators(names: string[]): string {
  return filledList(names).join(creatorJoin);
}

export type ImageBlock = Extract<Block, { type: 'image' }>;

/** The first intro image is the site cover (`image` / `imageAlt`) for works. */
export function coverImage(article: Article): ImageBlock | undefined {
  const first = article.blocks.intro[0];
  return article.kind === 'works' && first?.type === 'image' ? first : undefined;
}

export function newArticle(kind: Kind): Article {
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
  const common: Common = {
    id: '', imported: false, title: '', description: '', publishedAt: date,
    images: [], blocks: { body: [], intro: [], overview: [], tools: [], details: [] },
  };
  if (kind === 'news') {
    return prepareBodyInputs({ ...common, kind, id: 'news-' + crypto.randomUUID(), updatedAt: '' });
  }
  return prepareBodyInputs({
    ...common, kind, team: [], creators: [''], tags: [''], workUrl: '',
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

/** Image file names share nameError, plus a ban on any whitespace (ASCII, ideographic, or other \s). */
export function imageNameError(name: string): string {
  if (/\s/u.test(name)) {
    return `「${name}」のファイル名にスペースが含まれています。スペースを消すか _ や - に変えてから選び直してください。`;
  }
  return nameError(name);
}

function imageNameFailure(name: string): string {
  const error = imageNameError(name);
  return !error || /\s/u.test(name) ? error : `「${name}」を取り込めません。${error}`;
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

function listIssues(field: string, label: string, values: string[], reject?: RegExp): Issue[] {
  const filled = filledList(values);
  if (!filled.length) return [{ field, message: `${label}を1つ以上入力してください。` }];
  const issues: Issue[] = [];
  const seen = new Map<string, string>();
  for (const value of filled) {
    if (reject?.test(value)) {
      issues.push({ field, message: `${label}「${value}」に区切り文字を含めないでください。1人ずつ入力してください。` });
    }
    const key = value.normalize('NFC');
    const previous = seen.get(key);
    if (previous !== undefined) issues.push({ field, message: `${label}「${previous}」が重複しています。` });
    else seen.set(key, value);
  }
  return issues;
}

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
  if (article.kind === 'works') {
    if (mode === 'export') {
      issues.push(...listIssues('creators', '制作者', article.creators, creatorSeparators));
    }
    if (!article.team.length) add('team', '所属班を1つ以上選んでください。');
    if (mode === 'export') issues.push(...listIssues('tags', 'タグ', article.tags));
  }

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
        const invalid = imageNameFailure(block.name);
        if (invalid) add(field, invalid);
        if (!images.has(block.name)) add(field, `「${block.name}」の画像ファイルが見つかりません。選び直してください。`);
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
  article.images.forEach((asset, index) => {
    const invalid = imageNameFailure(asset.name);
    if (invalid) add('images', invalid);
    const other = article.images.slice(0, index).find((previous) => sameImageName(previous.name, asset.name));
    if (other) add('images', `「${other.name}」と「${asset.name}」は大文字・小文字などの違いしかないため、WindowsやMacで上書きされます。片方を改名してください。`);
  });
  return issues;
}

export function releaseImages(images: Asset[]) {
  images.forEach((asset) => URL.revokeObjectURL(asset.url));
}

export type RasterMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type ImageFormat = RasterMime | 'image/heic';
const heicName = /\.(heic|heif|heics|hif)$/i;
const heicMime = /^image\/(heic|heif|heic-sequence)$/i;
const heicBrand = /^(heic|heix|heif|hevc|hevx|heim|heis|hevm|hevs)$/;
const rasterExt = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' } as const;

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  return signature.every((byte, index) => bytes[index + offset] === byte);
}

function heicFtyp(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || !startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4)) return false;
  for (let offset = 8; offset + 4 <= bytes.length; offset += 4) {
    if (offset === 12) continue;
    if (heicBrand.test(String.fromCharCode(...bytes.subarray(offset, offset + 4)))) return true;
  }
  return false;
}

export function detectImageFormat(head: Uint8Array, filename = '', mime = ''): ImageFormat | '' {
  if (startsWith(head, [255, 216, 255])) return 'image/jpeg';
  if (startsWith(head, [137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (startsWith(head, [82, 73, 70, 70]) && startsWith(head, [87, 69, 66, 80], 8)) return 'image/webp';
  if (heicFtyp(head) || heicName.test(filename) || heicMime.test(mime)) return 'image/heic';
  return '';
}

export function rasterImageName(rawName: string, mime: RasterMime): string {
  const name = rawName.normalize('NFC');
  const stem = name.replace(/\.(jpe?g|png|webp|heic|heif|heics|hif)$/i, '');
  return (stem || 'image') + rasterExt[mime];
}

function heicConvertError(name: string) {
  return `「${name}」はこのブラウザでJPEGに変換できません。写真アプリなどで JPEG または PNG に書き出してから選んでください。`;
}

async function convertHeicToJpeg(blob: Blob, name: string): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const context = canvas.getContext('2d');
    if (!canvas.width || !canvas.height || !context) throw new Error(heicConvertError(name));
    context.drawImage(image, 0, 0);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!jpeg) throw new Error(heicConvertError(name));
    return jpeg;
  } catch (error) {
    if (error instanceof Error && error.message === heicConvertError(name)) throw error;
    throw new Error(heicConvertError(name));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function storeImage(name: string, blob: Blob, mime: RasterMime): Promise<Asset> {
  const typed = blob.slice(0, blob.size, mime);
  const url = URL.createObjectURL(typed);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { name, blob: typed, url };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(`「${name}」は破損しているか、このブラウザで読み込めません。`);
  }
}

export async function loadImage(rawName: string, file: Blob, options?: { convertHeic?: boolean }): Promise<Asset> {
  const original = rawName.normalize('NFC');
  if (file.size > limit) throw new Error(`「${original}」が100 MiBを超えています。`);
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const format = detectImageFormat(head, original, 'type' in file ? (file as File).type : '');
  if (format === 'image/heic') {
    if (!options?.convertHeic) {
      throw new Error(`「${original}」は JPEG、PNG、WebP にしてください。公式サイトでは HEIC/HEIF を扱えません。`);
    }
    const name = rasterImageName(original, 'image/jpeg');
    const invalidName = imageNameFailure(name);
    if (invalidName) throw new Error(invalidName);
    return storeImage(name, await convertHeicToJpeg(file, original), 'image/jpeg');
  }
  if (!format) {
    throw new Error(`「${original}」は JPEG、PNG、WebP のいずれかを選んでください。`);
  }
  const name = options?.convertHeic ? rasterImageName(original, format) : original;
  const invalidName = imageNameFailure(name);
  if (invalidName) throw new Error(invalidName);
  if (!options?.convertHeic) {
    const extOk = format === 'image/jpeg' ? /\.jpe?g$/i.test(original)
      : original.toLowerCase().endsWith(rasterExt[format]);
    if (!extOk) throw new Error(`「${original}」の拡張子と実際の画像形式が一致しません。`);
  }
  return storeImage(name, file, format);
}
