import { newArticle, type Article, type Asset, type Block, type Work } from '../src/article';

export const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
export const asset = (name: string, bytes = png): Asset => ({ name, blob: new Blob([bytes], { type: 'image/png' }), url: 'blob:test' });
export const text = (key: string, value: string): Block => ({ key, type: 'paragraph', runs: [{ type: 'text', text: value }] });
const bullets = (key: string, value: string): Block => ({ key, type: 'bullets', items: [{ key: key + 'i', runs: [{ type: 'text', text: value }] }] });
export const image = (key: string, name: string, alt = 'alt'): Block => ({ key, type: 'image', name, alt });

export function work(names: string[]): Work {
  const article = newArticle('works') as Work;
  Object.assign(article, { id: 'Sky2026', title: 't', description: 'd', team: ['cg'], creators: ['検証作者'], tags: ['検証タグ'] });
  article.images = names.map((name) => asset(name));
  article.blocks.intro = names.map((name, index) => image('i' + index, name));
  article.blocks.overview = [text('o', 'ov')];
  article.blocks.tools = [bullets('t', 'T')];
  article.blocks.details = [bullets('d', 'D')];
  return article;
}

export function news(body: Block[], names: string[]): Article {
  const article = newArticle('news');
  Object.assign(article, { title: 't', description: 'd' });
  article.images = names.map((name) => asset(name));
  article.blocks.intro = [image('intro', names[0])];
  article.blocks.body = body;
  return article;
}
