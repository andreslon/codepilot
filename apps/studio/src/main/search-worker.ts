/** Thread of one search or replacement: it answers once and ends. */
import { parentPort, workerData } from 'node:worker_threads';
import { replaced, search, type Order, type Query } from './search';

const job = workerData as Query | Order;
void ('files' in job ? replaced(job) : search(job)).then((found) => parentPort?.postMessage(found));
