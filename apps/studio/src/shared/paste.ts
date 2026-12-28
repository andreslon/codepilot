// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
/** Text without control characters. Tabs and new lines stay. */
export const printable = (text: string): string => text.replace(CONTROL, '');
/**
 * Text as a paste for a program in a terminal. Control characters are dropped: one of them ends the paste,
 * and the rest of the text would arrive as keys.
 */
export const pasted = (text: string): string => `\x1b[200~${printable(text)}\x1b[201~`;
