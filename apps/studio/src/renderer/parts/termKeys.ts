/**
 * The editing keys of macOS, as Terminal and iTerm send them: shells and AI tools know the control codes,
 * not Cmd. Cmd+Backspace deletes to the start of the line, Option+Backspace one word, Cmd+arrows go to the
 * start or end of the line, Option+arrows one word.
 */
export function macKey(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'altKey' | 'ctrlKey' | 'shiftKey'>,
): string | null {
  if (e.ctrlKey || e.shiftKey || e.metaKey === e.altKey) return null;
  const keys: Record<string, [string, string]> = {
    Backspace: ['\x15', '\x17'],
    Delete: ['\x0b', '\x1bd'],
    ArrowLeft: ['\x01', '\x1bb'],
    ArrowRight: ['\x05', '\x1bf'],
  };
  const pair = keys[e.key];
  return pair ? pair[e.metaKey ? 0 : 1] : null;
}
