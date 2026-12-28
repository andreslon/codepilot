/** JSON as VS Code writes it, with comments and trailing commas. */
export function parseJsonc(text: string): unknown {
  // A text or a comment that never closes goes to the end. Looking again from each quote takes minutes.
  const clean = text
    .replace(/^\uFEFF/, '')
    .replace(
      /("(?:\\[\s\S]?|[^"\\])*(?:"|$))|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g,
      (_, s: string | undefined) => s ?? '',
    )
    .replace(
      /("(?:\\[\s\S]?|[^"\\])*(?:"|$))|,(\s*[}\]])/g,
      (_, s: string | undefined, end: string | undefined) => s ?? end ?? '',
    );
  return JSON.parse(clean);
}
