/** The page of pull requests, and the same view in a tab. */
import { useApp, useScope, type Tab } from '../../state';
import { PullList } from './PullList';
import { PullView } from './PullView';

export { CommitTab } from './CommitTab';

/** The list, or the pull request the person picked in it. */
export function Pulls() {
  const pull = useApp((s) => s.pull);
  // Another project starts its own list, without the rows of the one before.
  const scope = useScope();
  if (!pull) return <PullList key={scope?.id} />;
  return (
    <div className="card pullpage">
      <PullView key={`${pull.repo}#${pull.number}`} pull={pull} back />
    </div>
  );
}
export function PullTab({ tab }: { tab: Extract<Tab, { kind: 'pull' }> }) {
  const projectId = useApp((s) => s.projectId);
  return <PullView pull={{ ...tab, projectId }} />;
}
