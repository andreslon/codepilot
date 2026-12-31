import { afterEach, expect, it, vi } from 'bun:test';
import { GitHub } from './github';

const sha = 'c'.repeat(40);
const asked: { url: string; body: unknown }[] = [];
const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', (url: string, o: { body?: string }) => {
    asked.push({ url, body: o.body ? JSON.parse(o.body) : null });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
afterEach(() => {
  asked.length = 0;
  vi.unstubAllGlobals();
});
const gh = new GitHub(['ghp_test_000'], 'ana', 'https://api.test');

it('approves and merges the commit that the person saw', async () => {
  answer(200, { head: { sha } });
  await gh.review({ repo: 'a/b', number: 7, sha, event: 'APPROVE', body: '', comments: [] });
  await gh.merge({ repo: 'a/b', number: 7, sha, method: 'squash' });
  expect(asked.map((x) => x.body)).toEqual([
    null,
    { event: 'APPROVE', body: '', commit_id: sha },
    { merge_method: 'squash', sha },
  ]);
});
it('sends the comments on lines in one review, and answers a thread', async () => {
  answer(200, {});
  const comments = [{ path: 'a.ts', side: 'RIGHT' as const, line: 5, body: 'why?' }];
  await gh.review({ repo: 'a/b', number: 7, sha, event: 'COMMENT', body: '', comments });
  await gh.reply({ repo: 'a/b', number: 7, thread: 11, body: 'done' });
  expect(asked).toEqual([
    {
      url: 'https://api.test/repos/a/b/pulls/7/reviews',
      body: { event: 'COMMENT', body: '', commit_id: sha, comments },
    },
    { url: 'https://api.test/repos/a/b/pulls/7/comments/11/replies', body: { body: 'done' } },
  ]);
  answer(422, { message: 'Unprocessable Entity', errors: ['Line must be part of the diff', { code: 'x' }] });
  await expect(gh.whoami()).rejects.toMatchObject({
    message: 'Unprocessable Entity: Line must be part of the diff',
  });
});
it('says when the pull request changed, and when the token is not good', async () => {
  answer(409, { message: 'Head branch was modified' });
  await expect(gh.merge({ repo: 'a/b', number: 7, sha, method: 'squash' })).rejects.toMatchObject({
    code: 'pullMoved',
  });
  answer(401, { message: 'Bad credentials' });
  await expect(gh.whoami()).rejects.toMatchObject({ code: 'badToken' });
});
it('reads a large pull request: the files that are missing and its threads', async () => {
  vi.stubGlobal('fetch', (url: string) => {
    const note = (id: number, more: object) => ({
      id,
      user: { login: 'leo' },
      body: `n${id}`,
      path: 'a.ts',
      created_at: `2026-01-0${id}T00:00:00Z`,
      ...more,
    });
    let page: object[] = [];
    if (/files/.test(url)) page = [{ filename: 'a.ts', status: 'added', additions: 1, deletions: 0 }];
    if (/pulls\/7\/comments/.test(url))
      page = [
        note(1, { line: 4, side: 'LEFT' }),
        note(2, { line: null, side: 'RIGHT' }),
        note(3, { line: 4, side: 'LEFT', in_reply_to_id: 1 }),
      ];
    const pull = {
      number: 7,
      title: 't',
      body: null,
      updated_at: '2026-01-01T00:00:00Z',
      html_url: '',
      state: 'open',
      user: null,
      head: { ref: 'x', sha },
      base: { ref: 'main' },
      changed_files: 812,
    };
    const one = /\/pulls\/7$/.test(url) ? pull : page;
    return Promise.resolve(new Response(JSON.stringify(/check-runs/.test(url) ? { check_runs: [] } : one)));
  });
  const p = await gh.pull('a/b', 7);
  expect(p).toMatchObject({ headSha: sha, moreFiles: 811, checks: 'none', comments: [] });
  expect(p.threads.map((x) => [x.id, x.side, x.line, x.comments.map((c) => c.body)])).toEqual([
    [1, 'LEFT', 4, ['n1', 'n3']],
    [2, 'RIGHT', null, ['n2']],
  ]);
});
it('uses the token that opens each repository, and one bad token does not stop the others', async () => {
  const used: string[] = [];
  vi.stubGlobal('fetch', (url: string, o: { headers: { authorization: string } }) => {
    const token = o.headers.authorization.slice(7);
    used.push(token);
    const owner = /repos\/(\w+)/.exec(url)?.[1];
    if (token === 'expired') return Promise.resolve(new Response('{}', { status: 401 }));
    return Promise.resolve(new Response('[]', { status: owner === token ? 200 : 404 }));
  });
  const many = new GitHub(['expired', 'acme', 'other'], 'ana', 'https://api.test');
  expect(await many.pulls('other/web')).toEqual([]);
  await many.pulls('other/web');
  expect(used).toEqual(['expired', 'acme', 'other', 'other']);
  await expect(many.pulls('third/x')).rejects.toMatchObject({ code: 'noAccess' });
});
it('finds what waits for the person in any repository', async () => {
  const found = (n: number) => ({
    number: n,
    title: 't',
    user: { login: 'leo' },
    updated_at: '2026-01-01T00:00:00Z',
    repository_url: 'https://api.test/repos/acme/web',
  });
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      new Response(JSON.stringify({ items: /assignee/.test(url) ? [found(1)] : [found(1), found(2)] })),
    ),
  );
  expect((await gh.waiting()).map((p) => [p.repo, p.number, p.requested, p.assigned])).toEqual([
    ['acme/web', 1, true, true],
    ['acme/web', 2, true, false],
  ]);
});
it('creates a pull request and finds the one a branch already has', async () => {
  answer(200, { number: 9 });
  const o = { head: 'feat/x', base: 'main', title: 'X', body: '', draft: true };
  expect(await gh.create('a/b', o)).toBe(9);
  expect(asked[0]).toEqual({ url: 'https://api.test/repos/a/b/pulls', body: o });
  answer(200, [{ number: 4, title: 'Y' }]);
  expect(await gh.openFor('a/b', 'feat/x')).toEqual({ number: 4, title: 'Y' });
  expect(asked[1]?.url).toContain('head=a%3Afeat%2Fx');
});
it('does not approve commits that the person did not see', async () => {
  answer(200, { head: { sha: 'd'.repeat(40) } });
  const o = { repo: 'a/b', number: 7, sha, event: 'APPROVE' as const, body: '', comments: [] };
  await expect(gh.review(o)).rejects.toMatchObject({ code: 'pullMoved' });
  expect(asked).toHaveLength(1);
});
it('sums up the checks of a branch, and has none for a branch GitHub does not know', async () => {
  answer(200, {
    check_runs: [
      { status: 'completed', conclusion: 'success' },
      { status: 'in_progress', conclusion: null },
    ],
  });
  expect(await gh.branchChecks('a/b', 'feat/x')).toBe('running');
  expect(asked[0]?.url).toBe('https://api.test/repos/a/b/commits/feat%2Fx/check-runs?per_page=100');
  answer(200, { check_runs: [{ status: 'completed', conclusion: 'failure' }] });
  expect(await gh.branchChecks('a/b', 'main')).toBe('failed');
  answer(404, { message: 'Not Found' });
  expect(await gh.branchChecks('a/b', 'local')).toBe('none');
  answer(401, { message: 'Bad credentials' });
  await expect(gh.branchChecks('a/b', 'main')).rejects.toMatchObject({ code: 'badToken' });
});
