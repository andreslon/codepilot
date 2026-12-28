/** Runs a few at a time: hundreds of repositories at once would choke the disk and GitHub. */
export async function pool<T, R>(items: T[], run: (item: T) => Promise<R>, size = 8): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await run(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}
