/** Playwright logs may contain profile paths and command lines. Keep them out of reports. */
export function launchError(...errors: unknown[]): string {
  const started = errors.some(
    (error) => error instanceof Error && /<launched> pid=|EACCES|EPERM/.test(error.message)
  );
  return started
    ? 'Could not start Chrome or Chromium. Check browser permissions and whether the sandbox allows browser processes.'
    : 'Could not start Chrome or Chromium. Check that Google Chrome is installed or run `npx playwright install chromium`.';
}
