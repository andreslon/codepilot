/** The folder where an AI reviews a pull request. Its name says which one, so nothing else has to be stored. */
export interface Reviewed {
  repo: string;
  number: number;
  /** First characters of the commit. */
  sha: string;
}
/** The names of owners have no underscore, so two repositories never share a folder. */
export const copyPrefix = (repo: string, number: number): string => `${repo.replace('/', '_')}-${number}-`;
export const copyName = (repo: string, number: number, sha: string): string =>
  `${copyPrefix(repo, number)}${sha.slice(0, 12)}`;

export function reviewOf(folder: string): Reviewed | null {
  const m = /(?:^|[\\/])([\w-]+?)_([\w.-]+)-(\d+)-([0-9a-f]{12})[\\/]?$/.exec(folder);
  if (!m) return null;
  return { repo: `${m[1]}/${m[2]}`, number: Number(m[3]), sha: m[4] ?? '' };
}
