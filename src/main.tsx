import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { exportArchives, importArchive } from './archive';
import {
  articleName, club, idError, imageFolder, imageUses, kindLabel, loadImage, newArticle, nextKey,
  releaseImages, sameImageName, teams, validate, validDate,
  type Article, type Asset, type Block, type Issue, type Kind, type Section, type Team, type Work,
} from './article';
import { BodyEditor } from './body-editor';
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

function Basics({ article, change, issues, badDate }: {
  article: Article; change: (article: Article) => void; issues: Issue[];
  badDate: (field: string, value: boolean) => void;
}) {
  const error = (id: string) => issues.find((issue) => issue.field === id)?.message;
  const attrs = (id: string) => ({ id, 'aria-invalid': Boolean(error(id)),
    'aria-describedby': error(id) ? id + '-error' : undefined });
  const [tag, setTag] = useState('');
  const tagInput = useRef<HTMLInputElement>(null);
  function addTag(work: Work) {
    if (!tag.trim()) return;
    change({ ...work, tags: [...work.tags, tag.trim()] });
    setTag('');
    tagInput.current?.focus();
  }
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
    {article.kind === 'works' && <Field id="article-id" label="作品ID" required error={error('article-id')}
      hint={idHint ? <>ファイル名 <code>{idHint}</code></> : '半角英数字で入力してください。ファイル名は小文字になります。'}>
      <input {...attrs('article-id')} aria-required="true" value={article.id} readOnly={article.imported} placeholder="Sky2026"
        autoCapitalize="off" spellCheck={false} onChange={(event) => change({ ...article, id: event.target.value })} />
    </Field>}
    <div className="field-grid">
      <Field id="publishedAt" label="公開日" required error={error('publishedAt')}>
        <input {...attrs('publishedAt')} type="date" min="0001-01-01" max="9999-12-31" aria-required="true" value={article.publishedAt}
          onInput={(event) => badDate('publishedAt', event.currentTarget.validity.badInput)}
          onChange={(event) => change({ ...article, publishedAt: event.target.value })} />
      </Field>
      {article.kind === 'news' ? <Field id="updatedAt" label="更新日" error={error('updatedAt')}
        hint={validDate(article.updatedAt) && validDate(article.publishedAt) && article.updatedAt < article.publishedAt
          ? <span className="warning-text">更新日が公開日より前です。</span> : undefined}>
        <input {...attrs('updatedAt')} type="date" min="0001-01-01" max="9999-12-31" value={article.updatedAt}
          onInput={(event) => badDate('updatedAt', event.currentTarget.validity.badInput)}
          onChange={(event) => change({ ...article, updatedAt: event.target.value })} />
      </Field> : <Field id="creator" label="制作者">
        <input id="creator" value={article.creator} placeholder={club} onChange={(event) => change({ ...article, creator: event.target.value })} />
      </Field>}
    </div>
    <Field id="visibility" label="公開状態">
      <select id="visibility" value={article.draft ? 'draft' : 'public'}
        onChange={(event) => change({ ...article, draft: event.target.value === 'draft' })}>
        <option value="draft">下書き（サイトに表示されません）</option>
        <option value="public">公開用</option>
      </select>
    </Field>
    {article.kind === 'works' && <>
      <fieldset className="field team-field" id="team" tabIndex={-1} aria-describedby={error('team') ? 'team-error' : undefined}>
        <legend>所属班<span className="required">必須</span></legend>
        <div className="team-options">{(Object.keys(teams) as Team[]).map((team) => <label key={team} className="chip">
          <input type="checkbox" checked={article.team.includes(team)} onChange={(event) => change({ ...article,
            team: event.target.checked ? [...article.team, team] : article.team.filter((item) => item !== team),
          })} />{teams[team]}
        </label>)}</div>
        {error('team') && <p id="team-error" className="error-text">{error('team')}</p>}
      </fieldset>
      <div className="field">
        <label className="check" htmlFor="featured">
          <input id="featured" type="checkbox" checked={article.featured}
            onChange={(event) => change({ ...article, featured: event.target.checked })} />注目作品に指定する
        </label>
      </div>
      <Field id="tag" label="タグ">
        <div className="tag-input">
          <input ref={tagInput} id="tag" placeholder="例　ゲーム制作" value={tag}
            onChange={(event) => setTag(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                addTag(article);
              }
            }} />
          <button type="button" className="tool" disabled={!tag.trim()} onClick={() => addTag(article)}>追加</button>
        </div>
        {article.tags.length > 0 && <ul className="tags">{article.tags.map((name, index) =>
          <li key={index}>{name}<button className="icon-button subtle" type="button" aria-label={`タグ ${name} を削除`}
            onClick={() => change({ ...article, tags: article.tags.filter((_, i) => i !== index) })}>×</button></li>)}</ul>}
      </Field>
    </>}
  </section>;
}

function ImageShelf({ article, change, add, remove, replace, problems, issues }: {
  article: Article; change: (article: Article) => void;
  add: (files: File[]) => void; remove: (asset: Asset) => void;
  replace: (asset: Asset, file: File) => void; problems: string[]; issues: Issue[];
}) {
  const [drag, setDrag] = useState(false);
  const selectFiles = useRef<HTMLInputElement>(null);
  const replaceFile = useRef<HTMLInputElement>(null);
  const replacement = useRef<Asset>(null);
  const uses = imageUses(article);
  const coverError = issues.find((issue) => issue.field === 'cover')?.message;
  const nameIssues = issues.filter((issue) => issue.field === 'images');
  return <section className="panel shelf" id="images" aria-labelledby="images-title">
    <div className="panel-heading">
      <h2 id="images-title">画像棚 <span className="counter">{article.images.length}枚</span></h2>
      <p>JPEG・PNG・WebP。{article.kind === 'works' ? '冒頭とカバー' : '冒頭'}で使う画像を登録します。</p>
    </div>
    <div className={'dropzone' + (drag ? ' dragging' : '')} onDragOver={(event) => {
      event.preventDefault();
      if (!event.currentTarget.closest('fieldset:disabled')) setDrag(true);
    }} onDragLeave={() => setDrag(false)} onDrop={(event) => {
      event.preventDefault();
      setDrag(false);
      if (!event.currentTarget.closest('fieldset:disabled')) add([...event.dataTransfer.files]);
    }}>
      <span className="upload-icon" aria-hidden="true">↑</span>
      <button type="button" className="tool" data-error-target onClick={() => selectFiles.current?.click()}>画像ファイルを選ぶ</button>
      <span>またはここにドロップ</span>
      <input ref={selectFiles} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple hidden
        aria-label="画像ファイル" onChange={(event) => {
          add([...event.currentTarget.files ?? []]);
          event.currentTarget.value = '';
        }} />
      <input ref={replaceFile} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden
        aria-label="差し替え画像ファイル" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file && replacement.current) replace(replacement.current, file);
          event.currentTarget.value = '';
          replacement.current = null;
        }} />
    </div>
    {nameIssues.map((issue, index) => <p className="error-text" key={index}>{issue.message}</p>)}
    {problems.length > 0 && <ul className="error-text error-list" role="alert">{problems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>}
    {article.images.length > 0 && <ul className="asset-list">{article.images.map((asset) => {
      const locations = uses.get(asset.name);
      return <li key={asset.name}>
        <img src={asset.url} alt="" />
        <div className="asset-info">
          <div className="filename">{asset.name}</div>
          <span>{locations?.join('、') ?? '未使用・出力対象外'}</span>
          <div className="tools">
            <button type="button" className="tool" aria-label={`${asset.name} を差し替え`} onClick={() => {
              replacement.current = asset;
              replaceFile.current?.click();
            }}>差し替え</button>
            <button type="button" className="tool" aria-label={`${asset.name} を削除`} disabled={Boolean(locations)}
              title={locations ? '使用箇所から外すと削除できます' : '画像棚から削除'} onClick={() => remove(asset)}>削除</button>
          </div>
        </div>
      </li>;
    })}</ul>}
    {article.kind === 'works' && <div className="cover-fields">
      <Field id="cover" label="カバー画像" error={coverError}>
        <select id="cover" value={article.cover} aria-invalid={Boolean(coverError)}
          onChange={(event) => change({ ...article, cover: event.target.value })}>
          <option value="">指定しない</option>
          {article.images.map((asset) => <option key={asset.name}>{asset.name}</option>)}
        </select>
      </Field>
      {article.cover && <Field id="image-alt" label="カバー画像の説明">
        <input id="image-alt" value={article.imageAlt} placeholder="画像に写っている内容"
          onChange={(event) => change({ ...article, imageAlt: event.target.value })} />
      </Field>}
    </div>}
    {article.images.length > 0 && article.id && !idError(article.kind, article.id) &&
      <p className="field-hint">格納先 <code>public{imageFolder(article)}/</code></p>}
  </section>;
}

function App() {
  const [article, setArticle] = useState<Article | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('clean');
  const saveEvent = (event: SaveEvent) => setSaveState((state) => nextSaveState(state, event));
  const dirty = saveState === 'dirty';
  const warn = needsWarning(saveState);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [imageProblems, setImageProblems] = useState<string[]>([]);
  const [introProblems, setIntroProblems] = useState<string[]>([]);
  const [outputs, setOutputs] = useState<Output[]>([]);
  const [attempted, setAttempted] = useState(false);
  const [badDates, setBadDates] = useState<Record<string, boolean>>({});
  const [session, setSession] = useState(0);
  const zipInput = useRef<HTMLInputElement>(null);
  const issues = article ? validate(article) : [];
  if (badDates.updatedAt && !issues.some((issue) => issue.field === 'updatedAt')) {
    issues.push({ field: 'updatedAt', message: '実在する更新日を入力してください。' });
  }
  function change(next: Article) {
    setArticle(next);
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
  function clearOutputs() {
    outputs.forEach((output) => URL.revokeObjectURL(output.url));
    setOutputs([]);
  }
  function switchArticle(next: Article | null) {
    if (warn && !window.confirm(closeMessage(saveState))) {
      if (next) releaseImages(next.images);
      return;
    }
    if (article) releaseImages(article.images);
    clearOutputs();
    setArticle(next);
    setMessage('');
    setImageProblems([]);
    setIntroProblems([]);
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
  async function addImages(files: File[], attachToIntro = false) {
    if (!article || !files.length || busy) return;
    setBusy('画像を読み込み中…');
    const showProblems = attachToIntro ? setIntroProblems : setImageProblems;
    showProblems([]);
    const images = [...article.images];
    const problems = [];
    try {
      for (const file of files) {
        try {
          const name = file.name.normalize('NFC');
          const existing = images.find((asset) => sameImageName(asset.name, name));
          if (existing?.name === name) {
            throw new Error(`「${name}」は画像棚にあります。既存の画像を使うか、「差し替え」を選んでください。`);
          }
          if (existing) {
            throw new Error(`「${name}」は画像棚の「${existing.name}」と大文字・小文字などしか違わないため、WindowsやMacで上書きされます。改名してから選んでください。`);
          }
          images.push(await loadImage(name, file));
        } catch (error) {
          problems.push(readable(error));
        }
      }
      if (images.length > article.images.length) {
        if (attachToIntro) {
          const added: Block[] = images.slice(article.images.length).map((image) => ({
            key: nextKey(), type: 'image', name: image.name, alt: '',
          }));
          change({ ...article, images, blocks: { ...article.blocks, intro: [...article.blocks.intro, ...added] } });
          focusField('block-' + added[0].key);
        } else {
          change({ ...article, images });
        }
      }
      showProblems(problems);
    } finally {
      setBusy('');
    }
  }
  async function replaceImage(asset: Asset, file: File) {
    if (!article || busy) return;
    setBusy('画像を読み込み中…');
    setImageProblems([]);
    try {
      const replacement = await loadImage(asset.name, file, file.name);
      releaseImages([asset]);
      change({ ...article, images: article.images.map((image) => image === asset ? replacement : image) });
    } catch (error) {
      setImageProblems([`「${file.name}」を差し替えに使えません。${readable(error)} 同じ形式の画像を選んでください。`]);
    } finally {
      setBusy('');
    }
  }
  function removeImage(asset: Asset) {
    if (!article || imageUses(article).has(asset.name)) return;
    releaseImages([asset]);
    change({ ...article, images: article.images.filter((image) => image !== asset) });
  }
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
    if (issues.length) {
      focusField(issues[0].field);
      return;
    }
    setBusy('2つのZIPを作成中…');
    let next: Output[] = [];
    try {
      const downloads = await exportArchives(article);
      for (const download of downloads) next.push({ name: download.name, url: URL.createObjectURL(download.blob) });
      clearOutputs();
      setOutputs(next);
      saveEvent('exported');
      for (const output of next) {
        const link = document.createElement('a');
        link.href = output.url;
        link.download = output.name;
        document.body.append(link);
        link.click();
        link.remove();
      }
      requestAnimationFrame(() => document.getElementById('outputs-title')?.focus());
    } catch (error) {
      next.forEach((output) => URL.revokeObjectURL(output.url));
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
        <input ref={zipInput} type="file" accept=".zip,application/zip" hidden aria-label="再編集用ZIP"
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
      </div>
      <section aria-labelledby="create-title">
        <h2 id="create-title">新規作成</h2>
        <div className="start-options">
          <button type="button" className="start-choice" disabled={Boolean(busy)} onClick={() => switchArticle(newArticle('news'))}>
            <span className="start-icon news-icon" aria-hidden="true">▤</span>
            <span><strong>お知らせ</strong><small>活動のお知らせやイベント告知</small></span>
            <span className="choice-arrow" aria-hidden="true">→</span>
          </button>
          <button type="button" className="start-choice" disabled={Boolean(busy)} onClick={() => switchArticle(newArticle('works'))}>
            <span className="start-icon works-icon" aria-hidden="true">◇</span>
            <span><strong>作品紹介</strong><small>サークルで制作した作品の紹介</small></span>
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
        <div><h2 id="open-title">再編集</h2><p>「解凍厳禁_…zip」を選ぶか、ここにドロップします。</p></div>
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
              uploadIntro={(files) => addImages(files, true)} introProblems={introProblems}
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
            <ImageShelf article={article} change={change} add={addImages} remove={removeImage} replace={replaceImage}
              problems={imageProblems} issues={shownIssues} />
          </fieldset>
          <section className="panel export-panel" aria-labelledby="export-title">
            <div className="panel-heading"><h2 id="export-title">書き出し</h2>
              <p>確認用と再編集用を、同じ版の組で共有ドライブに提出してください。</p></div>
            {shownIssues.length > 0 && <div className="notice error-notice" role="alert">
              <strong>修正が必要な項目</strong>
              <ul>{shownIssues.map((issue, index) => <li key={index}>
                <button type="button" className="text-button" onClick={() => focusField(issue.field)}>{issue.message}</button>
              </li>)}</ul>
            </div>}
            <button type="button" className="primary" disabled={Boolean(busy)} onClick={download}>↓ 2つのZIPをダウンロード</button>
            {outputs.length > 0 && <div className="outputs">
              <h3 id="outputs-title" tabIndex={-1}>作成したZIP</h3>
              <p>{dirty ? '下のリンクは前回書き出した版です。' : '保存が始まらない場合は、下のリンクから個別に保存できます。'}</p>
              {saveState === 'unconfirmed' && <p className="field-hint">2つとも保存できたら「2つのZIPを保存した」を押してください。押すまでは、閉じるときに確認が出ます。</p>}
              {outputs.map((output, index) => <div className="output" key={output.url}>
                <a href={output.url} download={output.name}>{output.name}</a>
                <span>{index === 0 ? '幹事が展開して内容を確認' : '再編集・サイト反映用。共有ドライブに原本を保管'}</span>
              </div>)}
              {saveState === 'unconfirmed' && <button type="button" className="tool" onClick={() => saveEvent('confirmed')}>2つのZIPを保存した</button>}
              {saveState === 'clean' && <p role="status">保存したことを確認しました。</p>}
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
