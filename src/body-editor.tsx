import { useRef } from 'react';
import {
  articleSections, listItem, nextKey, runText, sections,
  type Article, type Asset, type Block, type Issue, type Section,
} from './article';

type ImageBlock = Extract<Block, { type: 'image' }>;
type ListBlock = Extract<Block, { items: unknown }>;

const imageAccept = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif,.heics,.hif';
export type ImageProblems = Record<string, string[]>;
type Placement<T> = { value: T; focus?: string };
type Upload<T> = (files: File[], target: string, place: (value: T, names: string[]) => Placement<T>, replace?: string) => void;
export type ImageUpload = Upload<Article>;
type SectionUpload = Upload<Block[]>;

function ImageErrors({ problems }: { problems?: string[] }) {
  if (!problems?.length) return null;
  return <ul className="error-text error-list" role="alert">
    {problems.map((problem, index) => <li key={index}>{problem}</li>)}
  </ul>;
}

function imageBlock(name: string): ImageBlock {
  return { key: nextKey(), type: 'image', name, alt: '' };
}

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

function ImageBlockEditor({ block, label, index, blocks, images, issues, update, upload, problems }: {
  block: ImageBlock; label: string; index: number; blocks: Block[]; images: Asset[]; issues: Issue[];
  update: (blocks: Block[]) => void; upload: SectionUpload; problems: ImageProblems;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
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
        <div className="tools">
          <span className="filename">{block.name}</span>
          <button type="button" className="tool" onClick={() => fileInput.current?.click()}>差し替え</button>
          <input ref={fileInput} type="file" accept={imageAccept} className="visually-hidden" aria-label={label + 'の差し替えファイル'}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) upload([file], id, (current, [name]) => ({
                value: current.map((other) => other.key === block.key ? { ...block, name } : other),
              }), block.name);
              event.currentTarget.value = '';
            }} />
        </div>
        <label>画像の説明（代替テキスト） <span className="required">必須</span>
          <input value={block.alt} placeholder="画像に写っている内容" aria-invalid={errors.length > 0}
            aria-required="true" aria-describedby={errors.length ? id + '-errors' : undefined}
            onChange={(event) => update(blocks.map((other) =>
              other.key === block.key ? { ...block, alt: event.target.value } : other))} />
        </label>
      </div>
    </div>
    <ImageErrors problems={problems[id]} />
    {errors.length > 0 && <div id={id + '-errors'}>
      {errors.map((error) => <p className="error-text" key={error.message}>{error.message}</p>)}
    </div>}
  </div>;
}

function IntroEditor({ blocks, images, issues, problems, upload, update }: {
  blocks: Block[]; images: Asset[]; issues: Issue[]; problems: ImageProblems;
  upload: SectionUpload; update: (blocks: Block[]) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  return <>
    <div className="intro-controls">
      <button type="button" className="tool" data-error-target onClick={() => fileInput.current?.click()}>
        ファイルから冒頭画像を選ぶ
      </button>
      <input ref={fileInput} type="file" accept={imageAccept} multiple className="visually-hidden"
        aria-label="冒頭画像ファイル" onChange={(event) => {
          upload([...event.currentTarget.files ?? []], 'intro', (current, names) => {
            const added = names.map(imageBlock);
            return { value: [...current, ...added], focus: 'block-' + added[0].key };
          });
          event.currentTarget.value = '';
        }} />
      <ImageErrors problems={problems.intro} />
    </div>
    {blocks.map((block, index) => block.type === 'image' &&
      <ImageBlockEditor key={block.key} block={block} label={'冒頭画像 ' + (index + 1)}
        index={index} blocks={blocks} images={images} issues={issues} update={update} upload={upload} problems={problems} />)}
  </>;
}

export type ProseSegment = { type: 'image'; index: number } | { type: 'text'; start: number; end: number };

// Images keep their position; each run of text blocks between them is edited as one text area.
export function proseSegments(blocks: Block[]): ProseSegment[] {
  const segments: ProseSegment[] = [];
  let start = 0;
  blocks.forEach((block, index) => {
    if (block.type !== 'image') return;
    segments.push({ type: 'text', start, end: index }, { type: 'image', index });
    start = index + 1;
  });
  segments.push({ type: 'text', start, end: blocks.length });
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

type TextPosition = { start: number; end: number; offset: number };

function imageAtCursor(blocks: Block[], { start, end, offset }: TextPosition, names: string[]): Placement<Block[]> {
  const value = proseText(blocks.slice(start, end));
  const added = names.map(imageBlock);
  const focus = 'block-' + added[0].key;
  if (offset === 0 || offset >= value.length) {
    const index = offset === 0 ? start : end;
    return { value: [...blocks.slice(0, index), ...added, ...blocks.slice(index)], focus };
  }
  const createText = (text: string): Block => ({
    key: nextKey(), type: 'paragraph', runs: [{ type: 'text', text }],
  });
  return {
    value: [...blocks.slice(0, start), createText(value.slice(0, offset)), ...added,
      createText(value.slice(offset)), ...blocks.slice(end)],
    focus,
  };
}

function ProseField({ section, blocks, images, issues, update, invalid, upload, problems }: {
  section: 'body' | 'overview'; blocks: Block[]; images: Asset[]; issues: Issue[];
  update: (blocks: Block[]) => void; invalid: boolean; upload: SectionUpload; problems: ImageProblems;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const activeArea = useRef<HTMLTextAreaElement>(null);
  const insertPosition = useRef<TextPosition | null>(null);
  function currentPosition(): TextPosition {
    const active = activeArea.current;
    if (active && editor.current?.contains(active)) {
      return { start: Number(active.dataset.start), end: Number(active.dataset.end), offset: active.selectionEnd };
    }
    return { start: blocks.length, end: blocks.length, offset: 0 };
  }
  const info = sections[section];
  const segments = proseSegments(blocks);
  const textCount = segments.filter((segment) => segment.type === 'text').length;
  let textIndex = 0;
  let imageIndex = 0;
  const hasLegacyFormatting = blocks.some((block) => block.type !== 'image' && (block.type !== 'paragraph' ||
    block.runs.some((run) => run.type === 'strong' || run.type === 'link')));

  return <div ref={editor} className="prose-editor">
    <div className="prose-image-controls">
      <button type="button" className="primary prose-image-button" aria-describedby={'insert-' + section + '-hint'}
        onClick={() => {
          insertPosition.current = currentPosition();
          fileInput.current?.click();
        }}>＋ カーソル位置に画像を挿入</button>
      <p className="field-hint" id={'insert-' + section + '-hint'}>本文の好きな位置をクリックしてから押してください。位置を選んでいない場合は末尾に入ります。</p>
      <input ref={fileInput} type="file" accept={imageAccept} multiple className="visually-hidden"
        aria-label={info.title + 'に挿入する画像ファイル'} onChange={(event) => {
          const position = insertPosition.current ?? currentPosition();
          insertPosition.current = null;
          upload([...event.currentTarget.files ?? []], section, (current, names) => imageAtCursor(current, position, names));
          event.currentTarget.value = '';
        }} />
      <ImageErrors problems={problems[section]} />
    </div>
    {segments.map((segment) => {
      if (segment.type === 'image') {
        const block = blocks[segment.index] as ImageBlock;
        return <ImageBlockEditor key={block.key} block={block} label={'本文画像 ' + (++imageIndex)} index={segment.index}
          blocks={blocks} images={images} issues={issues} update={update} upload={upload} problems={problems} />;
      }
      textIndex++;
      const label = textCount > 1 ? `${info.title}（${textIndex}）` : info.title;
      // Key text areas by position so the first keystroke in an empty field keeps focus.
      return <textarea key={'text-' + textIndex} rows={textCount === 1 ? 5 : 3}
        value={proseText(blocks.slice(segment.start, segment.end))} data-start={segment.start} data-end={segment.end}
        onFocus={(event) => { activeArea.current = event.currentTarget; }}
        placeholder={info.example} aria-label={label}
        aria-required="true" aria-invalid={invalid} aria-describedby={'section-' + section + '-hint' +
          (invalid ? ' section-' + section + '-error' : '')}
        onChange={(event) => update(editProseText(blocks, segment.start, segment.end, event.target.value))} />;
    })}
    {hasLegacyFormatting && <p className="field-hint">以前のZIPの書式は、文章の書き換えや途中への画像挿入で普通の文章に変わります。</p>}
  </div>;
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

export function BodyEditor({ article, issues, update, upload, problems }: {
  article: Article; issues: Issue[]; update: (section: Section, blocks: Block[]) => void;
  upload: ImageUpload; problems: ImageProblems;
}) {
  return <>{articleSections(article.kind).map((section) => {
    const id = 'section-' + section;
    const { title, hint } = sections[section];
    const blocks = article.blocks[section];
    const error = issues.find((issue) => issue.field === id);
    const change = (next: Block[]) => update(section, next);
    const uploadHere: SectionUpload = (files, target, place, replace) =>
      upload(files, target, (current, names) => {
        const { value, focus } = place(current.blocks[section], names);
        return { value: { ...current, blocks: { ...current.blocks, [section]: value } }, focus };
      }, replace);
    return <section className="panel body-panel" key={section} id={id} tabIndex={-1}
      aria-labelledby={id + '-title'} aria-describedby={error ? id + '-error' : undefined}>
      <div className="panel-heading">
        <h2 id={id + '-title'}>{title}<span className="required">必須</span></h2>
        <p id={id + '-hint'}>{hint}</p>
      </div>
      {section === 'intro' ? <IntroEditor blocks={blocks}
        images={article.images} issues={issues} problems={problems} upload={uploadHere} update={change} />
        : section === 'body' || section === 'overview'
          ? <ProseField section={section} blocks={blocks} images={article.images} issues={issues}
            update={change} invalid={Boolean(error)} upload={uploadHere} problems={problems} />
          : <BulletList section={section} blocks={blocks} update={change} invalid={Boolean(error)} />}
      {error && <p className="error-text" id={id + '-error'}>{error.message}</p>}
    </section>;
  })}</>;
}
