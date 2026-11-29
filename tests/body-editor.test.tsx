// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { imageUses, type Article } from '../src/article';
import { BodyEditor } from '../src/body-editor';
import { asset, image, news, text } from './helpers';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
let latest: Article;
function Harness({ initial }: { initial: Article }) {
  const [article, setArticle] = useState(initial);
  latest = article;
  return <BodyEditor article={article} issues={[]} problems={{}}
    upload={(files, _, place) => {
      const names = files.map((file) => file.name);
      setArticle(place({ ...article, images: [...article.images, ...names.map((name) => asset(name))] }, names).value);
    }}
    update={(section, blocks) => setArticle({ ...article, blocks: { ...article.blocks, [section]: blocks } })} />;
}

const container = document.createElement('div');
document.body.append(container);
const root = createRoot(container);
afterEach(() => act(() => root.render(<></>)));

function type(element: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}
const shape = () => latest.blocks.body.map((block) => block.type === 'image' ? `img:${block.name}` :
  'runs' in block ? block.runs.map((run) => run.type === 'break' ? '\n' : run.text).join('') : block.type);

describe('legacy images inside the news body', () => {
  const legacy = () => news([text('p1', 'first'), image('img', 'mid.png', 'middle'), text('p2', 'second')], ['top.png', 'mid.png']);

  it('keeps the image between paragraphs when text is edited', async () => {
    await act(() => root.render(<Harness initial={legacy()} />));
    const area = container.querySelector<HTMLTextAreaElement>('#section-body textarea')!;
    await act(() => type(area, 'first edited'));
    expect(shape()).toEqual(['first edited', 'img:mid.png', 'second']);
    expect(area.value).toBe('first edited');
  });

  it('shows the body image and lets it be deleted, removing its reference', async () => {
    await act(() => root.render(<Harness initial={legacy()} />));
    const remove = container.querySelector<HTMLButtonElement>('#section-body button[aria-label="本文画像 1を削除"]');
    expect(remove).not.toBeNull();
    expect(container.querySelector('#section-body')!.textContent).toContain('mid.png');
    await act(() => remove!.click());
    expect(shape()).toEqual(['first', 'second']);
    expect(imageUses(latest).has('mid.png')).toBe(false);
  });

  it('a new article still starts with one empty text area (regression)', async () => {
    const fresh = news([], ['top.png']);
    await act(() => root.render(<Harness initial={fresh} />));
    const areas = container.querySelectorAll<HTMLTextAreaElement>('#section-body textarea');
    expect(areas).toHaveLength(1);
    await act(() => type(areas[0], 'hello'));
    expect(shape()).toEqual(['hello']);
    // Same DOM node: the first keystroke must not remount the field (which would drop focus).
    expect(container.querySelector('#section-body textarea')).toBe(areas[0]);
  });
});

describe('direct file selection in the body', () => {
  async function selectImage(area: HTMLTextAreaElement, offset: number) {
    const section = container.querySelector('#section-body')!;
    const button = section.querySelector<HTMLButtonElement>('.prose-image-button')!;
    const file = section.querySelector<HTMLInputElement>('input[type="file"]')!;
    await act(() => {
      area.focus();
      area.setSelectionRange(offset, offset);
      button.click();
      // Moving the selection after opening the picker must keep the captured insertion point.
      area.setSelectionRange(0, 0);
      Object.defineProperty(file, 'files', { value: [new File(['png'], 'added.png', { type: 'image/png' })] });
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  it('places the image inside a line and keeps the text on both sides', async () => {
    await act(() => root.render(<Harness initial={news([text('p', 'first second')], ['top.png'])} />));
    const area = container.querySelector<HTMLTextAreaElement>('#section-body textarea')!;
    await selectImage(area, 6);
    expect(shape()).toEqual(['first ', 'img:added.png', 'second']);
  });

  it('leaves an editable text area after an image inserted at the end', async () => {
    await act(() => root.render(<Harness initial={news([text('p', 'first')], ['top.png'])} />));
    const area = container.querySelector<HTMLTextAreaElement>('#section-body textarea')!;
    await selectImage(area, area.value.length);
    const areas = container.querySelectorAll<HTMLTextAreaElement>('#section-body textarea');
    expect(areas).toHaveLength(2);
    await act(() => type(areas[1], 'second'));
    expect(shape()).toEqual(['first', 'img:added.png', 'second']);
  });
});
