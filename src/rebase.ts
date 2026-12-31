// On its own, without run.ts's browser, so the cloud Worker can import it too.

/** The checklist URL with its origin swapped for `local_base_url`, or for `--url` in the cloud. */
export function rebase(url: string, localBase: string | null | undefined): string {
  if (!localBase) return url;
  const target = new URL(url);
  // Not `target.host = base.host`: that keeps the checklist's port when the base has none.
  return new URL(target.pathname + target.search + target.hash, new URL(localBase).origin).href;
}
