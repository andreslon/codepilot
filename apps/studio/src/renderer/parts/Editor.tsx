/** File and diff tabs. */
import { useEffect, useRef, useState } from 'react';
import { Badge } from '../affect/badge';
import { useTranslation } from 'react-i18next';
import type { FileContent } from '../../shared/contract';
import { ApiError, call, useLoad } from '../api';
import { pasted } from '../../shared/paste';
import { ask, get, openFile, openTab, set, startSession, useApp, type Tab } from '../state';
import { Markdown } from './Markdown';
import { docs, editorOptions, languageOf, monaco, openDoc, refreshDoc, saveDoc, uriOf } from './monaco';
import { baseName, isIn, locate } from '../paths';
import { Button, bytes, FileIcon, Icon, Segmented, Skeleton, Empty } from './ui';

function Crumbs({ path }: { path: string }) {
  const at = locate(
    path,
    get().projects.flatMap((p) => p.folders),
  );
  const parts = at ? [baseName(at.root), ...at.rest.split('/')] : path.split(/[\\/]/);
  return (
    <div className="crumbs ell" title={path}>
      {parts.filter(Boolean).map((p, i, all) => (
        <span key={i}>
          {i > 0 && <Icon n="chevron-right" />}
          {i === all.length - 1 && <FileIcon name={p} />}
          {p}
        </span>
      ))}
    </div>
  );
}

export function FileTab({ path, focus }: { path: string; focus: boolean }) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [file, setFile] = useState<FileContent | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [preview, setPreview] = useState(false);
  const reveal = useApp((s) => s.reveal);
  const fontSize = useApp((s) => s.settings.fontSize);
  const wrap = useApp((s) => s.settings.wrap);
  const touched = useApp((s) =>
    Object.entries(s.touched).reduce((n, [root, times]) => (isIn(root, path) ? n + times : n), 0),
  );

  // A file that was missing may be back, and an image may be another one. Text has its own way to refresh.
  const again = error || (file && file.kind !== 'text') ? touched : 0;
  useEffect(() => {
    let live = true;
    const doc = docs.get(path);
    if (doc) setFile({ kind: 'text', text: '', mtime: doc.mtime, readOnly: doc.readOnly });
    else {
      call('fs.read', { path }).then(
        (f) => {
          if (!live) return;
          if (f.kind === 'text') openDoc(path, f);
          setError(null);
          setFile(f);
        },
        (e: ApiError) => live && setError(e),
      );
    }
    return () => {
      live = false;
    };
  }, [path, again]);
  const [, redraw] = useState(0);
  useEffect(() => void refreshDoc(path).then(() => redraw((n) => n + 1)), [path, touched]);

  const text = file?.kind === 'text';
  useEffect(() => {
    const doc = docs.get(path);
    if (!text || preview || !host.current || !doc) return;
    const e = monaco.editor.create(host.current, {
      ...editorOptions(),
      model: doc.model,
      readOnly: doc.readOnly,
    });
    editor.current = e;
    if (doc.view) e.restoreViewState(doc.view);
    // `addCommand` is shared by every editor on screen: it would save the file of another group.
    e.onKeyDown((k) => {
      if (!(k.ctrlKey || k.metaKey) || k.shiftKey || k.altKey || k.keyCode !== monaco.KeyCode.KeyS) return;
      k.preventDefault();
      k.stopPropagation();
      void saveDoc(path);
    });
    return () => {
      doc.view = e.saveViewState();
      e.dispose();
      editor.current = null;
    };
  }, [path, text, preview]);
  useEffect(() => {
    const e = editor.current;
    if (!focus || !e) return;
    const tell = () => {
      const at = e.getPosition();
      if (at) set({ place: { line: at.lineNumber, column: at.column, language: languageOf(path) } });
    };
    tell();
    const watch = e.onDidChangeCursorPosition(tell);
    return () => {
      watch.dispose();
      set({ place: null });
    };
  }, [focus, path, text, preview]);
  // Only the group in use takes the keyboard.
  useEffect(() => {
    if (focus) editor.current?.focus();
  }, [focus, path, text, preview]);
  useEffect(
    () => void editor.current?.updateOptions({ fontSize, wordWrap: wrap ? 'on' : 'off' }),
    [fontSize, wrap],
  );
  useEffect(() => {
    if (reveal?.path !== path) return;
    // The line is in the text, not in its preview.
    if (preview) return setPreview(false);
    if (!editor.current) return;
    editor.current.revealLineInCenter(reveal.line);
    editor.current.setPosition({ lineNumber: reveal.line, column: 1 });
    set({ reveal: null });
  }, [reveal, path, text, file, preview]);

  return (
    <>
      <div className="bar">
        <Crumbs path={path} />
        <span className="sp" />
        {file?.kind === 'text' && file.readOnly && (
          <Badge tone="warning" title={t('editor.encodingHint')}>
            {t('editor.encoding')}
          </Badge>
        )}
        {text && /\.(md|markdown)$/i.test(path) && (
          <Segmented
            label={t('editor.preview')}
            value={preview ? 1 : 0}
            onChange={(v) => setPreview(v === 1)}
            options={[
              [0, t('editor.edit'), 'edit'],
              [1, t('editor.preview'), 'open-preview'],
            ]}
          />
        )}
      </div>
      {error && <Empty icon="file" title={t('editor.gone')} />}
      {!file && !error && <Skeleton shape="lines" n={6} />}
      {file?.kind === 'image' && (
        <div className="image">
          <img src={file.url} alt={baseName(path)} />
        </div>
      )}
      {file?.kind === 'binary' && (
        <Empty icon="file" title={t('editor.binary', { size: bytes(file.size) })} />
      )}
      {file?.kind === 'large' && <Empty icon="file" title={t('editor.large', { size: bytes(file.size) })} />}
      {text && preview && (
        <div className="scr page prose">
          <Markdown
            text={(docs.get(path)?.model.getValue() ?? '').replace(/^---\r?\n[\s\S]*?\r?\n---/, '')}
          />
        </div>
      )}
      {text && !preview && <div className="editor" ref={host} />}
    </>
  );
}

let sideBySide = localStorage.getItem('studio.split') === '1';

/** What the person says about lines of a change, for the AI that works in that repository. */
function reviewPrompt(file: string, lines: [number, number] | null, code: string, comment: string): string {
  let where = 'the changes';
  if (lines) where = lines[0] === lines[1] ? `line ${lines[0]}` : `lines ${lines[0]}-${lines[1]}`;
  return [`About ${where} of ${file}:`, code && `\`\`\`\n${code}\n\`\`\``, comment]
    .filter(Boolean)
    .join('\n');
}
/** Sends it to the AI open in the repository, or starts one with it. */
async function tellAi(repo: string, text: string): Promise<void> {
  const open = get()
    .terms.filter((x) => x.ai && x.alive && isIn(repo, x.cwd))
    .sort((a, b) => b.startedAt - a.startedAt)[0];
  if (!open) {
    await startSession({ folder: repo, prompt: text });
    return;
  }
  await call('term.write', { id: open.id, data: pasted(text) });
  // The AI takes the paste first; Enter after it sends it.
  setTimeout(() => void call('term.write', { id: open.id, data: '\r' }), 300);
  if (open.sessionId) openTab({ kind: 'session', id: open.sessionId });
}
export function DiffTab({ tab }: { tab: Extract<Tab, { kind: 'diff' }> }) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneDiffEditor | null>(null);
  const [split, setSplit] = useState(sideBySide);
  const touched = useApp((s) => (tab.sha ? 0 : s.touched[tab.repo]));
  const { data, error } = useLoad(
    () => call('git.diff', { path: tab.repo, file: tab.file, staged: tab.staged, sha: tab.sha }),
    [tab.repo, tab.file, tab.staged, tab.sha, touched],
  );
  useEffect(() => {
    if (!host.current || !data || data.binary) return;
    const e = monaco.editor.createDiffEditor(host.current, {
      ...editorOptions(),
      readOnly: true,
      renderSideBySide: split,
      useInlineViewWhenSpaceIsLimited: false,
      hideUnchangedRegions: { enabled: true },
      renderOverviewRuler: false,
    });
    const language = languageOf(tab.file);
    const model = {
      original: monaco.editor.createModel(data.before, language, uriOf(tab.file)),
      modified: monaco.editor.createModel(data.after, language, uriOf(tab.file)),
    };
    e.setModel(model);
    editor.current = e;
    return () => {
      editor.current = null;
      e.dispose();
      model.original.dispose();
      model.modified.dispose();
    };
    // Same text must not redraw the view while someone reads it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.before, data?.after, data?.binary, split, tab.file]);
  /** The selected lines of the new text, or the whole change when none is selected. */
  const askAi = async () => {
    const side = editor.current?.getModifiedEditor();
    const sel = side?.getSelection();
    const picked = sel && !sel.isEmpty() ? sel : null;
    const lines: [number, number] | null = picked ? [picked.startLineNumber, picked.endLineNumber] : null;
    const code = picked && side ? (side.getModel()?.getValueInRange(picked) ?? '') : '';
    const comment = await ask({
      title: t('review.title', { file: baseName(tab.file) }),
      text: lines ? t('review.lines', { from: lines[0], to: lines[1] }) : t('review.whole'),
      yes: t('review.send'),
      value: '',
      label: t('review.comment'),
    });
    if (!comment?.trim()) return;
    await tellAi(tab.repo, reviewPrompt(tab.file, lines, code.slice(0, 4000), comment.trim()));
  };
  return (
    <>
      <div className="bar">
        <FileIcon name={baseName(tab.file)} />
        <span className="mono ell">{tab.file}</span>
        <span className="sp" />
        <Segmented
          label={t('git.changes')}
          value={split ? 1 : 0}
          onChange={(v) => {
            sideBySide = v === 1;
            localStorage.setItem('studio.split', String(v));
            setSplit(sideBySide);
          }}
          options={[
            [0, t('editor.inline'), 'diff-single'],
            [1, t('editor.split'), 'split-horizontal'],
          ]}
        />
        <Button icon="comment-discussion" disabled={!data || data.binary} onClick={() => askAi()}>
          {t('review.ask')}
        </Button>
        <Button icon="go-to-file" onClick={() => data && openFile(data.path)}>
          {t('editor.openFile')}
        </Button>
      </div>
      {error && <Empty icon="file" title={error.message} />}
      {!data && !error && <Skeleton shape="lines" n={6} />}
      {data?.binary && <Empty icon="file" title={t('git.binary')} />}
      {data && !data.binary && <div className="editor" ref={host} />}
    </>
  );
}
