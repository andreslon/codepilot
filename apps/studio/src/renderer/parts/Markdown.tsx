/** Small safe Markdown: builds React elements, never HTML strings. */
import { Fragment, memo, type ReactNode } from 'react';
import { call } from '../api';
import i18n from '../i18n';
import { ask, attempt } from '../state';

/** Finding links takes time that grows with the square of the line: nobody writes lines this long. */
const MAX_LINE = 5000;
/** A text over a link can name another address, so the person sees the real one first. */
async function open(url: string, text?: string): Promise<void> {
  if (text !== undefined && text !== url) {
    const yes = await ask({ title: i18n.t('term.link'), text: url, yes: i18n.t('common.open') });
    if (yes === null) return;
  }
  await attempt(() => call('app.openExternal', { url }));
}
function inline(text: string): ReactNode[] {
  if (text.length > MAX_LINE) return [text];
  const out: ReactNode[] = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>)\]]+)/g;
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const url = m[4] ?? m[5];
    if (m[1]) out.push(<code key={m.index}>{m[1]}</code>);
    else if (m[2]) out.push(<strong key={m.index}>{m[2]}</strong>);
    else if (url)
      out.push(
        <a
          key={m.index}
          href={url}
          title={url}
          onClick={(e) => {
            e.preventDefault();
            void open(url, m[3]);
          }}
        >
          {m[3] ?? url}
        </a>,
      );
    at = m.index + m[0].length;
  }
  out.push(text.slice(at));
  return out;
}
const cells = (l: string) =>
  l
    .replace(/^\s*\||\|\s*$/g, '')
    .split('|')
    .map((c) => c.trim());

/** Not an expression: with many comments that never close, it takes seconds. */
export function withoutComments(text: string): string {
  let out = '';
  for (let at = 0; ;) {
    const from = text.indexOf('<!--', at);
    const to = from < 0 ? -1 : text.indexOf('-->', from + 4);
    if (to < 0) return out + text.slice(at);
    out += text.slice(at, from);
    at = to + 3;
  }
}
export function MarkdownText({ text }: { text: string }) {
  const lines = withoutComments(text).split(/\r?\n/);
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length;) {
    const l = lines[i] as string;
    const key = i;
    if (/^\s*```/.test(l)) {
      const code: string[] = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i] as string); i++) code.push(lines[i] as string);
      i++;
      out.push(<pre key={key}>{code.join('\n')}</pre>);
    } else if (/^#{1,6}\s/.test(l)) {
      out.push(
        <p
          key={key}
          className={cx1(l)}
          role="heading"
          aria-level={Math.min(6, 2 + (/^#+/.exec(l)?.[0].length ?? 1))}
        >
          {inline(l.replace(/^#+\s*/, ''))}
        </p>,
      );
      i++;
    } else if (/^\s*\|.*\|/.test(l) && /^[\s:|-]+$/.test(lines[i + 1]?.trim() ?? '')) {
      const rows: string[] = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i] as string); i++) rows.push(lines[i] as string);
      out.push(
        <div key={key} className="tablewrap">
          <table className="tb">
            <thead>
              <tr>
                {cells(l).map((c, n) => (
                  <th key={n}>{inline(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={n}>
                  {cells(r).map((c, k) => (
                    <td key={k}>{inline(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (/^\s*([-*+]|\d+[.)])\s/.test(l)) {
      const items: { text: string; deep: number; n: string }[] = [];
      for (; i < lines.length; i++) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i] as string);
        if (m)
          items.push({
            deep: Math.min(4, Math.floor((m[1] ?? '').length / 2)),
            n: /\d/.test(m[2] ?? '') ? (m[2] ?? '') : '',
            text: m[3] ?? '',
          });
        else if (/^\s+\S/.test(lines[i] as string) && items.length)
          (items.at(-1) as { text: string }).text += ` ${(lines[i] as string).trim()}`;
        else break;
      }
      out.push(
        <ul key={key}>
          {items.map((x, n) => (
            <li key={n} style={{ marginLeft: x.deep * 16 }}>
              <span className="mut">{x.n || '–'}</span>
              <span>{inline(x.text.replace(/^\[[ x]\]\s*/i, ''))}</span>
            </li>
          ))}
        </ul>,
      );
    } else if (!l.trim()) i++;
    else {
      const para: string[] = [];
      for (
        ;
        i < lines.length &&
        (lines[i] as string).trim() &&
        !/^\s*(```|#{1,6}\s|[-*+]\s|\d+[.)]\s|\|)/.test(lines[i] as string);
        i++
      )
        para.push((lines[i] as string).replace(/^>\s?/, ''));
      if (!para.length) para.push(lines[i++] as string);
      out.push(
        <p key={key}>
          {para.map((x, n) => (
            <Fragment key={n}>
              {n > 0 && <br />}
              {inline(x)}
            </Fragment>
          ))}
        </p>,
      );
    }
  }
  return <div className="md">{out}</div>;
}
/** Reading long conversations again with each letter that someone types would be slow. */
export const Markdown = memo(MarkdownText);
const cx1 = (l: string) => (l.startsWith('# ') ? 'h h1' : 'h');
