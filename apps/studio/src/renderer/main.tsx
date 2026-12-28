import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/600.css';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@vscode/codicons/dist/codicon.css';
import '@xterm/xterm/css/xterm.css';
import { createRoot } from 'react-dom/client';
import type { ApiError } from './api';
import { App } from './App';
import { log, watchProblems } from './log';
import { checkTheme, startTheme } from './look';
import { Failed } from './parts/ui';
import { boot } from './state';
import './styles.css';

watchProblems();
startTheme();
// No StrictMode: terminals and editors are real resources that must not start twice.
const root = createRoot(document.getElementById('root') as HTMLElement);
function start(): void {
  root.render(<App />);
  boot().then(checkTheme, (e: ApiError) => {
    log('error', `start: ${e.stack ?? e.message}`);
    root.render(<Failed error={e} retry={start} />);
  });
}
start();
