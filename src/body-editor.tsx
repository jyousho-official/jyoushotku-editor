import { useRef, useState } from 'react';
import {
  articleSections, listItem, nextKey, runText, sections,
  type Article, type Asset, type Block, type Issue, type Section,
} from './article';

type ImageBlock = Extract<Block, { type: 'image' }>;
type ListBlock = Extract<Block, { items: unknown }>;

function move<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

function focusInput(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.querySelector<HTMLElement>('input, textarea')?.focus());
}

function OrderButtons({ label, index, length, reorder, remove }: {
  label: string; index: number; length: number; reorder: (index: number) => void; remove: () => void;
}) {
  return <div className="tools order-buttons">
    <button type="button" className="icon-button" disabled={index === 0} title="上へ移動"
      aria-label={label + 'を上へ移動'} onClick={() => reorder(index - 1)}>↑</button>
    <button type="button" className="icon-button" disabled={index === length - 1} title="下へ移動"
      aria-label={label + 'を下へ移動'} onClick={() => reorder(index + 1)}>↓</button>
    <button type="button" className="icon-button subtle" title="削除" aria-label={label + 'を削除'} onClick={remove}>×</button>
  </div>;
}

function ImageBlockEditor({ block, label, index, blocks, images, issues, update }: {
  block: ImageBlock; label: string; index: number; blocks: Block[]; images: Asset[]; issues: Issue[];
  update: (blocks: Block[]) => void;
}) {
  const id = 'block-' + block.key;
  const errors = issues.filter((issue) => issue.field === id);
  const asset = images.find((image) => image.name === block.name);
  return <div className="block" id={id}>
    <div className="block-heading">
      <span>{label}</span>
      <OrderButtons label={label} index={index} length={blocks.length}
        reorder={(to) => update(move(blocks, index, to))}
        remove={() => update(blocks.filter((other) => other.key !== block.key))} />
    </div>
    <div className="image-block">
      {asset && <img src={asset.url} alt="" />}
      <div>
        <div className="filename">{block.name}</div>
        <label>画像の説明（代替テキスト） <span className="required">必須</span>
          <input value={block.alt} placeholder="画像に写っている内容" aria-invalid={errors.length > 0}
            aria-required="true" aria-describedby={errors.length ? id + '-errors' : undefined}
            onChange={(event) => update(blocks.map((other) =>
              other.key === block.key ? { ...block, alt: event.target.value } : other))} />
        </label>
      </div>
    </div>
    {errors.length > 0 && <div id={id + '-errors'}>
      {errors.map((error) => <p className="error-text" key={error.message}>{error.message}</p>)}
    </div>}
  </div>;
}

function IntroEditor({ blocks, images, issues, problems, upload, update }: {
  blocks: ImageBlock[]; images: Asset[]; issues: Issue[]; problems: string[];
  upload: (files: File[]) => void; update: (blocks: Block[]) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [imageName, setImageName] = useState('');

  return <>
    <div className="intro-controls">
      <button type="button" className="tool" data-error-target onClick={() => fileInput.current?.click()}>
        ファイルから冒頭画像を選ぶ
      </button>
      <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        multiple hidden aria-label="冒頭画像ファイル" onChange={(event) => {
          upload([...event.currentTarget.files ?? []]);
          event.currentTarget.value = '';
        }} />
      {images.length > 0 && <div className="image-insert">
        <select aria-label="冒頭画像に挿入する画像" value={imageName} onChange={(event) => setImageName(event.target.value)}>
          <option value="">画像棚から選ぶ</option>
          {images.map((asset) => <option key={asset.name}>{asset.name}</option>)}
        </select>
        <button type="button" className="tool" disabled={!images.some((asset) => asset.name === imageName)}
          onClick={() => {
            const block: ImageBlock = { key: nextKey(), type: 'image', name: imageName, alt: '' };
            update([...blocks, block]);
            focusInput('block-' + block.key);
          }}>＋ 画像を挿入</button>
      </div>}
      {problems.length > 0 && <ul className="error-text error-list" role="alert">
        {problems.map((problem, index) => <li key={index}>{problem}</li>)}
      </ul>}
    </div>
    {blocks.map((block, index) => <ImageBlockEditor key={block.key} block={block} label={'冒頭画像 ' + (index + 1)}
      index={index} blocks={blocks} images={images} issues={issues} update={update} />)}
  </>;
}

export type ProseSegment = { type: 'image'; index: number } | { type: 'text'; start: number; end: number };

// Images keep their position; each run of text blocks between them is edited as one text area.
export function proseSegments(blocks: Block[]): ProseSegment[] {
  const segments: ProseSegment[] = [];
  blocks.forEach((block, index) => {
    const last = segments.at(-1);
    if (block.type === 'image') segments.push({ type: 'image', index });
    else if (last?.type === 'text') last.end = index + 1;
    else segments.push({ type: 'text', start: index, end: index + 1 });
  });
  if (!segments.some((segment) => segment.type === 'text')) segments.push({ type: 'text', start: blocks.length, end: blocks.length });
  return segments;
}

export function proseText(blocks: Block[]): string {
  return blocks.map((block) => {
    if (block.type === 'image') return '';
    if (!('items' in block)) return runText(block.runs);
    return block.items.map((item, index) =>
      (block.type === 'numbers' ? (index + 1) + '. ' : '・') + runText(item.runs)).join('\n');
  }).join('\n\n');
}

export function editProseText(blocks: Block[], start: number, end: number, text: string): Block[] {
  return [...blocks.slice(0, start), {
    key: start < end ? blocks[start].key : nextKey(), type: 'paragraph', runs: [{ type: 'text', text }],
  }, ...blocks.slice(end)];
}

function ProseField({ section, blocks, images, issues, update, invalid }: {
  section: 'body' | 'overview'; blocks: Block[]; images: Asset[]; issues: Issue[];
  update: (blocks: Block[]) => void; invalid: boolean;
}) {
  const info = sections[section];
  const segments = proseSegments(blocks);
  const textCount = segments.filter((segment) => segment.type === 'text').length;
  let textIndex = 0;
  let imageIndex = 0;
  const hasLegacyFormatting = blocks.some((block) => block.type !== 'image' && (block.type !== 'paragraph' ||
    block.runs.some((run) => run.type === 'strong' || run.type === 'link')));

  return <>
    {segments.map((segment) => {
      if (segment.type === 'image') {
        const block = blocks[segment.index] as ImageBlock;
        return <ImageBlockEditor key={block.key} block={block} label={'本文画像 ' + (++imageIndex)} index={segment.index}
          blocks={blocks} images={images} issues={issues} update={update} />;
      }
      textIndex++;
      const label = textCount > 1 ? `${info.title}（${textIndex}）` : info.title;
      // Key text areas by position so the first keystroke in an empty field keeps focus.
      return <textarea key={'text-' + textIndex} rows={5} value={proseText(blocks.slice(segment.start, segment.end))}
        placeholder={info.example} aria-label={label}
        aria-required="true" aria-invalid={invalid} aria-describedby={'section-' + section + '-hint' +
          (invalid ? ' section-' + section + '-error' : '')}
        onChange={(event) => update(editProseText(blocks, segment.start, segment.end, event.target.value))} />;
    })}
    {hasLegacyFormatting && <p className="field-hint">以前のZIPの書式は、この欄を書き換えると普通の文章に変わります。</p>}
  </>;
}

function BulletList({ section, blocks, invalid, update }: {
  section: 'tools' | 'details'; blocks: Block[]; invalid: boolean; update: (blocks: Block[]) => void;
}) {
  const list = blocks.find((block): block is ListBlock => block.type === 'bullets');
  const items = list?.items ?? [];
  const setItems = (next: ListBlock['items']) =>
    update([{ key: list?.key ?? nextKey(), type: 'bullets', items: next }]);

  return <div className="bullet-editor">
    {items.map((item, index) => {
      const label = '項目 ' + (index + 1);
      const value = runText(item.runs);
      const props = {
        value, 'aria-label': label,
        'aria-invalid': invalid && !value.trim(),
        placeholder: index === 0 ? sections[section].example : undefined,
        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
          setItems(items.map((entry) => entry.key === item.key
            ? { ...entry, runs: [{ type: 'text', text: event.target.value }] } : entry));
        },
      };
      return <div className="bullet-row" id={'list-item-' + item.key} key={item.key}>
        {value.includes('\n') ? <textarea rows={2} {...props} /> : <input {...props} />}
        <OrderButtons label={label + ' '} index={index} length={items.length}
          reorder={(to) => setItems(move(items, index, to))}
          remove={() => setItems(items.filter((entry) => entry.key !== item.key))} />
      </div>;
    })}
    <button type="button" className="tool" data-error-target={items.length === 0 || undefined} onClick={() => {
      const item = listItem();
      setItems([...items, item]);
      focusInput('list-item-' + item.key);
    }}>＋ 項目を追加</button>
  </div>;
}

export function BodyEditor({ article, issues, update, uploadIntro, introProblems }: {
  article: Article; issues: Issue[]; update: (section: Section, blocks: Block[]) => void;
  uploadIntro: (files: File[]) => void; introProblems: string[];
}) {
  return <>{articleSections(article.kind).map((section) => {
    const id = 'section-' + section;
    const { title, hint } = sections[section];
    const blocks = article.blocks[section];
    const error = issues.find((issue) => issue.field === id);
    const change = (next: Block[]) => update(section, next);
    return <section className="panel body-panel" key={section} id={id} tabIndex={-1}
      aria-labelledby={id + '-title'} aria-describedby={error ? id + '-error' : undefined}>
      <div className="panel-heading">
        <h2 id={id + '-title'}>{title}<span className="required">必須</span></h2>
        <p id={id + '-hint'}>{hint}</p>
      </div>
      {section === 'intro' ? <IntroEditor blocks={blocks.filter((block) => block.type === 'image')}
        images={article.images} issues={issues} problems={introProblems} upload={uploadIntro} update={change} />
        : section === 'body' || section === 'overview'
          ? <ProseField section={section} blocks={blocks} images={article.images} issues={issues}
            update={change} invalid={Boolean(error)} />
          : <BulletList section={section} blocks={blocks} update={change} invalid={Boolean(error)} />}
      {error && <p className="error-text" id={id + '-error'}>{error.message}</p>}
    </section>;
  })}</>;
}
