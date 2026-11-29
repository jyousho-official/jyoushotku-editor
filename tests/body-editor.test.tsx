// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { imageUses, type Article } from '../src/article';
import { BodyEditor } from '../src/body-editor';
import { image, news, text } from './helpers';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
let latest: Article;
function Harness({ initial }: { initial: Article }) {
  const [article, setArticle] = useState(initial);
  latest = article;
  return <BodyEditor article={article} issues={[]} uploadIntro={() => {}} introProblems={[]}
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

  it('shows the body image and lets it be deleted, freeing it from the shelf', async () => {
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
