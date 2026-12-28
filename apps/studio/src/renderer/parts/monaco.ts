/** Monaco set up once: workers, the theme and the open files. */
import * as monaco from 'monaco-editor';
import { StandaloneServices } from 'monaco-editor/editor/standalone/browser/standaloneServices';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import CssWorker from 'monaco-editor/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker';
import type { FileContent } from '../../shared/contract';
import { ApiError, call } from '../api';
import { ask, attempt, closed, get, notify, set } from '../state';
import { mix } from '../colors';
import i18n from '../i18n';
import { onTheme } from '../look';

interface Asked {
  message: string;
  detail?: string | { value: string };
  primaryButton?: string;
  buttons?: { label: string; run: (o: object) => unknown }[];
  cancelButton?: { run?: (o: object) => unknown } | string | boolean;
}
const askFor = async (q: Asked, yes?: string) => {
  const text = typeof q.detail === 'object' ? q.detail.value : q.detail;
  const answer = await ask({
    title: q.message,
    ...(text ? { text } : {}),
    // Its labels mark a letter for the keyboard.
    yes: (yes ?? i18n.t('form.yes')).replace(/&&/g, ''),
  });
  return answer !== null;
};
/** Monaco asks with the dialogs of the browser. It takes other services only before it uses them. */
StandaloneServices.initialize({
  dialogService: {
    confirm: async (q: Asked) => ({ confirmed: await askFor(q, q.primaryButton) }),
    prompt: async (q: Asked) => {
      const [first] = q.buttons ?? [];
      const no = typeof q.cancelButton === 'object' ? q.cancelButton : undefined;
      const run = (await askFor(q, first?.label)) ? first?.run : no?.run;
      return { result: await run?.({ checkboxChecked: false }) };
    },
    error: (message: string, detail?: string) => {
      notify([message, detail].filter(Boolean).join(' '), true);
      return Promise.resolve();
    },
  },
});

/** The languages without a worker of their own use the one of plain text. */
function createWorker(label: string): Worker {
  if (label === 'json') return new JsonWorker();
  if (/css|less/.test(label)) return new CssWorker();
  if (/html|razor|handlebars/.test(label)) return new HtmlWorker();
  if (/script/.test(label)) return new TsWorker();
  return new EditorWorker();
}
self.MonacoEnvironment = { getWorker: (_, label) => createWorker(label) };
// Files open one by one, without the packages around them: type errors would be false.
for (const d of [monaco.typescript.typescriptDefaults, monaco.typescript.javascriptDefaults]) {
  d.setDiagnosticsOptions({ noSemanticValidation: true, noSuggestionDiagnostics: true });
  d.setCompilerOptions({
    jsx: monaco.typescript.JsxEmit.Preserve,
    target: monaco.typescript.ScriptTarget.ESNext,
    allowNonTsExtensions: true,
    allowJs: true,
  });
}
monaco.json.jsonDefaults.setDiagnosticsOptions({
  validate: true,
  allowComments: true,
  trailingCommas: 'ignore',
});
onTheme(({ dark, css, code }) => {
  const c = (name: string) => css[name] ?? '#000000';
  const rule = (token: string, color: string) => ({ token, foreground: color.slice(1) });
  monaco.editor.defineTheme('studio', {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      rule('', c('ink')),
      rule('comment', code.comment),
      rule('keyword', code.keyword),
      rule('string', code.string),
      rule('number', code.number),
      rule('type', code.type),
      rule('tag', code.tag),
      rule('attribute.name', code.attribute),
      rule('attribute.value', code.string),
      rule('string.key.json', code.attribute),
      rule('string.value.json', code.string),
      rule('delimiter', c('mut')),
    ],
    colors: {
      'editor.background': c('sf'),
      'editor.foreground': c('ink'),
      'editorGutter.background': c('sf'),
      'editorLineNumber.foreground': mix(c('sf'), c('mut'), 0.55),
      'editorLineNumber.activeForeground': c('ink'),
      'editor.lineHighlightBackground': c('sf2'),
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': `${c('brand')}44`,
      'editor.inactiveSelectionBackground': `${c('brand')}22`,
      'editorCursor.foreground': c('accent'),
      'editorIndentGuide.background1': c('ln'),
      'editorWidget.background': c('sf2'),
      'editorWidget.border': c('ln2'),
      'editorSuggestWidget.selectedBackground': mix(c('sf'), c('brand'), 0.25),
      'input.background': c('side'),
      focusBorder: c('brand'),
      'diffEditor.insertedTextBackground': `${c('ok')}26`,
      'diffEditor.removedTextBackground': `${c('bad')}26`,
      'diffEditor.insertedLineBackground': `${c('ok')}18`,
      'diffEditor.removedLineBackground': `${c('bad')}18`,
      'diffEditor.diagonalFill': c('ln'),
      'scrollbarSlider.background': `${c('ink')}14`,
      'scrollbarSlider.hoverBackground': `${c('ink')}26`,
      'minimap.background': c('sf'),
    },
  });
  monaco.editor.setTheme('studio');
});

export const editorOptions = (): monaco.editor.IEditorOptions & monaco.editor.IGlobalEditorOptions => ({
  fontFamily: '"Geist Mono", Consolas, Menlo, monospace',
  fontSize: get().settings.fontSize,
  lineHeight: 1.6,
  wordWrap: get().settings.wrap ? 'on' : 'off',
  minimap: { enabled: false },
  smoothScrolling: true,
  scrollBeyondLastLine: false,
  padding: { top: 10, bottom: 40 },
  automaticLayout: true,
  fixedOverflowWidgets: true,
  renderLineHighlight: 'line',
  stickyScroll: { enabled: false },
  unicodeHighlight: { ambiguousCharacters: false },
});

/* ---------- open files ---------- */
interface Doc {
  model: monaco.editor.ITextModel;
  mtime: number;
  saved: number;
  view: monaco.editor.ICodeEditorViewState | null;
  readOnly: boolean;
  /** The save in progress, and the only one that waits for it. */
  saving: Promise<boolean>;
  next: Promise<boolean> | null;
}
export const docs = new Map<string, Doc>();
const key = (path: string) => `file:${path}`;
export function languageOf(path: string): string {
  const name = path.split(/[\\/]/).pop()?.toLowerCase() ?? '';
  const l = monaco.languages
    .getLanguages()
    .find(
      (x) =>
        x.filenames?.some((f) => f.toLowerCase() === name) || x.extensions?.some((e) => name.endsWith(e)),
    );
  return l?.id ?? 'plaintext';
}
let made = 0;
/** The editor reads the kind of a file from its address: without one, TypeScript was checked as JavaScript. */
export const uriOf = (path: string): monaco.Uri =>
  monaco.Uri.from({
    scheme: 'studio',
    authority: String(++made),
    path: `/${path.replace(/\\/g, '/').replace(/^\/+/, '')}`,
  });
function markDirty(path: string, dirty: boolean): void {
  if (Boolean(get().dirty[key(path)]) === dirty) return;
  const { [key(path)]: _, ...rest } = get().dirty;
  set({ dirty: dirty ? { ...rest, [key(path)]: true } : rest });
}
export function openDoc(path: string, file: Extract<FileContent, { kind: 'text' }>): Doc {
  const had = docs.get(path);
  if (had) return had;
  const model = monaco.editor.createModel(file.text, languageOf(path), uriOf(path));
  const doc: Doc = {
    model,
    mtime: file.mtime,
    saved: model.getAlternativeVersionId(),
    view: null,
    readOnly: file.readOnly,
    saving: Promise.resolve(true),
    next: null,
  };
  model.onDidChangeContent(() => markDirty(path, model.getAlternativeVersionId() !== doc.saved));
  docs.set(path, doc);
  return doc;
}
/** With the mark some editors put at the start of the file, so a save keeps it. */
const textOf = (doc: Doc): string => doc.model.getValue(undefined, true);
const isDirty = (path: string): boolean => Boolean(get().dirty[key(path)]);
/** Brings changes made outside, unless the person has unsaved text. */
export async function refreshDoc(path: string): Promise<void> {
  const doc = docs.get(path);
  if (!doc || isDirty(path)) return;
  const f = await call('fs.read', { path }).catch(() => null);
  if (f?.kind !== 'text' || f.mtime === doc.mtime || isDirty(path)) return;
  doc.mtime = f.mtime;
  doc.readOnly = f.readOnly;
  if (textOf(doc) !== f.text)
    doc.model.pushEditOperations([], [{ range: doc.model.getFullModelRange(), text: f.text }], () => null);
  doc.saved = doc.model.getAlternativeVersionId();
  markDirty(path, false);
}
/** Saves one at a time: a second save that starts early would see the first one as a change from outside. */
export function saveDoc(path: string): Promise<boolean> {
  const doc = docs.get(path);
  if (!doc || doc.readOnly) return Promise.resolve(false);
  doc.next ??= doc.saving.then(() => {
    doc.next = null;
    return (doc.saving = store(path, doc));
  });
  return doc.next;
}
function store(path: string, doc: Doc): Promise<boolean> {
  const version = doc.model.getAlternativeVersionId();
  const text = textOf(doc);
  const write = async (mtime: number | null) => {
    const r = await call('fs.write', { path, text, mtime });
    doc.mtime = r.mtime;
    doc.saved = version;
    markDirty(path, doc.model.getAlternativeVersionId() !== version);
  };
  return attempt(async () => {
    try {
      await write(doc.mtime);
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'changedOnDisk') throw e;
      const yes = await ask({
        title: i18n.t('editor.conflict'),
        text: i18n.t('editor.conflictText'),
        yes: i18n.t('editor.overwrite'),
        danger: true,
      });
      if (yes !== null) await write(null);
    }
  });
}
closed.add((path) => {
  docs.get(path)?.model.dispose();
  docs.delete(path);
});
export { monaco };
