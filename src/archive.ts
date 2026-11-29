import { buf as crc32 } from 'crc-32';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { articleName, articlePath, idError, imageFolder, imageUses, limit, loadImage, releaseImages, sameImageName, validate,
  type Article, type Asset, type Kind } from './article';
import { deserialize, serialize } from './markdown';

type Entry = { name: string; directory: boolean; size: number; compressed: number; crc: number;
  flags: number; method: number; offset: number; dataOffset: number };

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const zipFileLimit = limit + 16 * 1024 * 1024;
const entryLimit = 65534;
const archiveError = (message: string) => { throw new Error(message); };
const broken = () => archiveError('ZIPが破損しているか、対応していない形式です。');

function decode(bytes: Uint8Array, description: string): string {
  try {
    return utf8.decode(bytes);
  } catch {
    return archiveError(`${description}が正しい UTF-8 で保存されていません。`);
  }
}

function validPath(path: string): boolean {
  const bare = path.endsWith('/') ? path.slice(0, -1) : path;
  return !/[\\:\p{Cc}]/u.test(path) && bare.split('/').every((part) => part && part !== '.' && part !== '..');
}

function readDirectory(bytes: Uint8Array): Entry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  let end = bytes.length - 22;
  const lower = Math.max(0, end - 65535);
  while (end >= lower && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < lower || u16(end + 4) || u16(end + 6)) return broken();
  const count = u16(end + 10);
  const start = u32(end + 16);
  if (count > entryLimit || count !== u16(end + 8) || start + u32(end + 12) !== end) return broken();
  const entries = new Map<string, Entry>();
  let total = 0;
  let offset = start;
  for (let index = 0; index < count; index++) {
    if (offset + 46 > end || u32(offset) !== 0x02014b50) return broken();
    const nameSize = u16(offset + 28);
    const next = offset + 46 + nameSize + u16(offset + 30) + u16(offset + 32);
    const flags = u16(offset + 8);
    const method = u16(offset + 10);
    const unixType = u32(offset + 38) >>> 28;
    if (next > end || u16(offset + 34) || (flags & ~0x0806) ||
      (method !== 0 && method !== 8) || (unixType !== 0 && unixType !== 4 && unixType !== 8)) return broken();
    const name = decode(bytes.subarray(offset + 46, offset + 46 + nameSize), 'ZIP内のファイル名');
    if (!validPath(name)) return archiveError(`ZIPに不正なパス「${name}」があります。`);
    const directory = name.endsWith('/');
    const key = directory ? name.slice(0, -1) : name;
    if (entries.has(key)) return archiveError(`ZIP内のパス「${key}」が重複しています。`);
    const entry: Entry = {
      name, directory, size: u32(offset + 24), compressed: u32(offset + 20), crc: u32(offset + 16),
      flags, method, offset: u32(offset + 42), dataOffset: 0,
    };
    if (directory && entry.size) return broken();
    total += entry.size;
    if (total > limit) return archiveError('展開後の合計サイズが100 MiBを超えています。');

    const local = entry.offset;
    if (local + 30 > start || u32(local) !== 0x04034b50 ||
      u16(local + 6) !== flags || u16(local + 8) !== method || u32(local + 14) !== entry.crc ||
      u32(local + 18) !== entry.compressed || u32(local + 22) !== entry.size || u16(local + 26) !== nameSize) return broken();
    entry.dataOffset = local + 30 + nameSize + u16(local + 28);
    if (entry.dataOffset + entry.compressed > start ||
      !bytes.subarray(local + 30, local + 30 + nameSize).every((byte, i) => byte === bytes[offset + 46 + i])) return broken();
    entries.set(key, entry);
    offset = next;
  }
  if (offset !== end) return broken();
  const ordered = [...entries.values()].sort((a, b) => a.offset - b.offset);
  let dataEnd = 0;
  for (const entry of ordered) {
    if (dataEnd !== entry.offset) return broken();
    dataEnd = entry.dataOffset + entry.compressed;
    const parts = entry.name.split('/');
    parts.pop();
    for (let index = 1; index <= parts.length; index++) {
      const parent = entries.get(parts.slice(0, index).join('/'));
      if (parent && !parent.directory && parent !== entry) return archiveError(`ZIP内のパス「${parent.name}」がファイルとフォルダで衝突しています。`);
    }
  }
  if (dataEnd !== start) return broken();
  return [...entries.values()];
}

async function extract(bytes: Uint8Array<ArrayBuffer>, entry: Entry): Promise<Uint8Array<ArrayBuffer>> {
  const compressed = bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compressed);
  let result = compressed;
  if (entry.method === 8) {
    result = new Uint8Array(entry.size);
    const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    let offset = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value.length + offset > entry.size) {
          await reader.cancel();
          return archiveError(`「${entry.name}」の展開量がZIPの記録を超えています。`);
        }
        result.set(value, offset);
        offset += value.length;
      }
    } finally {
      reader.releaseLock();
    }
    if (offset !== entry.size) return broken();
  }
  if (result.length !== entry.size || (crc32(result) >>> 0) !== entry.crc) {
    return archiveError(`ZIP内の「${entry.name}」が破損しています。`);
  }
  return result;
}

export async function importArchive(file: File): Promise<Article> {
  if (file.size > zipFileLimit) return archiveError('ZIPのサイズが上限を超えています。');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = readDirectory(bytes);
  const files = entries.filter((entry) => !entry.directory);
  const markdown = files.filter((entry) => /\.md$/i.test(entry.name));
  if (markdown.length === 1 && /^[^/]+\.md$/.test(markdown[0].name) &&
    entries.some((entry) => entry.name.startsWith('images/')) &&
    entries.every((entry) => entry === markdown[0] || entry.name.startsWith('images/'))) {
    return archiveError('これは確認用ZIPです。同じ提出先の「解凍厳禁_…zip」を選んでください。');
  }
  const match = markdown.length === 1 && /^src\/content\/(news|works)\/([^/]+)\.md$/.exec(markdown[0].name);
  if (!match) return archiveError('ZIP内には src/content/news/ または src/content/works/ の直下にMarkdownが1件必要です。');
  const kind = match[1] as Kind;
  const id = match[2];
  const invalidId = idError(kind, id);
  if (invalidId) return archiveError(invalidId);
  const article = deserialize(kind, id, decode(await extract(bytes, markdown[0]), 'Markdown'),
    new Set(files.map((entry) => entry.name)));
  const folder = `public${imageFolder(article)}/`;
  const uses = imageUses(article);
  const expected = new Map<string, string>();
  for (const entry of files) {
    const name = entry.name.startsWith(folder) ? entry.name.slice(folder.length).normalize('NFC') : '';
    if (!uses.has(name)) continue;
    const clash = [...expected].find(([, other]) => sameImageName(other, name));
    if (clash) return archiveError(`ZIP内の「${clash[0]}」と「${entry.name}」は大文字・小文字などの違いしかありません。`);
    expected.set(entry.name, name);
  }
  const allowedFolders = new Set<string>();
  for (const file of [markdown[0].name, ...expected.keys()]) {
    for (let slash = file.indexOf('/'); slash !== -1; slash = file.indexOf('/', slash + 1)) {
      allowedFolders.add(file.slice(0, slash + 1));
    }
  }
  for (const entry of entries) {
    if (entry === markdown[0]) continue;
    if (entry.directory && allowedFolders.has(entry.name)) await extract(bytes, entry);
    else if (!expected.has(entry.name)) return archiveError(`ZIPに記事が使っていない項目「${entry.name}」があります。`);
  }
  const images: Asset[] = [];
  try {
    for (const entry of files) {
      const name = expected.get(entry.name);
      if (name) images.push(await loadImage(name, new Blob([await extract(bytes, entry)])));
    }
    article.images = images;
    const issues = validate(article, 'import');
    if (issues.length) return archiveError(issues[0].message);
    return article;
  } catch (error) {
    releaseImages(images);
    throw error;
  }
}

export type Download = { name: string; blob: Blob };
export async function exportArchives(article: Article): Promise<[Download, Download]> {
  const issues = validate(article);
  if (issues.length) return archiveError(issues[0].message);
  const name = articleName(article);
  const paths = [`${name}.md`, articlePath(article)];
  const content = [strToU8(serialize(article, true)), strToU8(serialize(article, false))];
  const filenames = [`確認用_${name}.zip`, `解凍厳禁_${name}.zip`];
  const uses = imageUses(article);
  const images = article.images.filter((asset) => uses.has(asset.name));
  const imageSize = images.reduce((total, asset) => total + asset.blob.size, 0);
  if (content.some((markdown) => markdown.length + imageSize > limit)) {
    return archiveError('画像とMarkdownを合わせた展開後のサイズが100 MiBを超えています。');
  }
  if (images.length + 2 > entryLimit) return archiveError('ZIPに収録できるファイル件数を超えています。');
  const original = await Promise.all(images.map(async (image) => new Uint8Array(await image.blob.arrayBuffer())));
  const make = (review: boolean): Download => {
    const index = review ? 0 : 1;
    const items: Zippable = Object.create(null);
    items[paths[index]] = content[index];
    if (review) items['images/'] = [new Uint8Array(), { level: 0 }];
    images.forEach((image, i) => {
      const directory = review ? 'images' : `public${imageFolder(article)}`;
      const path = `${directory}/${image.name}`;
      if (strToU8(path).length > 65535) archiveError(`「${image.name}」のZIP内パスが長すぎます。短い名前を指定してください。`);
      items[path] = [original[i], { level: 0 }];
    });
    if (strToU8(paths[index]).length > 65535) archiveError('識別子が長すぎてZIPに保存できません。短い作品IDを指定してください。');
    const data = zipSync(items);
    if (data.length > zipFileLimit) return archiveError('ZIPのサイズが上限を超えています。');
    return { name: filenames[index], blob: new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' }) };
  };
  // Check the exact outgoing document against the same parser used for re-editing.
  const canonical = deserialize(article.kind, name, utf8.decode(content[1]), new Set(
    images.map((asset) => `public${imageFolder(article)}/${asset.name}`),
  ));
  canonical.images = images;
  const roundtripIssues = validate(canonical);
  if (roundtripIssues.length) return archiveError(roundtripIssues[0].message);
  if (serialize(canonical, false) !== utf8.decode(content[1]) || serialize(canonical, true) !== utf8.decode(content[0])) {
    return archiveError('書き出す内容を読み込み直すと元と一致しないため、書き出しを止めました。入力内容を確認し、解決しない場合は管理係に連絡してください。');
  }
  return [make(true), make(false)];
}
