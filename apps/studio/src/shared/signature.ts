/** The lines that AI tools add about themselves to commits, pull requests and comments. */
const WHO = '(?:claude|anthropic|codex|openai|chatgpt|copilot|gemini|opencode)';
const LINES = [
  new RegExp(
    `^[^\\p{L}]*(?:generated|created|written|reviewed|made|generado|creado|escrito|revisado|hecho) (?:with|by|using|con|por)\\b[^\\p{L}]*(?:the |el |la )?${WHO}(?![\\p{L}\\p{N}]).{0,120}$`,
    'iu',
  ),
  new RegExp(`^[\\s*_>-]*co-authored-by:.*\\b${WHO}\\b.*$`, 'iu'),
  /^[\s*_>-]*claude-session:.*$/iu,
];
export function unsigned(text: string): string {
  const all = text.split(/\r?\n/);
  const lines = all.filter((l) => !LINES.some((re) => re.test(l)));
  if (lines.length === all.length) return text;
  // The line that separated the signature goes with it.
  while (lines.length && /^\s*(?:-{3,}|\*{3,}|_{3,})?\s*$/.test(lines.at(-1) ?? '')) lines.pop();
  return lines.join('\n').trim();
}
