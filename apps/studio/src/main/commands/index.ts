/** One handler per command of the contract. Inputs arrive already validated. */
import { appCommands } from './app';
import type { Context, Handlers } from './context';
import { fileCommands } from './files';
import { gitCommands } from './git';
import { githubCommands } from './github';
import { createGuard } from './guard';
import { kitCommands } from './kit';
import { projectCommands } from './projects';
import { sessionCommands } from './sessions';
import { usageCommands } from './usage';

export { sessionsNow, type Context, type Look } from './context';

export function createCommands(c: Context): Handlers {
  const guard = createGuard(c);
  return {
    ...appCommands(c, guard),
    ...projectCommands(c, guard),
    ...fileCommands(c, guard),
    ...gitCommands(guard, c),
    ...sessionCommands(c, guard),
    ...kitCommands(c, guard),
    ...usageCommands(c),
    ...githubCommands(c, guard),
  };
}
