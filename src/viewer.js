// Aictors Studio, as Claude Code opens it (served by viewer.ts): Run
// sends the checklist back to the Claude Code session. Every value from a server reply is set as
// text through h(), never as markup, and only http(s) addresses become links.

/* global window, document, history */

(() => {
  const sd = window.aictors;
  const { h, icon, getJson, announce } = sd;

  Object.assign(sd.ICONS, {
    play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
  });

  const style = document.createElement('style');
  style.textContent = `
    .btn.ghost { border-color: transparent; background: transparent; color: var(--muted-foreground); }
    .btn.ghost:hover { background: var(--accent); color: var(--accent-foreground); }
    .action-note { flex-basis: 100%; margin: 0; font-size: 0.75rem; color: var(--muted-foreground); }
    .notice pre { margin: 0.5rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--font-mono); font-size: 0.8125rem; }
    .notice .btn { margin-top: 0.5rem; }
  `;
  document.head.append(style);

  /** `{ agent }` from /api/viewer, or null until it answers. */
  let state = null;
  /** A run sent to Claude Code: `{ run, checklist, resume, command, missed }`. */
  let handoff = null;
  let error = '';

  async function send(path, body) {
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, data };
    } catch {
      return {
        ok: false,
        data: { error: 'Studio did not answer. Is the Claude Code session still open?' },
      };
    }
  }

  async function refresh() {
    state = await getJson('/api/viewer').catch(() => state);
  }

  // ── Run in Claude Code ────────────────────────────────────────────────────
  // The event carries no reply, so the page watches for the run to appear.
  const WAIT_MS = 20_000;

  async function runInAgent(run, resume) {
    const before = new Set((await getJson('/api/runs').catch(() => [])).map((r) => r.id));
    const res = await send('/api/viewer/run', { checklist: run.checklist, where: 'agent', resume });
    if (!res.ok) {
      error = res.data.error || 'The run could not be sent.';
      announce(error);
      return sd.render(false);
    }
    const current = { run: run.id, resume, command: res.data.command, missed: false };
    handoff = current;
    error = '';
    announce('Sent to Claude Code');
    sd.render(false);
    const until = Date.now() + WAIT_MS;
    while (handoff === current && Date.now() < until) {
      await new Promise((ok) => setTimeout(ok, 1000));
      const runs = await getJson('/api/runs').catch(() => []);
      const started = runs.find((r) =>
        resume
          ? r.id === run.id && r.status === 'running'
          : r.checklist === run.checklist && !before.has(r.id)
      );
      if (started) {
        handoff = null;
        history.pushState(null, '', '/runs/' + encodeURIComponent(started.id));
        return sd.render(true);
      }
    }
    if (handoff === current) {
      current.missed = true;
      announce('Claude Code has not started the run');
      sd.render(false);
    }
  }

  sd.runActions = (run, running, resumable) => {
    if (running) return null;
    const agent = state && state.agent;
    const sent = handoff && handoff.run === run.id && !handoff.missed;
    const again =
      agent && agent.kind === 'claude-code'
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn primary',
              'data-focus-key': 'again',
              'aria-disabled': sent && 'true',
              title: 'Starts the run in the Claude Code session that opened Studio',
              onclick: () => !sent && runInAgent(run, resumable),
            },
            icon('play'),
            h(
              'span',
              {},
              sent
                ? 'Sent to Claude Code'
                : resumable
                  ? 'Resume in Claude Code'
                  : 'Run again in Claude Code'
            )
          )
        : h(
            'button',
            {
              type: 'button',
              class: 'btn outline',
              'data-focus-key': 'again',
              title: 'Paste it into your coding agent to run this checklist again',
              onclick: (event) =>
                sd.copy(
                  '/aictors:run ' + run.checklist + (resumable ? ' resume' : ''),
                  event.currentTarget
                ),
            },
            icon('copy'),
            h('span', {}, resumable ? 'Copy resume command' : 'Copy re-run command')
          );
    return [again, error && h('span', { class: 'stop-error', role: 'alert' }, error)].filter(
      Boolean
    );
  };

  // A run that did not reach Claude Code: why, and the command to paste.
  sd.runExtras = (run) => {
    if (!handoff || handoff.run !== run.id || !handoff.missed) return null;
    const command = handoff.command;
    return h(
      'div',
      { class: 'notice warning', role: 'status' },
      icon('alert-triangle'),
      h(
        'div',
        {},
        h(
          'p',
          {},
          'Claude Code has not started the run. If it is busy, it starts when the current reply ends. Studio can reach the session only when Claude Code was started with the Aictors channel on:'
        ),
        h('pre', {}, 'claude --dangerously-load-development-channels plugin:aictors@aictors'),
        h('p', {}, 'Or paste the command into Claude Code yourself.'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn outline',
            onclick: (event) => sd.copy(command, event.currentTarget),
          },
          icon('copy'),
          h('span', {}, 'Copy ' + command)
        )
      )
    );
  };

  refresh().then(() => sd.render(false));
})();
