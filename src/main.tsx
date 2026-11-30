import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { exportArchive, importArchive } from './archive';
import {
  articleName, club, idError, imageUses, kindLabel, loadImage, newArticle,
  releaseImages, sameImageName, teams, validate, validDate,
  type Article, type Asset, type Block, type Issue, type Kind, type Section, type Team,
} from './article';
import { BodyEditor, type ImageProblems, type ImageUpload } from './body-editor';
import { Preview } from './preview';
import { closeMessage, needsWarning, nextSaveState, type SaveState, type SaveEvent } from './save-state';
import './styles.css';

type Output = { name: string; url: string };
const readable = (error: unknown) => error instanceof Error ? error.message : '処理中にエラーが発生しました。';
const archiveHint = 'このエディタで書き出した再編集用ZIPを選んでください。再作成できる場合は提出元に新しいZIPの書き出しを依頼してください。';

function Field({ id, label, required, error, children, hint }: {
  id: string; label: string; required?: boolean; error?: string; children: ReactNode; hint?: ReactNode;
}) {
  return <div className="field">
    <label htmlFor={id}>{label}{required && <span className="required">必須</span>}</label>
    {children}
    {error && <p className="error-text" id={id + '-error'}>{error}</p>}
    {hint && <div className="field-hint">{hint}</div>}
  </div>;
}

function ListField({ id, label, values, onChange, addLabel, placeholder, error }: {
  id: string; label: string; values: string[]; onChange: (values: string[]) => void;
  addLabel: string; placeholder?: string; error?: string;
}) {
  const list = values.length ? values : [''];
  return <div className="field" id={id} tabIndex={-1} aria-describedby={error ? id + '-error' : undefined}>
    <label htmlFor={`${id}-0`}>{label}<span className="required">必須</span></label>
    {list.map((value, index) =>
      <div className="name-row" key={index}>
        <input id={`${id}-${index}`} value={value} placeholder={placeholder} aria-invalid={Boolean(error)}
          aria-required={index === 0} aria-describedby={error ? id + '-error' : undefined}
          onChange={(event) => onChange(list.map((item, i) => i === index ? event.target.value : item))} />
        {list.length > 1 && <button type="button" className="icon-button subtle" title="削除"
          aria-label={`${label}を削除`} onClick={() => onChange(list.filter((_, i) => i !== index))}>×</button>}
      </div>)}
    <button type="button" className="tool add-item" onClick={() => {
      onChange([...list, '']);
      queueMicrotask(() => document.getElementById(`${id}-${list.length}`)?.focus());
    }}>{addLabel}</button>
    {error && <p id={id + '-error'} className="error-text">{error}</p>}
  </div>;
}

function Basics({ article, change, issues, badDate }: {
  article: Article; change: (article: Article) => void; issues: Issue[];
  badDate: (field: string, value: boolean) => void;
}) {
  const error = (id: string) => issues.find((issue) => issue.field === id)?.message;
  const attrs = (id: string) => ({ id, 'aria-invalid': Boolean(error(id)),
    'aria-describedby': error(id) ? id + '-error' : undefined });
  const idHint = article.id && !idError(article.kind, article.id) ? `${articleName(article)}.md` : '';
  return <section className="panel basics" aria-labelledby="basics-title">
    <div className="panel-heading"><h2 id="basics-title">基本情報</h2></div>
    <Field id="title" label="タイトル" required error={error('title')}>
      <input {...attrs('title')} aria-required="true" placeholder={article.kind === 'works' ? '作品のタイトル' : 'お知らせのタイトル'}
        value={article.title} onChange={(event) => change({ ...article, title: event.target.value })} />
    </Field>
    <Field id="description" label="一覧に載せる説明" required error={error('description')}>
      <textarea {...attrs('description')} rows={2} aria-required="true" placeholder="記事の内容をひとことで紹介"
        value={article.description} onChange={(event) => change({ ...article, description: event.target.value })} />
    </Field>
    {article.kind === 'works' && <Field id="article-id" label="作品ID（URLに使う名前）" required error={error('article-id')}
      hint={<>作品名を英語かローマ字で（半角英数字のみ）。例：okuscroll
        {idHint && <><br />URL <code>/works/{articleName(article)}</code>　ファイル名 <code>{idHint}</code></>}</>}>
      <input {...attrs('article-id')} aria-required="true" value={article.id} readOnly={article.imported} placeholder="okuscroll"
        autoCapitalize="off" spellCheck={false} onChange={(event) => change({ ...article, id: event.target.value })} />
    </Field>}
    {article.kind === 'news' ? <div className="field-grid">
      <Field id="publishedAt" label="公開日" required error={error('publishedAt')}>
        <input {...attrs('publishedAt')} type="date" min="0001-01-01" max="9999-12-31" aria-required="true" value={article.publishedAt}
          onInput={(event) => badDate('publishedAt', event.currentTarget.validity.badInput)}
          onChange={(event) => change({ ...article, publishedAt: event.target.value })} />
      </Field>
      <Field id="updatedAt" label="更新日" error={error('updatedAt')}
        hint={validDate(article.updatedAt) && validDate(article.publishedAt) && article.updatedAt < article.publishedAt
          ? <span className="warning-text">更新日が公開日より前です。</span> : undefined}>
        <input {...attrs('updatedAt')} type="date" min="0001-01-01" max="9999-12-31" value={article.updatedAt}
          onInput={(event) => badDate('updatedAt', event.currentTarget.validity.badInput)}
          onChange={(event) => change({ ...article, updatedAt: event.target.value })} />
      </Field>
    </div> : <>
      <Field id="publishedAt" label="公開日" required error={error('publishedAt')}>
        <input {...attrs('publishedAt')} type="date" min="0001-01-01" max="9999-12-31" aria-required="true" value={article.publishedAt}
          onInput={(event) => badDate('publishedAt', event.currentTarget.validity.badInput)}
          onChange={(event) => change({ ...article, publishedAt: event.target.value })} />
      </Field>
      <ListField id="creators" label="制作者" values={article.creators} placeholder="名前" addLabel="制作者を追加"
        error={error('creators')} onChange={(creators) => change({ ...article, creators })} />
      <fieldset className="field team-field" id="team" tabIndex={-1} aria-describedby={error('team') ? 'team-error' : undefined}>
        <legend>所属班<span className="required">必須</span></legend>
        <div className="team-options">{(Object.keys(teams) as Team[]).map((team) => <label key={team} className="chip">
          <input type="checkbox" checked={article.team.includes(team)} onChange={(event) => change({ ...article,
            team: event.target.checked ? [...article.team, team] : article.team.filter((item) => item !== team),
          })} />{teams[team]}
        </label>)}</div>
        {error('team') && <p id="team-error" className="error-text">{error('team')}</p>}
      </fieldset>
      <ListField id="tags" label="タグ" values={article.tags} placeholder="例：Unity" addLabel="タグを追加"
        error={error('tags')} onChange={(tags) => change({ ...article, tags })} />
    </>}
  </section>;
}

async function sameImageContents(stored: Blob, other: Blob): Promise<boolean> {
  if (stored.size !== other.size) return false;
  const [before, after] = await Promise.all([stored.arrayBuffer(), other.arrayBuffer()]);
  const newBytes = new Uint8Array(after);
  return new Uint8Array(before).every((byte, i) => byte === newBytes[i]);
}

function App() {
  const [article, setArticle] = useState<Article | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('clean');
  const saveEvent = (event: SaveEvent) => setSaveState((state) => nextSaveState(state, event));
  const dirty = saveState === 'dirty';
  const warn = needsWarning(saveState);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [imageProblems, setImageProblems] = useState<ImageProblems>({});
  const [output, setOutput] = useState<Output | null>(null);
  const [attempted, setAttempted] = useState(false);
  // Announce the error list assertively only right after an export attempt; later edits update it politely.
  const [announce, setAnnounce] = useState(false);
  const [badDates, setBadDates] = useState<Record<string, boolean>>({});
  const [session, setSession] = useState(0);
  const zipInput = useRef<HTMLInputElement>(null);
  const issues = article ? validate(article) : [];
  if (badDates.updatedAt && !issues.some((issue) => issue.field === 'updatedAt')) {
    const before = issues.filter((issue) => ['title', 'description', 'article-id', 'publishedAt'].includes(issue.field)).length;
    issues.splice(before, 0, { field: 'updatedAt', message: '実在する更新日を入力してください。' });
  }
  function change(next: Article) {
    const uses = imageUses(next);
    const images = next.images.filter((image) => uses.has(image.name));
    releaseImages(next.images.filter((image) => !uses.has(image.name)));
    setArticle({ ...next, images });
    setAnnounce(false);
    saveEvent('edit');
  }
  useEffect(() => {
    if (!warn) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [warn]);
  function clearOutput() {
    if (output) URL.revokeObjectURL(output.url);
    setOutput(null);
  }
  function switchArticle(next: Article | null) {
    if (warn && !window.confirm(closeMessage(saveState))) {
      if (next) releaseImages(next.images);
      return;
    }
    if (article) releaseImages(article.images);
    clearOutput();
    setArticle(next);
    setMessage('');
    setImageProblems({});
    setAttempted(false);
    setBadDates({});
    saveEvent('reset');
    setSession((value) => value + 1);
    window.scrollTo(0, 0);
    if (next) requestAnimationFrame(() => document.getElementById('title')?.focus({ preventScroll: true }));
  }
  async function open(file: File) {
    if (busy) return;
    setBusy('ZIPを読み込み中…');
    setMessage('');
    try {
      switchArticle(await importArchive(file));
    } catch (error) {
      setMessage(`読み込めませんでした。${readable(error)} ${archiveHint}`);
      focusField('import-error');
    } finally {
      setBusy('');
    }
  }
  const uploadImages: ImageUpload = async (files, target, place, replace) => {
    if (!article || !files.length || busy) return;
    setBusy('画像を読み込み中…');
    const showProblems = (problems: string[]) =>
      setImageProblems((current) => ({ ...current, [target]: problems }));
    showProblems([]);
    const images = [...article.images];
    const created: Asset[] = [];
    const replaced: Asset[] = [];
    const names: string[] = [];
    const problems: string[] = [];
    try {
      for (const file of files) {
        let asset: Asset | undefined;
        try {
          asset = await loadImage(file.name, file, { convertHeic: true });
          const name = asset.name;
          const index = images.findIndex((image) => sameImageName(image.name, name));
          const existing = images[index];
          if (existing && existing.name !== name) {
            throw new Error(`「${name}」は「${existing.name}」と大文字・小文字などしか違いません。別の名前にしてください。`);
          }
          if (existing && existing.name !== replace) {
            if (!await sameImageContents(existing.blob, asset.blob)) {
              throw new Error(`「${name}」は同じ名前の別の画像が使われています。ファイル名を変えてください。`);
            }
            releaseImages([asset]);
            asset = undefined;
          } else {
            created.push(asset);
            if (existing) {
              replaced.push(existing);
              images[index] = asset;
            } else {
              images.push(asset);
            }
          }
          names.push(name);
        } catch (error) {
          if (asset && !created.includes(asset)) releaseImages([asset]);
          problems.push(readable(error));
        }
      }
      if (names.length) {
        const { value, focus } = place({ ...article, images }, names);
        change(value);
        releaseImages(replaced);
        if (focus) focusField(focus);
      }
      showProblems(problems);
    } catch (error) {
      releaseImages(created);
      showProblems([...problems, readable(error)]);
    } finally {
      setBusy('');
    }
  };
  function focusField(id: string) {
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      const field = target?.querySelector<HTMLElement>('[data-error-target]') ??
        target?.querySelector<HTMLElement>('input:not([type=hidden], [hidden]), textarea, select') ?? target;
      field?.focus();
      field?.scrollIntoView({ block: 'center' });
    });
  }
  async function download() {
    if (!article || busy) return;
    setMessage('');
    setAttempted(true);
    setAnnounce(issues.length > 0);
    if (issues.length) {
      focusField(issues[0].field);
      return;
    }
    setBusy('ZIPを作成中…');
    let next: Output | undefined;
    try {
      const file = await exportArchive(article);
      next = { name: file.name, url: URL.createObjectURL(file.blob) };
      // Keep this object URL until the next export or article switch. Safari/iPadOS
      // often ignore a programmatic download after an await, so the on-page link stays.
      clearOutput();
      setOutput(next);
      saveEvent('exported');
      const link = document.createElement('a');
      link.href = next.url;
      link.download = next.name;
      link.rel = 'noopener';
      link.target = '_blank';
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
      }
      requestAnimationFrame(() => document.getElementById('output-title')?.focus());
    } catch (error) {
      if (next) URL.revokeObjectURL(next.url);
      setMessage(`ZIPを作成できませんでした。${readable(error)}`);
      focusField('import-error');
    } finally {
      setBusy('');
    }
  }
  const shownIssues = attempted ? issues : [];
  return <>
    <header className="masthead">
      <div className="masthead-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>
          <div><span>{club}</span><strong>公式サイト 記事エディタ</strong></div>
        </div>
        {article && <nav aria-label="記事の切り替え">
          <button type="button" className="quiet" disabled={Boolean(busy)} onClick={() => switchArticle(null)}>開始画面へ</button>
          <button type="button" className="tool" disabled={Boolean(busy)} onClick={() => zipInput.current?.click()}>ZIPを開く</button>
        </nav>}
        <input ref={zipInput} type="file" accept=".zip,application/zip,application/x-zip-compressed" className="visually-hidden" aria-label="再編集用ZIP"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void open(file);
          }} />
      </div>
    </header>
    {!article ? <main className="start">
      <div className="start-title">
        <h1>公式サイトの記事をつくる</h1>
        <p>お知らせや作品紹介を編集し、提出用のZIPにまとめます。</p>
        <p className="env-note">パソコン（Windows / macOS）専用です。iPad・iPhone・Androidでは使わないでください。</p>
      </div>
      <section aria-labelledby="create-title">
        <h2 id="create-title">新規作成</h2>
        <div className="start-options">
          <button type="button" className="start-choice" disabled={Boolean(busy)} onClick={() => switchArticle(newArticle('works'))}>
            <span className="start-icon works-icon" aria-hidden="true">◇</span>
            <span><strong>作品紹介</strong><small>サークルで制作した作品の紹介</small></span>
            <span className="choice-arrow" aria-hidden="true">→</span>
          </button>
          <button type="button" className="start-choice" disabled={Boolean(busy)} onClick={() => switchArticle(newArticle('news'))}>
            <span className="start-icon news-icon" aria-hidden="true">▤</span>
            <span><strong>お知らせ</strong><small>活動のお知らせやイベント告知</small></span>
            <span className="choice-arrow" aria-hidden="true">→</span>
          </button>
        </div>
      </section>
      <section className="open-card" aria-labelledby="open-title" onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const files = event.dataTransfer.files;
          if (files.length === 1) void open(files[0]);
          else if (files.length > 1) setMessage('再編集用ZIPを1つ選んでください。');
        }}>
        <div><h2 id="open-title">再編集</h2><p>書き出したZIPを選ぶか、ここにドロップします。</p></div>
        <button type="button" className="tool" disabled={Boolean(busy)} onClick={() => zipInput.current?.click()}>再編集用ZIPを開く</button>
      </section>
      {message && <p className="notice error-notice" id="import-error" role="alert" tabIndex={-1}>{message}</p>}
      <p className="local-note">作業はこのタブ内に保持されます。閉じる前にZIPを書き出してください。</p>
    </main> : <main className="workspace">
      <div className="work-heading">
        <div>
          <p className="work-state">{article.imported ? '再編集' : '新規作成'} <span aria-hidden="true">/</span> {kindLabel[article.kind]}</p>
          <h1>{kindLabel[article.kind]}を編集</h1>
          <p className="work-note">このタブを閉じると、書き出していない変更は失われます。</p>
        </div>
        <a className="local-link jump-preview" href="#preview">プレビューへ ↓</a>
      </div>
      {message && <p className="notice error-notice" id="import-error" role="alert" tabIndex={-1}>{message}</p>}
      <div className="workspace-grid">
        <div className="editor" id="editor">
          <fieldset key={session} className="editor-fields" disabled={Boolean(busy)}>
            <Basics article={article} change={change} issues={shownIssues}
              badDate={(field, value) => setBadDates((current) => ({ ...current, [field]: value }))} />
            <BodyEditor article={article} issues={shownIssues}
              upload={uploadImages} problems={imageProblems}
              update={(section: Section, blocks: Block[]) => change({ ...article, blocks: { ...article.blocks, [section]: blocks } })} />
            {article.kind === 'works' && <section className="panel" aria-labelledby="work-url-title">
              <div className="panel-heading"><h2 id="work-url-title">作品URL</h2>
                <p>入力すると、記事の末尾に作品を開くボタンが表示されます。</p></div>
              <Field id="workUrl" label="公開先のURL" error={shownIssues.find((issue) => issue.field === 'workUrl')?.message}>
                <input id="workUrl" type="url" value={article.workUrl} placeholder="https://…"
                  aria-invalid={shownIssues.some((issue) => issue.field === 'workUrl')}
                  onChange={(event) => change({ ...article, workUrl: event.target.value })} />
              </Field>
            </section>}
          </fieldset>
          <section className="panel export-panel" aria-labelledby="export-title">
            <div className="panel-heading"><h2 id="export-title">書き出し</h2>
              <p>書き出したZIPを共有ドライブに提出してください。同じZIPから再編集できます。</p></div>
            {shownIssues.length > 0 && <div className="notice error-notice" role={announce ? 'alert' : undefined} aria-live={announce ? undefined : 'polite'}>
              <strong>修正が必要な項目</strong>
              <ul>{shownIssues.map((issue, index) => <li key={index}>
                <button type="button" className="text-button" onClick={() => focusField(issue.field)}>{issue.message}</button>
              </li>)}</ul>
            </div>}
            <button type="button" className="primary" disabled={Boolean(busy)} onClick={download}>↓ ZIPをダウンロード</button>
            {output && <div className="outputs">
              <h3 id="output-title" tabIndex={-1}>作成したZIP</h3>
              <p>{dirty ? '下のリンクは前回書き出した版です。' : '保存が始まらない場合は、下のリンクから保存できます。'}</p>
              <div className="output"><a href={output.url} download={output.name} rel="noopener" target="_blank">{output.name}</a></div>
              {saveState === 'unconfirmed' && <button type="button" className="tool" onClick={() => saveEvent('confirmed')}>ZIPを保存した</button>}
            </div>}
          </section>
        </div>
        <div className="preview-column" id="preview"><Preview key={session} article={article} /></div>
      </div>
    </main>}
    {busy && <div className="busy" role="status">{busy}</div>}
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
