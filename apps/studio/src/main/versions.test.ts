import { describe, expect, test } from 'bun:test';
import { installerFor, newer } from './versions';

describe('versions', () => {
  test('compares versions part by part, and a suffix comes first', () => {
    expect(newer('0.2.10', '0.2.9')).toBe(true);
    expect(newer('v1.0.0', '0.9.9')).toBe(true);
    expect(newer('0.2.3', '0.2.3')).toBe(false);
    expect(newer('0.2.2', '0.2.3')).toBe(false);
    expect(newer('0.3.0', '0.3.0-beta.1')).toBe(true);
    expect(newer('0.3.0-beta.1', '0.3.0')).toBe(false);
  });
  test('finds the installer of the computer', () => {
    const names = [
      'CodePilot-Studio-0.2.4-arm64.dmg',
      'CodePilot-Studio-0.2.4-x64.dmg',
      'CodePilot-Studio-Setup-0.2.4.exe',
      'CodePilot-Studio-0.2.4-amd64.deb',
      'CodePilot-Studio-0.2.4-x86_64.AppImage',
      'latest.yml',
    ];
    expect(installerFor(names, 'darwin', 'arm64')).toBe('CodePilot-Studio-0.2.4-arm64.dmg');
    expect(installerFor(names, 'darwin', 'x64')).toBe('CodePilot-Studio-0.2.4-x64.dmg');
    expect(installerFor(names, 'win32', 'x64')).toBe('CodePilot-Studio-Setup-0.2.4.exe');
    expect(installerFor(names, 'linux', 'x64')).toBe('CodePilot-Studio-0.2.4-amd64.deb');
    expect(installerFor(['latest.yml'], 'darwin', 'arm64')).toBeNull();
  });
});
