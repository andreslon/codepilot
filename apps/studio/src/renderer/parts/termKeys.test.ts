import { expect, it } from 'bun:test';
import { macKey } from './termKeys';

const key = (k: string, mods: { meta?: boolean; alt?: boolean; ctrl?: boolean; shift?: boolean } = {}) =>
  macKey({ key: k, metaKey: !!mods.meta, altKey: !!mods.alt, ctrlKey: !!mods.ctrl, shiftKey: !!mods.shift });

it('sends the control codes of the editing keys of macOS', () => {
  expect(key('Backspace', { meta: true })).toBe('\x15');
  expect(key('Backspace', { alt: true })).toBe('\x17');
  expect(key('ArrowLeft', { meta: true })).toBe('\x01');
  expect(key('ArrowRight', { meta: true })).toBe('\x05');
  expect(key('ArrowLeft', { alt: true })).toBe('\x1bb');
  expect(key('ArrowRight', { alt: true })).toBe('\x1bf');
});

it('leaves other keys to the terminal', () => {
  expect(key('Backspace')).toBeNull();
  expect(key('Backspace', { meta: true, alt: true })).toBeNull();
  expect(key('Backspace', { meta: true, shift: true })).toBeNull();
  expect(key('c', { meta: true })).toBeNull();
});
