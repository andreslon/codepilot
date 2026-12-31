/** GitHub REST client. Uses only the token the person pasted; approving or merging always comes from a click. */
import type { Input, PullComment, PullDetail, PullRow, PullThread } from '../shared/contract';
import { StudioError } from './errors';

type Obj = Record<string, unknown>;
type RawPull = {
  number: number;
  title: string;
  body: string | null;
  draft?: boolean;
  updated_at: string;
  html_url: string;
  state: 'open' | 'closed';
  merged?: boolean;
  mergeable?: boolean | null;
  changed_files?: number;
  user: { login: string } | null;
  head: { ref: string; sha: string };
  base: { ref: string };
  requested_reviewers?: { login: string }[];
  assignees?: { login: string }[];
};
type Listed = Pick<
  RawPull,
  'number' | 'title' | 'draft' | 'updated_at' | 'user' | 'requested_reviewers' | 'assignees'
>;
type RawFound = Listed & { repository_url: string };
type RawFile = { filename: string; status: string; additions: number; deletions: number; patch?: string };
type RawNote = {
  user: { login: string } | null;
  body: string | null;
  created_at?: string;
  submitted_at?: string;
};
type RawInline = RawNote & {
  id: number;
  path: string;
  line?: number | null;
  side?: 'LEFT' | 'RIGHT' | null;
  in_reply_to_id?: number;
};

interface Check {
  status: string;
  conclusion: string | null;
}
const BAD = ['failure', 'timed_out', 'cancelled', 'action_required'];
function summary(checks: Check[]): PullDetail['checks'] {
  if (!checks.length) return 'none';
  if (checks.some((c) => BAD.includes(c.conclusion ?? ''))) return 'failed';
  return checks.some((c) => c.status !== 'completed') ? 'running' : 'ok';
}

const said = (c: RawNote): PullComment => ({
  author: c.user?.login ?? '',
  body: c.body ?? '',
  at: Date.parse(c.created_at ?? c.submitted_at ?? ''),
});
function threads(list: RawInline[]): PullThread[] {
  // An answer points to the first comment, also when that one was deleted.
  const byFirst = [...Map.groupBy(list, (c) => c.in_reply_to_id ?? c.id)];
  return byFirst.flatMap(([id, all]) => {
    const [c] = all;
    if (!c) return [];
    const comments = all.map(said).sort((a, b) => a.at - b.at);
    return [{ id, file: c.path, side: c.side ?? 'RIGHT', line: c.line ?? null, comments }];
  });
}

export class GitHub {
  /** The token that opened each repository. */
  private readonly works = new Map<string, string>();
  constructor(
    /** GitHub gives a fine-grained token for each owner, so a person can have several. */
    readonly tokens: string[],
    readonly login = '',
    private readonly base = 'https://api.github.com',
  ) {}

  private async call<T>(path: string, method = 'GET', body?: Obj): Promise<T> {
    const repo = /^\/repos\/([^/]+\/[^/?]+)/.exec(path)?.[1] ?? '';
    const known = this.works.get(repo);
    let denied: unknown = new StudioError('notConnected');
    for (const token of known ? [known] : this.tokens) {
      try {
        const answer = await this.send<T>(token, path, method, body);
        if (repo) this.works.set(repo, token);
        return answer;
      } catch (e) {
        if (!(e instanceof StudioError) || (e.code !== 'noAccess' && e.code !== 'badToken')) throw e;
        // With one good token, an expired one is not what the person must know.
        if (!(denied instanceof StudioError && denied.code === 'noAccess')) denied = e;
      }
    }
    this.works.delete(repo);
    throw denied;
  }
  private async send<T>(token: string, path: string, method: string, body?: Obj): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.base + path, {
        method,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'user-agent': 'codepilot-studio',
          'x-github-api-version': '2022-11-28',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new StudioError('offline');
    }
    if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
    const detail = await res.json().then(
      // The message can be only "Validation Failed"; the reasons that are text say more.
      (d: { message?: string; errors?: unknown }) =>
        [d.message, ...(Array.isArray(d.errors) ? (d.errors as unknown[]) : [])]
          .filter((x) => x && typeof x === 'string')
          .join(': '),
      () => '',
    );
    if (res.status === 401) throw new StudioError('badToken', detail);
    if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0'))
      throw new StudioError('failed', detail);
    if (res.status === 403 || res.status === 404) throw new StudioError('noAccess', detail);
    if (res.status === 409) throw new StudioError('pullMoved', detail);
    throw new StudioError('failed', detail || `HTTP ${res.status}`);
  }
  private async pages<T>(path: string, max = 5): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page <= max; page++) {
      const part = await this.call<T[]>(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      out.push(...part);
      if (part.length < 100) break;
    }
    return out;
  }

  async whoami(): Promise<string> {
    return (await this.call<{ login: string }>('/user')).login;
  }
  private row(repo: string, p: Listed): Omit<PullRow, 'projectId' | 'folder'> {
    return {
      repo,
      number: p.number,
      title: p.title,
      author: p.user?.login ?? '',
      draft: p.draft === true,
      updatedAt: Date.parse(p.updated_at),
      requested: (p.requested_reviewers ?? []).some((r) => r.login === this.login),
      assigned: (p.assignees ?? []).some((a) => a.login === this.login),
      mine: p.user?.login === this.login,
    };
  }
  async pulls(repo: string): Promise<Omit<PullRow, 'projectId' | 'folder'>[]> {
    return (await this.pages<RawPull>(`/repos/${repo}/pulls?state=open&sort=updated&direction=desc`, 2)).map(
      (p) => this.row(repo, p),
    );
  }
  /** Open pull requests that wait for the person in any repository, also through a team. */
  async waiting(): Promise<Omit<PullRow, 'projectId' | 'folder'>[]> {
    const ask = async (token: string, who: 'review-requested' | 'assignee') => {
      const q = encodeURIComponent(`is:pr is:open archived:false ${who}:${this.login}`);
      const r = await this.send<{ items: RawFound[] }>(
        token,
        `/search/issues?q=${q}&sort=updated&per_page=100`,
        'GET',
      );
      return r.items.map((p) => ({
        ...this.row(p.repository_url.split('/repos/')[1] ?? '', p),
        ...(who === 'assignee' ? { assigned: true } : { requested: true }),
      }));
    };
    const found = new Map<string, Omit<PullRow, 'projectId' | 'folder'>>();
    const lists = await Promise.all(
      this.tokens.flatMap((t) =>
        [ask(t, 'review-requested'), ask(t, 'assignee')].map((l) => l.catch(() => [])),
      ),
    );
    for (const p of lists.flat()) {
      const key = `${p.repo}#${p.number}`;
      const had = found.get(key);
      found.set(key, {
        ...p,
        requested: p.requested || had?.requested === true,
        assigned: p.assigned || had?.assigned === true,
      });
    }
    return [...found.values()];
  }
  private async headOf(repo: string, n: number): Promise<string> {
    return (await this.call<RawPull>(`/repos/${repo}/pulls/${n}`)).head.sha;
  }
  async pull(repo: string, n: number, again = true): Promise<PullDetail> {
    const at = `/repos/${repo}/pulls/${n}`;
    const p = await this.call<RawPull>(at);
    const none = () => [] as never[];
    const [files, notes, reviews, inline, checks] = await Promise.all([
      this.pages<RawFile>(`${at}/files`),
      this.pages<RawNote>(`/repos/${repo}/issues/${n}/comments`, 2).catch(none),
      this.pages<RawNote>(`${at}/reviews`, 2).catch(none),
      this.pages<RawInline>(`${at}/comments`).catch(none),
      this.call<{ check_runs: Check[] }>(`/repos/${repo}/commits/${p.head.sha}/check-runs?per_page=100`).then(
        (c) => summary(c.check_runs),
        // Fine-grained tokens cannot read them.
        () => 'unknown' as const,
      ),
    ]);
    // The files came in other answers. They must be the ones of this commit.
    if ((await this.headOf(repo, n)) !== p.head.sha) {
      if (again) return this.pull(repo, n, false);
      throw new StudioError('pullMoved');
    }
    return {
      ...this.row(repo, p),
      body: p.body ?? '',
      head: p.head.ref,
      headSha: p.head.sha,
      base: p.base.ref,
      url: p.html_url,
      state: p.merged ? 'merged' : p.state,
      mergeable: p.mergeable ?? null,
      checks,
      moreFiles: Math.max(0, (p.changed_files ?? 0) - files.length),
      files: files.map((f) => ({
        file: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patch: f.patch ?? null,
      })),
      comments: [...notes, ...reviews]
        .filter((c) => c.body?.trim())
        .map(said)
        .sort((a, b) => a.at - b.at),
      threads: threads(inline),
    };
  }
  /** The checks of the last commit GitHub has on a branch. A branch GitHub does not have has none. */
  async branchChecks(repo: string, branch: string): Promise<PullDetail['checks']> {
    try {
      const r = await this.call<{ check_runs: Check[] }>(
        `/repos/${repo}/commits/${encodeURIComponent(branch)}/check-runs?per_page=100`,
      );
      return summary(r.check_runs);
    } catch (e) {
      if (e instanceof StudioError && (e.code === 'noAccess' || e.code === 'failed')) return 'none';
      throw e;
    }
  }
  async defaultBranch(repo: string): Promise<string> {
    return (await this.call<{ default_branch: string }>(`/repos/${repo}`)).default_branch;
  }
  async openFor(repo: string, branch: string): Promise<{ number: number; title: string } | null> {
    const head = encodeURIComponent(`${repo.split('/')[0]}:${branch}`);
    const [p] = await this.call<RawPull[]>(`/repos/${repo}/pulls?state=open&head=${head}`);
    return p ? { number: p.number, title: p.title } : null;
  }
  async create(repo: string, o: Omit<Input<'github.create'>, 'path'>): Promise<number> {
    const { head, base, title, body, draft } = o;
    return (
      await this.call<{ number: number }>(`/repos/${repo}/pulls`, 'POST', { head, base, title, body, draft })
    ).number;
  }
  async comment(o: Input<'github.comment'>): Promise<void> {
    await this.call(`/repos/${o.repo}/issues/${o.number}/comments`, 'POST', { body: o.body });
  }
  async review(o: Input<'github.review'>): Promise<void> {
    // GitHub takes an approval of an old commit, and it can count for the new ones.
    if (o.event === 'APPROVE' && (await this.headOf(o.repo, o.number)) !== o.sha)
      throw new StudioError('pullMoved');
    await this.call(`/repos/${o.repo}/pulls/${o.number}/reviews`, 'POST', {
      event: o.event,
      body: o.body,
      commit_id: o.sha,
      ...(o.comments.length ? { comments: o.comments } : {}),
    });
  }
  async reply(o: Input<'github.reply'>): Promise<void> {
    await this.call(`/repos/${o.repo}/pulls/${o.number}/comments/${o.thread}/replies`, 'POST', {
      body: o.body,
    });
  }
  /** GitHub refuses when the pull request has commits after the one the person saw. */
  async merge(o: Input<'github.merge'>): Promise<void> {
    await this.call(`/repos/${o.repo}/pulls/${o.number}/merge`, 'PUT', {
      merge_method: o.method,
      sha: o.sha,
    });
  }
}
