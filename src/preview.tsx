import { Fragment, useState } from 'react';
import type { RootContent, PhrasingContent } from 'mdast';
import { articleName, club, kindLabel, teams, toolTags, validDate, type Article } from './article';
import { articleBody, workLink } from './markdown';

function formatDate(date: string, list = false) {
  if (!validDate(date)) return '公開日未入力';
  const [year, month, day] = date.split('-');
  return list ? `${+year}/${month}/${day}` : `${+year}年${+month}月${+day}日`;
}

function Inline({ nodes }: { nodes: PhrasingContent[] }) {
  return nodes.map((node, index) => {
    if (node.type === 'text') return <Fragment key={index}>{node.value}</Fragment>;
    if (node.type === 'break' || (node.type === 'html' && node.value === '<br>')) return <br key={index} />;
    if (node.type === 'strong') return <strong key={index}><Inline nodes={node.children} /></strong>;
    if (node.type === 'link') return <span key={index} className="preview-link" title={node.url} tabIndex={0}>
      <Inline nodes={node.children} /><span className="link-destination">{node.url}</span>
    </span>;
    if (node.type === 'image') return node.url
      ? <img key={index} src={node.url} alt={node.alt ?? ''} />
      : <span key={index} className="placeholder">画像が見つかりません</span>;
    return null;
  });
}
function Prose({ nodes }: { nodes: RootContent[] }) {
  return nodes.map((node, index) => {
    if (node.type === 'paragraph') return <p key={index}><Inline nodes={node.children} /></p>;
    if (node.type === 'heading') {
      const Heading = node.depth === 2 ? 'h2' : 'h3';
      return <Heading key={index}><Inline nodes={node.children} /></Heading>;
    }
    if (node.type === 'list') {
      const List = node.ordered ? 'ol' : 'ul';
      return <List key={index}>{node.children.map((item, i) =>
        <li key={i}>{item.children.map((child, j) => child.type === 'paragraph' &&
          <Inline key={j} nodes={child.children} />)}</li>)}</List>;
    }
    return null;
  });
}

export function Preview({ article }: { article: Article }) {
  const [list, setList] = useState(false);
  const title = article.title.trim() ? article.title : 'タイトル未入力';
  const description = article.description.trim() ? article.description : '説明未入力';
  const cover = article.kind === 'works' ? article.images.find((image) => image.name === article.cover)?.url : '';
  const team = article.kind === 'works' ? article.team.map((id) => teams[id]).join(' / ') || '所属班未選択' : '';
  const author = article.kind === 'works' && article.creator.trim() ? article.creator : club;
  const authorIcon = <span className="site-icon person-icon" aria-hidden="true" />;
  const dateIcon = <span className="site-icon calendar-icon" aria-hidden="true" />;
  const folderIcon = <span className="site-icon folder-icon" aria-hidden="true" />;
  const url = workLink(article);
  const tags = article.kind === 'works' ? toolTags(article) : [];
  const body = articleBody(article, (name) => article.images.find((image) => image.name === name)?.url ?? '');
  const id = articleName(article);
  return <aside className="preview" aria-label="プレビュー">
    <div className="preview-bar">
      <div><span className="live-dot" aria-hidden="true" /><h2>プレビュー</h2></div>
      <div className="view-toggle" role="group" aria-label="プレビュー形式">
        <button type="button" aria-pressed={!list} onClick={() => setList(false)}>詳細</button>
        <button type="button" aria-pressed={list} onClick={() => setList(true)}>一覧</button>
      </div>
    </div>
    <div className="preview-context">
      <a className="local-link preview-return" href="#editor">編集へ ↑</a>
      <span className="route">/{article.kind}{!list && (id ? `/${id}` : '/…')}</span>
      {article.draft && <span className="draft-label">下書き・公式サイトでは非表示</span>}
    </div>
    <div className={`preview-window ${article.kind}`}>
      {list && article.kind === 'news' && <div className="news-row">
        <time dateTime={validDate(article.publishedAt) ? article.publishedAt : undefined}>{formatDate(article.publishedAt)}</time>
        <strong>{title}</strong><span>{description}</span>
      </div>}
      {list && article.kind === 'works' && <article className="work-card">
        <div className="work-thumb">{cover ? <img src={cover} alt={article.imageAlt} /> :
          <div className="placeholder landscape" role="img" aria-label="カバー画像なし" />}</div>
        <div className="card-copy">
          <h3>{title}</h3><p>{description}</p>
          <div className="article-meta"><span>{folderIcon} {team}</span><span>{dateIcon} {formatDate(article.publishedAt, true)}</span></div>
          <span className="card-arrow" aria-hidden="true">→</span>
        </div>
      </article>}
      {!list && <article className="preview-article">
        <button type="button" className="back-display" onClick={() => setList(true)}>← {article.kind === 'works' ? '作品集' : kindLabel.news + '一覧'}へ戻る</button>
        <header>
          <h1>{title}</h1>
          <p>{description}</p>
          <div className="article-meta">
            <span>{authorIcon} {author}</span>
            <span>{dateIcon} {formatDate(article.publishedAt)}</span>
            {article.kind === 'news' && article.updatedAt && <span>更新: {formatDate(article.updatedAt)}</span>}
          </div>
        </header>
        {cover && <img className="cover-preview" src={cover} alt={article.kind === 'works' ? article.imageAlt : ''} />}
        <div className="preview-prose">
          {article.kind === 'works' && <div className="work-summary">
            <span>{folderIcon} <strong>所属班</strong> {team}</span>
            {tags.length > 0 && <div className="preview-tags">{tags.map((tag, index) => <span key={index}>{tag}</span>)}</div>}
          </div>}
          {body.children.length ? <Prose nodes={body.children} /> : <p className="missing-content">本文を入力すると、ここに表示されます。</p>}
          {url && <div className="work-action"><span className="preview-link" title={url} tabIndex={0}>
            作品を開く ↗<span className="link-destination">{url}</span>
          </span></div>}
        </div>
      </article>}
    </div>
  </aside>;
}
