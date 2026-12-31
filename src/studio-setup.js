// Aictors Studio: setting up a project that has no `.aictors/` yet.
// Served after studio.js (studio.ts joins the two), and built on the helpers it
// shares as `window.aictors.studio`. Three steps on one page, named as the
// website names them: a persona and the journeys to try, drafted (every file is
// shown before it is saved), the first run to watch, and what to fix, which is
// the run page the person lands on.
//
// Nothing is written until the person says so, and what is written is the text
// they see in the preview. Every value from a file or a reply is set as text
// through h(), never as markup.

/* global window, document, CSS */

(() => {
  const sd = window.aictors;
  const { h, icon, pageHeader, getJson, announce } = sd;

  const style = document.createElement('style');
  style.textContent = `
    .setup { display: grid; gap: 2rem; max-width: 46rem; }
    /* A folded section that closes the list or a step shares the rule already there. */
    .setup > details.acc { margin-top: -2rem; border-top: 0; }
    .step-body > details.acc:last-child { border-bottom: 0; }
    .step-body:has(> details.acc:last-child) { padding-bottom: 0; }
    .steps { display: grid; margin: 0; padding: 0; list-style: none; border-bottom: 1px solid var(--border); }
    .step { border-top: 1px solid var(--border); }
    .step[data-state='current'] { border-top-color: var(--foreground); }
    .step-head { display: flex; gap: 1rem; align-items: flex-start; padding: 1.25rem 0; }
    .step-mark {
      display: inline-grid; place-items: center; flex-shrink: 0; width: 1.75rem; height: 1.75rem;
      border: 1px solid var(--border); border-radius: 999px; font: 500 0.8125rem/1 var(--font-sans);
      font-variant-numeric: tabular-nums; color: var(--muted-foreground);
    }
    .step-mark svg.icon { width: 1rem; height: 1rem; }
    .step[data-state='current'] .step-mark { border-color: var(--primary); background: var(--primary); color: var(--primary-foreground); }
    .step[data-state='done'] .step-mark { border-color: var(--foreground); color: var(--foreground); }
    .step-text { display: grid; gap: 0.25rem; min-width: 0; }
    .step-title { margin: 0; font: 400 1.375rem/1.2 var(--font-display); letter-spacing: var(--tracking-heading); outline: none; }
    .step[data-state='todo'] .step-title { color: var(--muted-foreground); }
    .step-line { margin: 0; max-width: 36rem; color: var(--muted-foreground); }
    .step-summary { margin-left: auto; padding-top: 0.25rem; font-size: 0.8125rem; color: var(--muted-foreground); white-space: nowrap; }
    .step-body { display: grid; gap: 1.25rem; padding: 0.25rem 0 2rem 2.75rem; }
    .step-body > p, .step-group > p, .setup-form > p { margin: 0; }
    @media (max-width: 40rem) { .step-body { padding-left: 0; } .step-summary { display: none; } }
    .step-group { display: grid; gap: 0.625rem; min-width: 0; }
    .facts-line { overflow-wrap: anywhere; }
    .probe { display: flex; gap: 0.5rem; align-items: flex-start; font-size: 0.875rem; overflow-wrap: anywhere; }
    .probe > svg.icon { flex: none; margin-top: 0.125rem; }
    .probe.ok { color: var(--success-ink); }
    .routes { display: flex; flex-wrap: wrap; gap: 0.375rem; margin: 0; padding: 0; list-style: none; }
    .routes li { max-width: 100%; }
    .routes code {
      display: inline-block; max-width: 100%; padding: 0.125rem 0.5rem; overflow: hidden; text-overflow: ellipsis;
      white-space: nowrap; vertical-align: bottom; border: 1px solid var(--border); font-size: 0.8125rem;
      background: var(--card);
    }
    .form.setup-form { gap: 1.25rem; max-width: none; }
    .draft-summary { display: grid; gap: 1rem; }
    .draft-summary .run-sheet { padding: 1rem 1.25rem; }
    .draft-summary .run-sheet > header { margin-bottom: 0; }
    /* The file's name and what it is on one line, then its text. */
    .field.setup-file { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.375rem 0.75rem; }
    .setup-file > textarea, .setup-file > .field-error { flex: 0 0 100%; }
    .setup-file textarea.input { min-height: 4rem; font-size: 0.8125rem; line-height: 1.5; white-space: pre; overflow: auto; resize: vertical; }
    .setup-file .path, .snippet .path { font-size: 0.8125rem; font-weight: 500; overflow-wrap: anywhere; }
    .snippet { display: grid; gap: 0.375rem; min-width: 0; }
    .saved { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; }
    .written { margin: 0; padding-left: 1.25rem; font-size: 0.8125rem; list-style: disc; }
    .written li { overflow-wrap: anywhere; }
  `;
  document.head.append(style);

  const { field, input, textarea, select, send, refresh, go, showErrors, noticeBox } = sd.studio;

  // The flow's state outlives a redraw: a file change redraws the page, and a
  // person half way through must find the step and the text they left.
  const S = {
    step: 1,
    phase: 'ask',
    detect: null,
    url: '',
    urlError: '',
    probe: null,
    probing: false,
    description: '',
    drafting: false,
    research: false,
    draftError: null,
    files: [],
    usage: null,
    mode: null,
    issues: [],
    writing: false,
    written: null,
    starting: false,
    finished: false,
    checklist: '',
    runError: '',
    // Which folded sections the person has opened or closed, by name.
    open: {},
  };
  let host = null;
  // Set by a press that moves to another step, so its body eases in once.
  let entering = false;

  sd.setupOpen = () => Boolean(S.written && !S.finished);

  // The three steps, in the site's words. The third is the run page itself.
  const STEPS = sd.studio.loop.map(([title]) => title);
  const LINES = sd.studio.loop.map(([, line]) => line);
  const AGENT_CLAUDE = '/aictors:setup';
  const AGENT_PLUGIN =
    'claude plugin marketplace add https://aictors.app/marketplace.json\nclaude plugin install aictors@aictors';
  // Codex has the same plugin, and is asked in words (docs/coding-agents.md).
  const AGENT_CODEX = 'Set up Aictors in this project';
  const AGENT_CODEX_PLUGIN =
    'codex plugin marketplace add turnout-labs/aictors\ncodex plugin add aictors@aictors';

  // A redraw replaces every element, so it puts the keyboard focus, and the
  // caret in a field, back where they were.
  function paint() {
    if (!host) return;
    const active = host.contains(document.activeElement)
      ? document.activeElement.closest('[data-focus-key]')
      : null;
    const caret =
      active && typeof active.selectionStart === 'number'
        ? [active.selectionStart, active.selectionEnd]
        : null;
    host.replaceChildren(...build());
    entering = false;
    if (!active) return;
    const next = host.querySelector(
      '[data-focus-key="' + CSS.escape(active.dataset.focusKey) + '"]'
    );
    next?.focus({ preventScroll: true });
    if (next && caret) next.setSelectionRange?.(...caret);
  }

  function goTo(step, phase) {
    S.step = step;
    if (phase) S.phase = phase;
    entering = true;
    paint();
    host?.querySelector('.step[data-state="current"] .step-title')?.focus();
    announce(
      'Step ' +
        step +
        ' of 3: ' +
        STEPS[step - 1] +
        (step === 1 && S.phase === 'review' ? '. The draft is ready to check.' : '')
    );
  }

  // The model that drafts and plays the actor. Read from Studio's own status when
  // it is there, so a model added in Settings half way through is noticed.
  const connection = () => {
    const c = sd.studio.status()?.connection;
    if (!c) return S.detect.connection;
    return c.configured && !(c.key === 'none' && c.provider === 'anthropic')
      ? { provider: c.provider, model: c.model }
      : null;
  };

  // ── Small pieces ──────────────────────────────────────────────────────────
  const snippet = (path, text) =>
    h('div', { class: 'snippet' }, path && h('code', { class: 'path' }, path), sd.codeBlock(text));

  // A folded section that stays as the person left it when the page is redrawn.
  function folded(key, title, open, ...body) {
    const el = h(
      'details',
      { class: 'acc', open: S.open[key] ?? open },
      h(
        'summary',
        { 'data-focus-key': 'fold-' + key, onclick: () => (S.open[key] = !el.open) },
        title
      ),
      h('div', { class: 'acc-body' }, body.flat(5))
    );
    return el;
  }

  const wiring = (slugs) => [
    {
      path: 'CLAUDE.md',
      text:
        '## Aictors\n\nBrowser checks live in .aictors/ (checklists: ' +
        (slugs.join(', ') || 'see checklists/') +
        '). Run one with `/aictors:run <checklist>`. Never edit .aictors/runs/ by hand.',
    },
    {
      path: '.claude/settings.local.json',
      text: '{\n  "permissions": {\n    "allow": ["mcp__plugin_aictors_local"]\n  }\n}',
    },
  ];

  const agentName = (mark, name) =>
    h('p', {}, h('strong', { class: 'agent-name' }, icon(mark), name));

  function agentAside() {
    return folded(
      'agent',
      'Rather set it up from Claude Code or Codex?',
      false,
      h(
        'p',
        { class: 'muted' },
        'Your coding agent can write the same files. Paste one of these into it from this folder, and Studio picks the files up as soon as they appear.'
      ),
      agentName('claude', 'Claude Code'),
      sd.cmd(AGENT_CLAUDE),
      h('p', { class: 'muted' }, 'It needs the Aictors plugin. Install it once:'),
      sd.codeBlock(AGENT_PLUGIN),
      agentName('terminal', 'Codex'),
      sd.cmd(AGENT_CODEX),
      h('p', { class: 'muted' }, 'It needs the Aictors plugin. Install it once:'),
      sd.codeBlock(AGENT_CODEX_PLUGIN)
    );
  }

  /** One step: its title and one line always, its body only when it is the current one. */
  function step(n, summary, body) {
    const state = n < S.step ? 'done' : n === S.step ? 'current' : 'todo';
    return h(
      'li',
      { class: 'step', 'data-state': state, 'aria-current': state === 'current' ? 'step' : false },
      h(
        'div',
        { class: 'step-head' },
        h(
          'span',
          { class: 'step-mark', 'aria-hidden': 'true' },
          state === 'done' ? icon('check') : String(n)
        ),
        h(
          'div',
          { class: 'step-text' },
          h(
            'h2',
            { class: 'step-title', tabindex: '-1', 'data-focus-key': 'step-' + n },
            STEPS[n - 1]
          ),
          h('p', { class: 'step-line' }, LINES[n - 1])
        ),
        state === 'done' && summary && h('span', { class: 'step-summary' }, summary)
      ),
      state === 'current' &&
        h('div', { class: 'step-body' + (entering ? ' animate-panel' : '') }, [body].flat(5))
    );
  }

  const primary = (label, onclick, attrs = {}) =>
    h('button', { type: 'button', class: 'btn primary', onclick, ...attrs }, h('span', {}, label));
  const secondary = (label, onclick, attrs = {}) =>
    h('button', { type: 'button', class: 'btn outline', onclick, ...attrs }, h('span', {}, label));
  const ghost = (label, onclick, attrs = {}) =>
    h('button', { type: 'button', class: 'btn ghost', onclick, ...attrs }, h('span', {}, label));
  const warning = (message) =>
    h(
      'div',
      { class: 'notice warning', role: 'alert' },
      icon('alert-triangle'),
      h('p', {}, message)
    );

  // ── Where the product runs ────────────────────────────────────────────────
  async function runProbe() {
    S.probing = true;
    S.urlError = '';
    paint();
    const url = S.url.trim();
    const res = await send('POST', '/api/studio/setup/probe', { url });
    S.probing = false;
    // An answer about an address the person has since changed is no answer.
    if (S.url.trim() !== url) return paint();
    if (res.ok) S.probe = res.data;
    else {
      S.urlError =
        res.data.issues?.[0]?.message ||
        res.data.error ||
        'Studio couldn’t check that address. Try again.';
    }
    paint();
  }

  function describeDev(dev) {
    if (!dev.framework) {
      return h(
        'p',
        { class: 'facts-line muted' },
        'Studio couldn’t tell where your product runs. Enter its address below.'
      );
    }
    return h(
      'p',
      { class: 'facts-line' },
      dev.framework,
      dev.command && [', ', h('code', {}, dev.command)],
      ', ',
      h('code', {}, dev.url),
      h(
        'span',
        { class: 'muted' },
        dev.source === 'script' ? ' (from your dev script)' : ' (its usual port)'
      )
    );
  }

  /** What the last look at the address found, in words. Not an alarm: it is information. */
  const probeLine = () =>
    S.probing
      ? h('p', { class: 'probe muted' }, 'Checking')
      : S.probe &&
        h(
          'p',
          { class: 'probe ' + (S.probe.reachable ? 'ok' : 'bad'), role: 'status' },
          icon(S.probe.reachable ? 'check-circle' : 'info'),
          h('span', {}, S.probe.message)
        );

  // ── 1. Personas and user journeys: where, the pages, who ──────────────────
  async function draft(mode) {
    S.drafting = mode;
    S.draftError = null;
    paint();
    announce('Drafting your checklists');
    const res = await send('POST', '/api/studio/setup/draft', {
      url: S.url.trim(),
      description: S.description.trim() || undefined,
      mode,
      research: mode === 'model' && S.research ? true : undefined,
    });
    S.drafting = false;
    if (res.ok) {
      S.files = res.data.files;
      S.usage = res.data.usage;
      S.mode = res.data.mode;
      S.issues = [];
      S.checklist = '';
      return goTo(1, 'review');
    }
    const issue = res.data.issues?.[0];
    // An address the server will not take belongs beside its field.
    if (issue?.path === 'url') return badAddress(issue.message);
    S.draftError = {
      message:
        res.data.error ||
        issue?.message ||
        'Studio couldn’t draft that. Try again, or start from templates.',
      template: Boolean(res.data.template),
    };
    paint();
  }

  function badAddress(message) {
    S.urlError = message;
    paint();
    host?.querySelector('input[name="url"]')?.focus();
  }

  function startDraft(mode) {
    if (!S.url.trim()) {
      return badAddress('Enter the address where your product runs, such as http://localhost:3000');
    }
    draft(mode);
  }

  function askStep() {
    const { dev, routes, product } = S.detect;
    const c = connection();
    const busy = Boolean(S.drafting);
    const urlInput = input({
      name: 'url',
      type: 'url',
      value: S.url,
      placeholder: 'http://localhost:3000',
      autocomplete: 'url',
      'data-focus-key': 'url',
      oninput: (e) => {
        S.url = e.target.value;
        S.urlError = '';
        // What was found at the old address says nothing about this one.
        S.probe = null;
        host?.querySelector('.probe')?.remove();
      },
    });
    const urlField = field('Where your product runs', urlInput, {
      path: 'url',
      hint: 'Localhost is fine. The browser runs on your computer.',
    });
    if (S.urlError) {
      urlField.querySelector('.field-error').textContent = S.urlError;
      urlInput.setAttribute('aria-invalid', 'true');
    }
    const shown = routes.slice(0, 14);
    const about = [product.name, product.description].filter(Boolean).join(': ');
    const describe = textarea(
      {
        name: 'description',
        rows: '2',
        maxlength: '500',
        placeholder: 'Someone who runs a small online shop and has never used the product',
        'data-focus-key': 'description',
        oninput: (e) => (S.description = e.target.value),
      },
      S.description
    );
    return [
      h(
        'div',
        { class: 'step-group' },
        describeDev(dev),
        urlField,
        h(
          'div',
          { class: 'form-actions' },
          secondary('Check it', runProbe, { disabled: S.probing, 'data-focus-key': 'probe' }),
          probeLine()
        )
      ),
      h(
        'div',
        { class: 'step-group' },
        routes.length
          ? [
              h(
                'p',
                {},
                'Studio found ' +
                  routes.length +
                  (routes.length === 1 ? ' page' : ' pages') +
                  ' in your project.'
              ),
              h(
                'ul',
                { class: 'routes', 'aria-label': 'Pages found' },
                shown.map((r) => h('li', {}, h('code', { title: r.source }, r.path))),
                routes.length > shown.length &&
                  h('li', { class: 'muted' }, 'and ' + (routes.length - shown.length) + ' more')
              ),
            ]
          : h(
              'p',
              { class: 'muted' },
              'Studio found no pages in your project, so it drafts from the address alone.'
            ),
        about && h('p', { class: 'muted' }, 'From your project: ' + about)
      ),
      field('Who should try it?', describe, {
        path: 'description',
        hint: 'Optional. One line about the person, such as their job and how new they are. It becomes your first actor.',
      }),
      c &&
        c.provider === 'anthropic' &&
        h(
          'label',
          { class: 'check-label' },
          h('input', {
            type: 'checkbox',
            name: 'research',
            checked: S.research,
            disabled: busy,
            'data-focus-key': 'research',
            onchange: (e) => (S.research = e.target.checked),
          }),
          h(
            'span',
            {},
            'Look up who uses products like this first (up to 5 web searches, billed to your key).'
          )
        ),
      S.draftError && warning(S.draftError.message),
      S.files.length > 0 &&
        h('p', { class: 'muted' }, 'Drafting again replaces the draft you have, edits included.'),
      h(
        'div',
        { class: 'form-actions' },
        primary(
          S.drafting && (S.drafting === 'model' || !c) ? 'Drafting' : 'Draft my checklists',
          () => startDraft(c ? 'model' : 'template'),
          { disabled: busy, 'data-focus-key': 'draft' }
        ),
        c &&
          ghost(
            S.drafting === 'template' ? 'Drafting' : 'Start from templates instead',
            () => startDraft('template'),
            { disabled: busy, 'data-focus-key': 'templates' }
          ),
        S.files.length > 0 &&
          secondary('Keep this draft', () => goTo(1, 'review'), {
            disabled: busy,
            'data-focus-key': 'keep',
          })
      ),
      c
        ? h(
            'p',
            { class: 'muted' },
            'Drafted by ',
            h('code', {}, c.model),
            ' in one call, from your page list, the start of your README and the line above. You check every file before it’s saved.'
          )
        : h(
            'p',
            { class: 'muted' },
            'There’s no model connected, so these start from templates for the pages Studio found. Add a model in ',
            h('a', { class: 'link', href: '/settings', 'data-nav': true }, 'Settings'),
            ' and Studio writes them from your README instead.'
          ),
    ];
  }

  // ── 1. Personas and user journeys: the draft, before it is saved ──────────
  const parse = (file) => {
    try {
      const data = JSON.parse(file.content);
      return data && typeof data === 'object' ? data : null;
    } catch {
      return null;
    }
  };
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const slugOf = (file) => file.path.slice(file.path.indexOf('/') + 1, -5);
  const filesIn = (folder) => S.files.filter((f) => f.path.startsWith(folder));

  function usageLine() {
    if (S.mode === 'template' || !S.usage) return 'Drafted from templates: no model was called.';
    const u = S.usage;
    const tokens = (u.input_tokens + u.output_tokens).toLocaleString('en-GB');
    const cost =
      u.cost_usd != null ? ', about $' + u.cost_usd.toFixed(u.cost_usd < 0.01 ? 4 : 2) : '';
    return (
      'Drafted with ' +
      u.model +
      ': ' +
      u.attempts +
      (u.attempts === 1 ? ' call, ' : ' calls (the first was not valid), ') +
      tokens +
      ' tokens' +
      cost +
      (u.researched ? ', with web research' : '') +
      '.'
    );
  }

  /** The draft in plain words: who the actor is, and each checklist as its sentences. */
  function draftSummary() {
    const actor = filesIn('actors/').map(parse).find(Boolean);
    const about = text(actor?.description);
    return [
      actor &&
        h(
          'p',
          { class: 'who' },
          'Your actor: ',
          h('strong', {}, text(actor.name)),
          about && '. ' + (/[.!?]$/.test(about) ? about : about + '.')
        ),
      ...filesIn('checklists/').map((file) => {
        const c = parse(file);
        return h(
          'section',
          { class: 'run-sheet' },
          h('header', {}, h('h3', { class: 'name' }, text(c?.name) || file.path)),
          c && Array.isArray(c.checks)
            ? h(
                'ul',
                { class: 'rows' },
                c.checks.map((k) =>
                  h(
                    'li',
                    {},
                    h('span', { class: 'box', 'aria-hidden': 'true' }),
                    h('span', {}, h('strong', {}, text(k?.description)))
                  )
                )
              )
            : h('p', { class: 'muted' }, 'Studio can’t read this file yet. Check its JSON.')
        );
      }),
    ].filter(Boolean);
  }

  // The summary follows an edit once its field is left. A press on a button is
  // what usually leaves it, and the summary sits above that button: redrawing it
  // between the press and the release would move the button from under the
  // pointer and lose the click. So while a pointer is down, the redraw waits.
  let summaryHost = null;
  let held = false;
  let stale = false;
  function showSummary() {
    if (!stale || held || !summaryHost) return;
    stale = false;
    summaryHost.replaceChildren(...draftSummary());
  }
  document.addEventListener('pointerdown', () => (held = true), true);
  for (const type of ['pointerup', 'pointercancel']) {
    document.addEventListener(
      type,
      () => {
        held = false;
        setTimeout(showSummary, 0);
      },
      true
    );
  }

  async function write() {
    S.writing = true;
    paint();
    const res = await send('POST', '/api/studio/setup/write', { files: S.files });
    S.writing = false;
    if (res.ok) {
      S.written = res.data.written;
      S.issues = [];
      await refresh();
      goTo(2);
      // The address was checked before the draft: look again before the run.
      return runProbe();
    }
    S.issues = res.data.issues || [
      { path: '', message: res.data.error || 'Studio couldn’t save the files. Try again.' },
    ];
    paint();
  }

  const fileHint = (path) =>
    path === 'aictors.json'
      ? 'Settings for this project.'
      : path === '.gitignore'
        ? 'Keeps the live view out of git.'
        : path.startsWith('actors/')
          ? 'Your first actor.'
          : 'A checklist.';

  function reviewStep() {
    const notice = noticeBox();
    stale = false;
    summaryHost = h('div', { class: 'draft-summary' }, draftSummary());
    const form = h(
      'form',
      {
        class: 'setup-form form',
        novalidate: true,
        onsubmit: (event) => {
          event.preventDefault();
          write();
        },
      },
      notice,
      h('p', {}, 'Here’s the draft. Nothing is saved yet.'),
      summaryHost,
      h('p', { class: 'muted' }, usageLine()),
      h(
        'p',
        {},
        'These ' + S.files.length + ' files go in ',
        h('code', {}, '.aictors/'),
        ' and nowhere else. Edit any of them here before you save.'
      ),
      S.files.map((file) => {
        const area = textarea(
          {
            name: file.path,
            spellcheck: 'false',
            wrap: 'off',
            rows: String(Math.min(14, file.content.split('\n').length + 1)),
            class: 'input mono',
            'data-focus-key': 'file:' + file.path,
            oninput: (e) => (file.content = e.target.value),
            onchange: () => {
              stale = true;
              showSummary();
            },
          },
          file.content
        );
        const wrap = field(file.path, area, {
          path: 'files.' + file.path,
          hint: fileHint(file.path),
        });
        wrap.classList.add('setup-file');
        const label = wrap.querySelector('label');
        label.className = 'path mono';
        // What the file is reads with its name, above the text and not under it.
        label.after(wrap.querySelector('.hint'));
        return wrap;
      }),
      h(
        'div',
        { class: 'form-actions' },
        h(
          'button',
          { type: 'submit', class: 'btn primary', disabled: S.writing, 'data-focus-key': 'save' },
          h('span', {}, S.writing ? 'Saving' : 'Save ' + S.files.length + ' files')
        ),
        secondary('Back', () => goTo(1, 'ask'), { disabled: S.writing, 'data-focus-key': 'back' })
      )
    );
    queueMicrotask(() => S.issues.length && showErrors(form, S.issues, notice));
    return form;
  }

  // ── 2. Watch your aictors perform ─────────────────────────────────────────
  async function startLocal() {
    S.runError = '';
    S.starting = true;
    paint();
    const res = await send('POST', '/api/studio/run', { checklist: S.checklist, where: 'local' });
    S.starting = false;
    if (!res.ok) {
      S.runError = res.data.error || 'The run didn’t start. Try again.';
      return paint();
    }
    S.finished = true;
    go('/runs/' + encodeURIComponent(res.data.run_id));
  }

  function runStep() {
    const checklists = filesIn('checklists/').map((file) => {
      const data = parse(file);
      const slug = slugOf(file);
      return {
        slug,
        name: text(data?.name) || slug,
        actor: text(data?.actor),
        url: text(data?.url),
      };
    });
    const slugs = checklists.map((c) => c.slug);
    S.checklist ||= slugs.includes('first-look') ? 'first-look' : slugs[0];
    const chosen = checklists.find((c) => c.slug === S.checklist) || checklists[0];
    const actors = filesIn('actors/');
    const actor = parse(actors.find((f) => slugOf(f) === chosen?.actor) || actors[0] || {});
    const connected = Boolean(connection());
    const written = S.written || [];
    return [
      h(
        'p',
        { class: 'saved' },
        h('span', { class: 'stamp' }, 'Saved'),
        h(
          'span',
          {},
          written.length + (written.length === 1 ? ' file in ' : ' files in '),
          h('code', {}, '.aictors/')
        )
      ),
      folded(
        'files',
        'See the files',
        false,
        h(
          'ul',
          { class: 'written' },
          written.map((p) => h('li', {}, h('code', {}, p)))
        )
      ),
      h(
        'p',
        {},
        (text(actor?.name) || 'Your actor') +
          ' opens ' +
          (chosen?.url || S.url.trim()) +
          ' in a Chrome window on this computer and works through ' +
          (chosen?.name || 'your checklist') +
          ', while you watch.'
      ),
      checklists.length > 1 &&
        field(
          'Start with',
          select(
            {
              name: 'checklist',
              'data-focus-key': 'checklist',
              onchange: (e) => {
                S.checklist = e.target.value;
                paint();
              },
            },
            checklists.map((c) => [c.slug, c.name]),
            S.checklist
          ),
          { path: 'checklist' }
        ),
      S.probe &&
        !S.probe.reachable &&
        h(
          'div',
          { class: 'form-actions' },
          probeLine(),
          ghost('Check again', runProbe, { disabled: S.probing, 'data-focus-key': 'probe' })
        ),
      S.runError && warning(S.runError),
      h(
        'div',
        { class: 'form-actions' },
        connected
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn primary lg',
                disabled: S.starting,
                'data-focus-key': 'start',
                onclick: startLocal,
              },
              icon('play'),
              h('span', {}, S.starting ? 'Starting' : 'Start the first run')
            )
          : // This link leaves the setup open, so the way back from Settings lands here.
            h(
              'a',
              { class: 'btn primary lg', href: '/settings', 'data-nav': true },
              h('span', {}, 'Add a model to run it here')
            ),
        h(
          'a',
          {
            class: 'btn ghost',
            href: '/checklists',
            'data-nav': true,
            onclick: () => (S.finished = true),
          },
          h('span', {}, 'Skip for now')
        )
      ),
      !connected &&
        h(
          'p',
          { class: 'muted' },
          'Studio needs an AI model to play the actor. With Claude Code you don’t need one: it plays the actor itself.'
        ),
      folded(
        'claude',
        'Using Claude Code?',
        !connected,
        h('p', { class: 'muted' }, 'Run it from Claude Code, in this folder:'),
        sd.cmd('/aictors:run ' + S.checklist),
        h(
          'p',
          { class: 'muted' },
          'Studio never edits CLAUDE.md or .claude/settings.local.json, because they steer your coding agent and may hold rules of your own. Add these yourself: the first tells Claude Code where your checklists are, the second stops it asking before every browser action. If the settings file already exists, merge this into it.'
        ),
        wiring(slugs).map((w) => snippet(w.path, w.text))
      ),
    ];
  }

  // ── The page ──────────────────────────────────────────────────────────────
  function build() {
    const d = S.detect;
    return [
      pageHeader({
        title: 'Find out where people get stuck in ' + d.name,
        description:
          'Three steps, a couple of minutes. Studio drafts your first actor and checklists, you check every file before it’s saved, then you watch the first run live.',
      }),
      h(
        'div',
        { class: 'setup' },
        h(
          'ol',
          { class: 'steps' },
          step(
            1,
            S.written ? S.written.length + ' files saved' : '',
            S.step === 1 ? (S.phase === 'review' ? reviewStep() : askStep()) : null
          ),
          step(2, '', S.step === 2 ? runStep() : null),
          step(3, '', null)
        ),
        S.step === 1 && !S.written && agentAside()
      ),
    ];
  }

  sd.renderSetup = async function renderSetup() {
    if (!S.detect) {
      S.detect = await getJson('/api/studio/setup/detect');
      S.url ||= S.detect.dev.url;
      host = h('div', {});
      paint();
      runProbe();
    } else if (!host.isConnected) {
      host = h('div', {});
      paint();
    }
    // A redraw of the page while the setup is showing keeps what is there: the
    // field being typed in is the same element, so its caret stays put.
    return host;
  };
})();
