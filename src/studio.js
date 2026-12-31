// Aictors Studio: the views `aictors studio` adds to the viewer
// (ui.html), served only by studio.ts. Editing actors and checklists, starting
// a run on the person's own connection, and settings.
//
// Every value from a file or a server reply is set as text through h(), never
// as markup, and only http(s) addresses become links. The page never sees a
// key: the server says only whether one is set and where from.

/* global window, document, history, location, CSS, requestAnimationFrame */

(() => {
  const sd = window.aictors;
  const { h, icon, pageHeader, emptyState, getJson, announce } = sd;

  Object.assign(sd.ICONS, {
    settings:
      '<path d="M10.25 5.48V3.17a9 9 0 0 1 3.5 0v2.31a6.75 6.75 0 0 1 1.62.67l1.64-1.63a9 9 0 0 1 2.47 2.47l-1.63 1.64a6.75 6.75 0 0 1 .67 1.62h2.31a9 9 0 0 1 0 3.5h-2.31a6.75 6.75 0 0 1-.67 1.62l1.63 1.64a9 9 0 0 1-2.47 2.47l-1.64-1.63a6.75 6.75 0 0 1-1.62.67v2.31a9 9 0 0 1-3.5 0v-2.31a6.75 6.75 0 0 1-1.62-.67l-1.64 1.63a9 9 0 0 1-2.47-2.47l1.63-1.64a6.75 6.75 0 0 1-.67-1.62H3.17a9 9 0 0 1 0-3.5h2.31a6.75 6.75 0 0 1 .67-1.62L4.52 6.99a9 9 0 0 1 2.47-2.47l1.64 1.63a6.75 6.75 0 0 1 1.62-.67z"/><circle cx="12" cy="12" r="2.75"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    pencil: '<path d="M4 20v-4L16 4l4 4L8 20z"/><path d="M13.5 6.5l4 4"/>',
    'arrow-up': '<path d="M12 20V4"/><path d="M6 10l6-6 6 6"/>',
    'arrow-down': '<path d="M12 4v16"/><path d="M6 14l6 6 6-6"/>',
    key: '<circle cx="7.5" cy="16.5" r="4.5"/><path d="M10.68 13.32L20 4"/><path d="M16.5 7.5l2.5 2.5"/><path d="M14 10l2 2"/>',
    trash:
      '<path d="M4 6h16"/><path d="M9 6V3h6v3"/><path d="M6 6v13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6"/><path d="M10 10v7"/><path d="M14 10v7"/>',
    coins: '<circle cx="9" cy="9" r="6"/><path d="M15 9a6 6 0 1 1-6 6"/>',
    play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
    sparkles:
      '<path d="M10 5q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8z"/><path d="M18 3v4"/><path d="M16 5h4"/>',
    // Where a run can happen, in the page's ink, as on aictors.app.
    window: '<path d="M3 5h18v14H3z"/><path d="M3 9h18"/>',
    terminal: '<path d="M3 5h18v14H3z"/><path d="m7 10 3 2.5L7 15M12.5 15H17"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    claude:
      '<path fill="currentColor" stroke="none" d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/>',
    mcp: '<path fill="currentColor" stroke="none" d="M13.85 0a4.16 4.16 0 0 0-2.95 1.217L1.456 10.66a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l9.442-9.442a2.49 2.49 0 0 1 3.541 0 2.49 2.49 0 0 1 0 3.541L8.59 12.97l-.1.1a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l.1-.098 7.03-7.034a2.49 2.49 0 0 1 3.542 0l.049.05a2.49 2.49 0 0 1 0 3.54l-8.54 8.54a1.96 1.96 0 0 0 0 2.755l1.753 1.753a.835.835 0 0 0 1.18 0 .835.835 0 0 0 0-1.18l-1.753-1.753a.266.266 0 0 1 0-.394l8.54-8.54a4.185 4.185 0 0 0 0-5.9l-.05-.05a4.16 4.16 0 0 0-2.95-1.218c-.2 0-.401.02-.6.048a4.17 4.17 0 0 0-1.17-3.552A4.16 4.16 0 0 0 13.85 0m0 3.333a.84.84 0 0 0-.59.245L6.275 10.56a4.186 4.186 0 0 0 0 5.902 4.186 4.186 0 0 0 5.902 0L19.16 9.48a.835.835 0 0 0 0-1.18.835.835 0 0 0-1.18 0l-6.985 6.984a2.49 2.49 0 0 1-3.54 0 2.49 2.49 0 0 1 0-3.54l6.983-6.985a.835.835 0 0 0 0-1.18.84.84 0 0 0-.59-.245"/>',
  });

  // ── Styles the forms need, on the viewer's tokens ─────────────────────────
  const style = document.createElement('style');
  style.textContent = `
    .form { display: grid; gap: 2.5rem; max-width: 42rem; }
    .form-section { display: grid; gap: 1.25rem; }
    .form-section > h2 { font: 500 1.125rem/1.4 var(--font-sans); letter-spacing: -0.02em; }
    .form-section > .section-note { margin-top: -0.5rem; }
    .fields { display: grid; gap: 1.25rem; }
    @media (min-width: 40rem) { .fields.two { grid-template-columns: 1fr 1fr; } }
    .field { display: grid; gap: 0.375rem; min-width: 0; align-content: start; }
    .field > label, .field > .label { font-size: 0.875rem; font-weight: 500; }
    .field .hint { font-size: 0.8125rem; color: var(--muted-foreground); }
    .field-error { font-size: 0.8125rem; color: var(--destructive); }
    .field-error:empty { display: none; }
    .input {
      width: 100%; min-width: 0; height: var(--control-md); padding: var(--space-1) var(--space-3);
      border: 1px solid var(--input); border-radius: var(--radius-md);
      background: var(--background); color: var(--foreground);
      font: 400 16px/1.4 var(--font-sans);
      transition: border-color var(--duration-quick) var(--ease-snap), box-shadow var(--duration-quick) var(--ease-snap);
    }
    @media (min-width: 48rem) { .input { font-size: 14px; } }
    textarea.input { height: auto; min-height: 5.5rem; padding-block: 0.5rem; resize: vertical; }
    select.input { padding-right: 2rem; }
    .input::placeholder { color: var(--muted-foreground); }
    .input:hover { border-color: var(--muted-foreground); }
    .input:focus-visible { outline-offset: 2px; border-color: var(--ring); }
    .input[aria-invalid='true'] { border-color: var(--destructive); }
    .input.mono { font-family: var(--font-mono); }
    .check-label { display: flex; gap: 0.5rem; align-items: flex-start; font-size: 0.875rem; }
    .check-label input { margin-top: 0.2rem; accent-color: var(--primary); }
    .check-field { display: grid; gap: 0.25rem; }
    .check-field .hint { padding-left: 1.75rem; font-size: 0.8125rem; color: var(--muted-foreground); }
    .form-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
    .form-actions .note { font-size: 0.8125rem; color: var(--muted-foreground); }
    .rows { display: grid; }
    .rows > .row-card { padding: 1.25rem 1rem; display: grid; gap: 1rem; }
    .rows > .row-card + .row-card { border-top: 1px solid var(--border); }
    .row-top { display: flex; gap: 0.5rem; align-items: center; justify-content: space-between; }
    .row-top .overline { margin: 0; }
    .row-tools { display: flex; gap: 0.25rem; }
    .row-fields { display: grid; gap: 0.75rem; }
    @media (min-width: 40rem) {
      .row-fields.check-row { grid-template-columns: 12rem 1fr; }
      .row-fields.check-row .wide { grid-column: 1 / -1; }
      .row-fields.knowledge-row { grid-template-columns: 10rem 1fr; }
      .row-fields.knowledge-row .wide { grid-column: 1 / -1; }
      .row-fields.rules { grid-template-columns: repeat(3, 1fr); }
    }
    .choice { display: grid; gap: 0.5rem; }
    .choice label {
      display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 0.75rem; align-items: start;
      padding: 1rem; border: 1px solid var(--border); background: var(--card); cursor: pointer;
      transition: background-color var(--duration-quick) var(--ease-snap);
    }
    .choice label:has(input:checked) { border-color: var(--input); background: var(--accent); box-shadow: inset 2px 0 0 var(--foreground); }
    /* Unavailable: the title goes quiet, and the hint that says how to get it back stays readable. */
    .choice label:has(input:disabled) { cursor: default; }
    .choice label:has(input:disabled) strong { color: var(--muted-foreground); }
    .choice input { margin-top: 0.2rem; accent-color: var(--primary); }
    .choice strong { display: inline-flex; align-items: center; gap: 0.5rem; font-weight: 500; }
    .choice .hint { grid-column: 2; font-size: 0.8125rem; color: var(--muted-foreground); }
    .usage { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; padding: 0.75rem 1rem; font-size: 0.8125rem; color: var(--muted-foreground); }
    .usage .fact { display: inline-flex; gap: 0.375rem; align-items: center; }
    .usage .mono { font-variant-numeric: tabular-nums; color: var(--foreground); }
    .presets { display: flex; flex-wrap: wrap; gap: 0.375rem; }
    .settings-card { padding: clamp(1rem, 3vw, 1.5rem); display: grid; gap: 1.25rem; }
    .agent-top { display: flex; flex-wrap: wrap; gap: 0.5rem 0.75rem; align-items: center; justify-content: space-between; }
    .agent-top strong, .agent-name { display: inline-flex; align-items: center; gap: 0.5rem; font-weight: 500; }
    .agent-list { display: grid; gap: 1rem; }
    .agent-block { display: grid; gap: 0.5rem; }
    .agent-block .label { font-size: 0.8125rem; color: var(--muted-foreground); }
    .handoff { display: grid; gap: 0.5rem; margin-top: 0.25rem; }
    .account-state { display: flex; flex-wrap: wrap; gap: 0.5rem 0.75rem; align-items: center; }
    .account-state strong { font-weight: 500; }
    .account-projects { display: grid; gap: 0.25rem; margin: 0; padding: 0; font-size: 0.875rem; overflow-wrap: anywhere; }
    .result-text { font-size: 0.8125rem; }
    .result-text.ok { color: var(--success-ink); }
    .result-text.bad { color: var(--destructive); }
  `;
  document.head.append(style);

  // ── Chrome ────────────────────────────────────────────────────────────────
  document.title = 'Aictors Studio';
  const nav = document.querySelector('.bar nav');
  nav.setAttribute('aria-label', 'Studio');
  nav.replaceChildren(
    ...[
      ['/', 'Runs'],
      ['/checklists', 'Checklists'],
      ['/actors', 'Actors'],
      ['/settings', 'Settings'],
    ].map(([href, label]) => h('a', { href, 'data-nav': true }, label))
  );
  document
    .querySelector('footer p')
    .replaceChildren(
      'Everything runs on your computer, one run at a time. Each run is saved as a file in .aictors/, next to your code. ',
      h('a', { href: 'https://github.com/turnout-labs/aictors#readme' }, 'Docs')
    );

  // ── Helpers ───────────────────────────────────────────────────────────────
  let status = null;
  async function refresh() {
    status = await getJson('/api/studio');
    return status;
  }

  function go(path) {
    history.pushState(null, '', path);
    window.scrollTo(0, 0);
    sd.render(true);
  }

  /** A write to the Studio's API. Resolves to {ok, status, data}. */
  async function send(method, url, body) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
    } catch {
      return {
        ok: false,
        status: 0,
        data: {
          error: 'Studio is not answering. Check that it is still running in your terminal.',
        },
      };
    }
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  let fieldSeq = 0;
  /** A labelled control with its hint and its error line, found by `path`. */
  function field(label, control, opts = {}) {
    const id = control.id || 'f' + ++fieldSeq;
    control.id = id;
    const errorId = id + '-error';
    const hintId = opts.hint ? id + '-hint' : null;
    control.setAttribute('aria-describedby', [hintId, errorId].filter(Boolean).join(' '));
    return h(
      'div',
      { class: 'field' + (opts.className ? ' ' + opts.className : ''), 'data-path': opts.path },
      h('label', { for: id }, label),
      control,
      opts.hint && h('p', { class: 'hint', id: hintId }, opts.hint),
      h('p', { class: 'field-error', id: errorId, role: 'alert' })
    );
  }
  const input = (attrs) => h('input', { class: 'input', type: 'text', ...attrs });
  const textarea = (attrs, value) => {
    const el = h('textarea', { class: 'input', ...attrs });
    el.value = value ?? '';
    return el;
  };
  function select(attrs, options, value) {
    const el = h(
      'select',
      { class: 'input', ...attrs },
      options.map(([v, label]) => h('option', { value: v }, label))
    );
    el.value = value ?? options[0][0];
    return el;
  }

  /**
   * Show the server's field errors beside their fields. An error on a path
   * with no field of its own lands on the nearest field above it, or in the
   * notice at the top of the form.
   */
  function showErrors(form, issues, notice) {
    for (const el of form.querySelectorAll('.field-error')) el.textContent = '';
    for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
    const loose = [];
    for (const issue of issues) {
      const parts = issue.path ? issue.path.split('.') : [];
      let target = null;
      for (let n = parts.length; n > 0 && !target; n--) {
        target = form.querySelector(
          '[data-path="' + CSS.escape(parts.slice(0, n).join('.')) + '"]'
        );
      }
      if (!target) {
        loose.push(issue.message);
        continue;
      }
      const line = target.querySelector('.field-error');
      line.textContent = line.textContent ? line.textContent + ' ' + issue.message : issue.message;
      target.querySelector('.input')?.setAttribute('aria-invalid', 'true');
    }
    notice.replaceChildren();
    notice.hidden = issues.length === 0;
    if (issues.length) {
      notice.append(
        icon('alert-triangle'),
        h(
          'div',
          {},
          h(
            'p',
            {},
            issues.length === 1
              ? 'One thing needs fixing. It’s marked below.'
              : issues.length + ' things need fixing. They’re marked below.'
          ),
          loose.map((m) => h('p', {}, m))
        )
      );
      const first = form.querySelector('[aria-invalid="true"]');
      (first || notice).focus?.();
      announce(
        issues.length === 1 ? 'One thing needs fixing' : issues.length + ' things need fixing'
      );
    }
  }
  const noticeBox = () => h('div', { class: 'notice warning', hidden: true, tabindex: '-1' });

  function pending(button, label) {
    button.disabled = true;
    const text = button.lastChild;
    const before = text.textContent;
    text.textContent = label;
    return () => {
      button.disabled = false;
      text.textContent = before;
    };
  }

  // ── Onboarding ────────────────────────────────────────────────────────────
  // The guided setup lives in studio-setup.js, served right after this file.
  const renderWelcome = () => sd.renderSetup();
  // The loop, in the site's words.
  const LOOP = [
    [
      'Personas and user journeys, created automatically',
      'Aictors looks at your product and drafts a persona and the journeys to try. Change anything you like, in plain sentences.',
    ],
    [
      'Watch your aictors perform',
      'Your actors use your product in a real browser, the way a first-time visitor or a busy manager would, while you watch.',
    ],
    // The site adds that a finding says what to change. A result here holds what
    // was tried, what was seen and a screenshot, so this line promises those.
    [
      'Know exactly what to fix',
      'Every finding comes with what they tried, what they saw and a screenshot to back it up.',
    ],
  ];
  const loopList = () =>
    h(
      'ol',
      { class: 'loop' },
      LOOP.map(([title, line], i) =>
        h(
          'li',
          {},
          h('span', { class: 'n', 'aria-hidden': 'true' }, String(i + 1)),
          h('h2', {}, title),
          h('p', {}, line)
        )
      )
    );
  sd.studio = {
    field,
    input,
    textarea,
    select,
    send,
    refresh,
    go,
    pending,
    showErrors,
    noticeBox,
    status: () => status,
    loop: LOOP,
  };

  // ── Lists ─────────────────────────────────────────────────────────────────
  // List and detail: rows are tabs and the detail is their one panel, as the site draws Studio.
  // Which row is open, by list. Editing or running one picks it, so the way back lands on it.
  const picked = {};
  let eased = false;
  const pickOf = (kind, entries) =>
    entries.some((e) => e.slug === picked[kind]) ? picked[kind] : entries[0].slug;
  const firstLine = (text) => {
    const line = String(text).split('\n')[0];
    return line.length > 160 ? line.slice(0, 159) + '…' : line;
  };
  const listed = (names) =>
    names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
  /** Why a file cannot be read, and where to mend it. */
  const fixIt = (error, folder, slug) =>
    String(error).replace(/[.\s]*$/, '.') +
    ' Fix it in .aictors/' +
    folder +
    '/' +
    slug +
    '.json, then come back.';

  function split(kind, label, entries, current, row, detail) {
    const slugs = entries.map((e) => e.slug);
    const at = slugs.indexOf(current);
    // A file can have any name, so the rows are numbered: an id holds no spaces.
    const tabId = (i) => kind + '-tab-' + i;
    const pick = (slug, focus) => {
      picked[kind] = slug;
      eased = true;
      const drawn = sd.render(false);
      if (focus) drawn.then(() => document.getElementById(tabId(slugs.indexOf(slug)))?.focus());
    };
    const list = h(
      'div',
      {
        class: 'split-list',
        role: 'tablist',
        'aria-label': label,
        'aria-orientation': 'vertical',
        onkeydown: (event) => {
          const to = {
            ArrowDown: at + 1,
            ArrowRight: at + 1,
            ArrowUp: at - 1,
            ArrowLeft: at - 1,
            Home: 0,
            End: slugs.length - 1,
          }[event.key];
          if (to === undefined) return;
          event.preventDefault();
          pick(slugs[(to + slugs.length) % slugs.length], true);
        },
      },
      entries.map((entry, i) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            id: tabId(i),
            'aria-selected': String(i === at),
            'aria-controls': kind + '-panel',
            tabindex: i === at ? '0' : '-1',
            'data-focus-key': kind + ':' + entry.slug,
            onclick: () => pick(entry.slug),
          },
          row(entry)
        )
      )
    );
    // Below 900px the list scrolls sideways: keep the chosen row in sight, without moving the page.
    requestAnimationFrame(() => {
      const on = list.querySelector('[aria-selected="true"]');
      if (on && list.scrollWidth > list.clientWidth) list.scrollLeft = on.offsetLeft - 16;
    });
    const panel = h(
      'div',
      {
        class: 'split-detail' + (eased ? ' animate-panel' : ''),
        role: 'tabpanel',
        id: kind + '-panel',
        'aria-labelledby': tabId(at),
      },
      detail(entries[at])
    );
    eased = false;
    return h('div', { class: 'split' }, list, panel);
  }

  /** A row and a detail for a file that does not parse. */
  const unreadableRow = (entry) =>
    h(
      'span',
      { class: 't' },
      h('strong', { class: 'mono' }, entry.slug),
      h('span', {}, 'Can’t be read')
    );
  const unreadableSheet = (entry, folder) =>
    h(
      'article',
      { class: 'run-sheet' },
      h('header', {}, h('h2', { class: 'name mono' }, entry.slug)),
      h(
        'div',
        { class: 'notice warning' },
        icon('alert-triangle'),
        h('p', {}, fixIt(entry.error, folder, entry.slug))
      )
    );

  async function renderChecklists() {
    const [{ checklists, actors }, runs] = await Promise.all([
      getJson('/api/definitions'),
      getJson('/api/runs'),
    ]);
    const description =
      'What should be true of your product, in plain sentences. An actor checks each one on every run.';
    if (checklists.length === 0) {
      const empty = emptyState(
        'checklist',
        'What should be true?',
        'Write down what you’d check yourself, in plain sentences. That’s your checklist.'
      );
      empty.firstChild.append(
        h(
          'a',
          { class: 'btn primary lg', href: '/checklists/new', 'data-nav': true },
          icon('plus'),
          h('span', {}, 'Write your first checklist')
        )
      );
      return [pageHeader({ title: 'Checklists', description }), empty];
    }
    const actorName = (slug) => actors.find((a) => a.slug === slug && a.data)?.data.name ?? slug;
    const lastOf = (slug) => runs.find((r) => !r.error && r.checklist === slug);
    const current = pickOf('checklists', checklists);
    const readable = checklists.some((c) => c.slug === current && c.data);
    const last = lastOf(current);
    // The one extra request: what each check got on the open checklist's last run.
    const reply =
      readable && last
        ? await getJson('/api/runs/' + encodeURIComponent(last.id)).catch(() => null)
        : null;
    const judgements = (reply && reply.run && reply.run.results) || [];
    const results = new Map(judgements.map((r) => [r.check, r]));

    const row = (entry) => {
      if (entry.error) return unreadableRow(entry);
      const ran = lastOf(entry.slug);
      return [
        h(
          'span',
          { class: 't' },
          h('strong', {}, entry.data.name),
          h('span', {}, actorName(entry.data.actor))
        ),
        ran && sd.stateBadge(ran, 'sm', true),
      ];
    };
    const detail = (entry) => {
      if (entry.error) return unreadableSheet(entry, 'checklists');
      const data = entry.data;
      const counts = { passed: 0, failed: 0, error: 0 };
      for (const r of judgements) if (r.status in counts) counts[r.status]++;
      const judged = counts.passed + counts.failed + counts.error;
      // The bar is as long as the checks that count, so one still to come (a run
      // going, or stopped early) leaves the track showing, as its row leaves a box.
      const scored = data.checks.filter(
        (c) => c.type !== 'informational' && results.get(c.key)?.status !== 'skipped'
      ).length;
      const href = '/checklists/' + encodeURIComponent(entry.slug);
      const when = last && sd.time(last.started_at, 'relative');
      return h(
        'article',
        { class: 'run-sheet' },
        h(
          'header',
          {},
          h('h2', { class: 'name' }, data.name),
          last && sd.stateBadge(last, 'lg', true)
        ),
        judged > 0 &&
          h(
            'div',
            { class: 'meter', 'aria-hidden': 'true' },
            Object.entries(counts).map(
              ([state, n]) =>
                n > 0 &&
                h('span', {
                  class: state,
                  style: 'width:' + (n / Math.max(judged, scored)) * 100 + '%',
                })
            )
          ),
        h(
          'p',
          { class: 'who' },
          actorName(data.actor) + ' on ' + data.url.replace(/^https?:\/\//, '')
        ),
        h('p', { class: 'lede' }, data.instructions),
        // In the checklist's own order: a later check can depend on an earlier one.
        h(
          'ul',
          { class: 'rows' },
          data.checks.map((check) => {
            const r = results.get(check.key);
            const [word, kind] = (r && sd.STAMP[r.status]) || [];
            return h(
              'li',
              {},
              word
                ? h('span', { class: 'stamp sm' + kind }, word)
                : h('span', { class: 'box', 'aria-hidden': 'true' }),
              h(
                'span',
                {},
                h('strong', {}, check.description),
                r && r.evidence && firstLine(r.evidence)
              )
            );
          })
        ),
        last
          ? h(
              'p',
              { class: 'muted ran' },
              when ? 'Last run ' : 'It has run',
              when,
              '. ',
              h(
                'a',
                { class: 'link', href: '/runs/' + encodeURIComponent(last.id), 'data-nav': true },
                'Open the run'
              )
            )
          : h('p', { class: 'muted ran' }, 'Not run yet.'),
        h(
          'div',
          { class: 'sheet-actions' },
          h(
            'a',
            { class: 'btn primary', href: href + '/run', 'data-nav': true },
            icon('play'),
            h('span', {}, 'Run checklist')
          ),
          h(
            'a',
            { class: 'btn outline', href, 'data-nav': true },
            icon('pencil'),
            h('span', {}, 'Edit')
          )
        )
      );
    };
    return [
      pageHeader({
        title: 'Checklists',
        description,
        // The page's one primary action is in the detail: run the open checklist.
        actions: h(
          'a',
          { class: 'btn outline', href: '/checklists/new', 'data-nav': true },
          icon('plus'),
          h('span', {}, 'New checklist')
        ),
      }),
      split('checklists', 'Checklists', checklists, current, row, detail),
    ];
  }

  async function renderActors() {
    const { actors, checklists } = await getJson('/api/definitions');
    const description =
      'AI personas who use your product the way a real person would. Give each one a role and a point of view.';
    if (actors.length === 0) {
      const empty = emptyState(
        'actor',
        'Who should try it?',
        'An actor is an AI persona with a role and a point of view, say a first-time visitor or a busy manager.'
      );
      empty.firstChild.append(
        h(
          'a',
          { class: 'btn primary lg', href: '/actors/new', 'data-nav': true },
          icon('plus'),
          h('span', {}, 'Add your first actor')
        )
      );
      return [pageHeader({ title: 'Actors', description }), empty];
    }
    const plays = (slug) => checklists.filter((c) => c.data && c.data.actor === slug);
    const row = (entry) => {
      if (entry.error) return unreadableRow(entry);
      const n = plays(entry.slug).length;
      return h(
        'span',
        { class: 't' },
        h('strong', {}, entry.data.name),
        h(
          'span',
          {},
          n === 0 ? 'Not in a checklist yet' : n === 1 ? '1 checklist' : n + ' checklists'
        )
      );
    };
    const fact = (term, ...value) => h('div', {}, h('dt', {}, term), h('dd', {}, value));
    const detail = (entry) => {
      if (entry.error) return unreadableSheet(entry, 'actors');
      const data = entry.data;
      const names = plays(entry.slug).map((c) => c.data.name);
      return h(
        'article',
        { class: 'run-sheet' },
        h('header', {}, h('h2', { class: 'name' }, data.name)),
        h(
          'p',
          { class: 'who' },
          names.length ? 'Plays ' + listed(names) : 'Not in a checklist yet'
        ),
        data.description && h('p', { class: 'lede' }, data.description),
        h(
          'dl',
          { class: 'brief' },
          data.system_prompt && fact('How they behave', data.system_prompt),
          data.knowledge.length > 0 &&
            fact('What they know', data.knowledge.map((k) => k.title).join(', ')),
          data.persist_login && fact('Between runs', 'Stays signed in'),
          fact('File', h('code', {}, '.aictors/actors/' + entry.slug + '.json'))
        ),
        h(
          'div',
          { class: 'sheet-actions' },
          h(
            'a',
            {
              class: 'btn outline',
              href: '/actors/' + encodeURIComponent(entry.slug),
              'data-nav': true,
            },
            icon('pencil'),
            h('span', {}, 'Edit')
          )
        )
      );
    };
    return [
      pageHeader({
        title: 'Actors',
        description,
        actions: h(
          'a',
          { class: 'btn primary', href: '/actors/new', 'data-nav': true },
          icon('plus'),
          h('span', {}, 'New actor')
        ),
      }),
      split('actors', 'Actors', actors, pickOf('actors', actors), row, detail),
    ];
  }

  // ── Editors ───────────────────────────────────────────────────────────────
  const slugify = (text) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);

  /** A list of rows, each a set of inputs, that can be added to, moved and removed. */
  function rowEditor({ items, blank, build, label, addLabel, path }) {
    const list = h('div', { class: 'rows' });
    const rows = items.map((item) => ({ item }));
    function draw() {
      list.replaceChildren(
        ...rows.map((row, i) => {
          row.read = null;
          const { node, read } = build(row.item, i);
          row.read = read;
          const tool = (mark, text, onclick, disabled) =>
            h(
              'button',
              {
                type: 'button',
                class: 'btn ghost icon-only',
                'aria-label': text + ' ' + (i + 1),
                title: text,
                disabled,
                onclick,
              },
              icon(mark)
            );
          return h(
            'div',
            { class: 'row-card', 'data-path': path + '.' + i },
            h(
              'div',
              { class: 'row-top' },
              h('p', { class: 'overline' }, label + ' ' + (i + 1)),
              h(
                'div',
                { class: 'row-tools' },
                tool('arrow-up', 'Move up', () => move(i, -1), i === 0),
                tool('arrow-down', 'Move down', () => move(i, 1), i === rows.length - 1),
                tool('trash', 'Remove', () => {
                  collect();
                  rows.splice(i, 1);
                  draw();
                })
              )
            ),
            node
          );
        })
      );
    }
    function collect() {
      for (const row of rows) row.item = row.read();
    }
    function move(i, by) {
      collect();
      const [row] = rows.splice(i, 1);
      rows.splice(i + by, 0, row);
      draw();
    }
    draw();
    const add = h(
      'button',
      {
        type: 'button',
        class: 'btn outline',
        onclick: () => {
          collect();
          rows.push({ item: blank() });
          draw();
          list.lastChild?.querySelector('.input')?.focus();
        },
      },
      icon('plus'),
      h('span', {}, addLabel)
    );
    return {
      node: h(
        'div',
        { class: 'card', 'data-path': path },
        list,
        h(
          'div',
          {
            style:
              'padding: 1rem; border-top: 1px solid color-mix(in oklch, var(--border) 60%, transparent)',
          },
          add,
          h('p', { class: 'field-error', role: 'alert' })
        )
      ),
      values: () => {
        collect();
        return rows.map((r) => r.item);
      },
      replace: (next) => {
        rows.splice(0, rows.length, ...next.map((item) => ({ item })));
        draw();
      },
    };
  }

  const number = (value) => (value === '' || value == null ? undefined : Number(value));
  /** Drop empty strings and undefined, so an untouched optional field stays out of the file. */
  const tidy = (object) =>
    Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined && v !== ''));

  async function renderChecklistEditor(slug) {
    const isNew = slug === 'new';
    const [{ checklists, actors }] = await Promise.all([getJson('/api/definitions')]);
    const entry = checklists.find((c) => c.slug === slug);
    if (!isNew && !entry)
      return [
        pageHeader({
          back: { href: '/checklists', label: 'Checklists' },
          title: 'There’s no checklist called ' + slug,
          description:
            'It may have been renamed or deleted. Go back to Checklists to see what’s there.',
        }),
      ];
    if (entry && entry.error) {
      return [
        pageHeader({
          back: { href: '/checklists', label: 'Checklists', trail: slug },
          title: slug,
        }),
        h(
          'div',
          { class: 'notice warning' },
          icon('alert-triangle'),
          h('p', {}, fixIt(entry.error, 'checklists', slug))
        ),
      ];
    }
    if (entry) picked.checklists = slug;
    const data = entry ? entry.data : { checks: [] };
    const notice = noticeBox();
    const name = input({ name: 'name', value: data.name ?? '', maxlength: 200 });
    const slugInput =
      isNew &&
      input({
        name: 'slug',
        class: 'input mono',
        placeholder: 'guest-checkout',
        spellcheck: 'false',
      });
    if (slugInput)
      name.addEventListener(
        'input',
        () => !slugInput.dataset.touched && (slugInput.value = slugify(name.value))
      );
    if (slugInput) slugInput.addEventListener('input', () => (slugInput.dataset.touched = '1'));
    const actor = select(
      { name: 'actor' },
      actors
        .filter((a) => a.data)
        .map((a) => [a.slug, a.data.name + ' (' + a.slug + ')'])
        .concat(actors.length ? [] : [['', 'No actors yet']]),
      data.actor
    );
    const url = input({
      name: 'url',
      type: 'url',
      value: data.url ?? '',
      placeholder: 'http://localhost:3000',
    });
    const instructions = textarea(
      {
        name: 'instructions',
        rows: 3,
        placeholder: 'Buy the cheapest mug as a guest. Stop at the payment step.',
      },
      data.instructions
    );

    const checks = rowEditor({
      items: data.checks.length ? data.checks : [{}],
      blank: () => ({}),
      label: 'Check',
      addLabel: 'Add a check',
      path: 'checks',
      build: (check, i) => {
        const p = 'checks.' + i + '.';
        const description = textarea(
          { rows: 2, placeholder: 'Shipping cost is shown before payment' },
          check.description
        );
        const key = input({
          class: 'input mono',
          value: check.key ?? '',
          placeholder: 'shipping-early',
          spellcheck: 'false',
        });
        description.addEventListener(
          'input',
          () =>
            !key.dataset.touched &&
            !check.key &&
            (key.value = slugify(description.value).slice(0, 40))
        );
        key.addEventListener('input', () => (key.dataset.touched = '1'));
        const type = select(
          {},
          [
            ['pass_fail', 'Pass or fail'],
            ['weighted', 'Scored, with a weight'],
            ['informational', 'Note only, not scored'],
          ],
          check.type
        );
        const weight = input({
          type: 'number',
          step: '1',
          value: check.weight ?? '',
          placeholder: '1',
        });
        const weightField = field('Weight', weight, {
          path: p + 'weight',
          hint: 'How many points it’s worth. A negative number takes points away.',
        });
        const syncWeight = () => (weightField.hidden = type.value !== 'weighted');
        type.addEventListener('change', syncWeight);
        syncWeight();
        const condition = select(
          {},
          [
            ['always', 'Always'],
            ['if_previous_passed', 'If the check before passed'],
            ['if_previous_failed', 'If the check before failed'],
          ],
          check.run_condition
        );
        const onFailure = select(
          {},
          [
            ['continue', 'Carry on'],
            ['stop', 'Stop the run'],
          ],
          check.on_failure
        );
        return {
          node: h(
            'div',
            { class: 'row-fields check-row' },
            field('Short name', key, {
              path: p + 'key',
              hint: 'Runs are compared by this name, so keep it the same once you’ve run it.',
            }),
            field('What should be true', description, { path: p + 'description' }),
            h(
              'div',
              { class: 'row-fields rules wide' },
              field('How it counts', type, { path: p + 'type' }),
              field('When it runs', condition, { path: p + 'run_condition' }),
              field('If it fails', onFailure, { path: p + 'on_failure' })
            ),
            h('div', { class: 'wide' }, weightField)
          ),
          read: () =>
            tidy({
              ...check,
              key: key.value.trim(),
              description: description.value.trim(),
              type: type.value === 'pass_fail' && !check.type ? undefined : type.value,
              weight: type.value === 'weighted' ? number(weight.value) : undefined,
              run_condition:
                condition.value === 'always' && !check.run_condition ? undefined : condition.value,
              on_failure:
                onFailure.value === 'continue' && !check.on_failure ? undefined : onFailure.value,
            }),
        };
      },
    });

    const threshold = input({
      type: 'number',
      min: 0,
      step: '1',
      value: data.pass_threshold ?? '',
      placeholder: '100',
    });
    const scoreType = select(
      {},
      [
        ['percent', 'Percent'],
        ['points', 'Points'],
      ],
      data.score_type
    );
    const preset = select(
      {},
      [
        ['', 'Desktop (default)'],
        ['tablet', 'Tablet'],
        ['mobile', 'Phone'],
      ],
      data.browser_config?.preset ?? ''
    );

    const save = h(
      'button',
      { type: 'submit', class: 'btn primary' },
      h('span', {}, 'Save checklist')
    );
    const saved = h('span', { class: 'note', role: 'status' });
    const form = h(
      'form',
      {
        class: 'form',
        novalidate: true,
        onsubmit: async (event) => {
          event.preventDefault();
          const browser = { ...(data.browser_config || {}) };
          if (preset.value) browser.preset = preset.value;
          else delete browser.preset;
          const body = tidy({
            ...data,
            name: name.value.trim(),
            actor: actor.value,
            url: url.value.trim(),
            instructions: instructions.value.trim(),
            checks: checks.values(),
            pass_threshold: number(threshold.value),
            score_type:
              scoreType.value === 'percent' && !data.score_type ? undefined : scoreType.value,
            browser_config: Object.keys(browser).length ? browser : undefined,
          });
          const target = isNew ? slugInput.value.trim() : slug;
          const done = pending(save, 'Saving');
          const res = await send(
            'PUT',
            '/api/studio/checklists/' + encodeURIComponent(target || '-'),
            { data: body, create: isNew }
          );
          done();
          if (!res.ok)
            return showErrors(
              form,
              res.data.issues || [{ path: '', message: res.data.error }],
              notice
            );
          showErrors(form, [], notice);
          if (isNew) return go('/checklists/' + encodeURIComponent(res.data.slug));
          saved.textContent = 'Saved to .aictors/checklists/' + slug + '.json';
          announce('Saved');
        },
      },
      notice,
      h(
        'section',
        { class: 'form-section' },
        h('h2', {}, 'What the actor does'),
        h(
          'div',
          { class: 'fields two' },
          field('Name', name, { path: 'name' }),
          slugInput &&
            field('File name', slugInput, {
              path: 'slug',
              hint: 'Lowercase letters, digits and hyphens. It’s the name you run it by.',
            })
        ),
        h(
          'div',
          { class: 'fields two' },
          field('Actor', actor, { path: 'actor' }),
          field('Start at', url, {
            path: 'url',
            hint: 'The first page the actor opens. If aictors.json sets a local address, runs on this computer start there instead.',
          })
        ),
        field('Instructions', instructions, {
          path: 'instructions',
          hint: 'Where to go, what to do and any test data to use.',
        })
      ),
      h(
        'section',
        { class: 'form-section' },
        h('h2', {}, 'Checks'),
        h(
          'p',
          { class: 'section-note' },
          'Plain statements that should be true. The actor judges each one in this order and says what it saw.'
        ),
        checks.node
      ),
      h(
        'section',
        { class: 'form-section' },
        h('h2', {}, 'Scoring and browser'),
        h(
          'div',
          { class: 'fields two' },
          field('Score needed to pass', threshold, {
            path: 'pass_threshold',
            hint: 'Only for checks with a weight. Leave it empty and a run passes only with every point.',
          }),
          field('Show the score as', scoreType, { path: 'score_type' })
        ),
        field('Screen size', preset, { path: 'browser_config' })
      ),
      h(
        'div',
        { class: 'form-actions' },
        save,
        !isNew &&
          h(
            'a',
            {
              class: 'btn outline',
              href: '/checklists/' + encodeURIComponent(slug) + '/run',
              'data-nav': true,
            },
            icon('play'),
            h('span', {}, 'Run checklist')
          ),
        saved
      )
    );
    return [
      pageHeader({
        back: { href: '/checklists', label: 'Checklists', trail: isNew ? null : slug },
        title: isNew ? 'New checklist' : data.name,
        description: isNew
          ? 'Write down what you’d check yourself, in plain sentences. It’s saved as a file in your project.'
          : null,
      }),
      form,
    ];
  }

  /**
   * Common personas to start a new actor from. Each fills in the form, and
   * nothing is saved until the person saves it. Named by role, like any actor.
   */
  const PERSONAS = [
    {
      name: 'First-time visitor',
      description:
        'Has never used the product, arrives cold and decides within a minute whether it is worth their time. Comfortable online, but skims rather than reads.',
      system_prompt:
        'Go only by what the page tells you. If it is not clear what to do next, say so rather than working it out.',
    },
    {
      name: 'Comparison shopper',
      description:
        'Has two or three alternatives open in other tabs and wants the best value. Looks for the full price, what is included and how to cancel or return, and distrusts anything vague.',
      system_prompt:
        'Look for the total cost and the terms before you commit to a step. Note any cost that appears late.',
      knowledge: [
        {
          kind: 'expertise',
          title: 'What they compare',
          content:
            'Total price including delivery, tax and fees; what each option includes; the cancellation or returns policy; reviews from other customers.',
        },
      ],
    },
    {
      name: 'Returning customer',
      description:
        'Already has an account and has used the product a few times. Comes back to do one familiar task and expects it to be where it was last time.',
      system_prompt: 'Sign in with the test account you know about, and go straight to the task.',
      knowledge: [
        {
          kind: 'account',
          title: 'Test account',
          content:
            'Use a test account, such as an address like studio-test@example.com, and never real credentials or a real card. This file is committed.',
        },
      ],
    },
    {
      name: 'Busy manager',
      description:
        'Fits this in between meetings and is easily interrupted. Wants the answer or the finished task in as few steps as possible, and leaves anything that looks like it will take a while.',
      system_prompt:
        'Take the most obvious route and do not explore. Note every step that feels unnecessary.',
    },
    {
      name: 'Cautious beginner',
      description:
        'Not confident with technology and worried about doing something wrong. Reads everything before clicking, does not know jargon or unlabelled icons, and looks for help when unsure.',
      system_prompt:
        'Do not use shortcuts or guess what an icon means. Note any word, icon or message this person would not understand.',
    },
    {
      name: 'Keyboard-only user',
      description:
        'Cannot use a mouse and moves through every page with the keyboard. Experienced online, and quick to notice when focus is lost or a control cannot be reached.',
      system_prompt:
        'Use only the keyboard: never click. If you cannot reach or operate something that way, treat it as unavailable.',
      knowledge: [
        {
          kind: 'process',
          title: 'Getting around by keyboard',
          content:
            'Tab and Shift+Tab move between controls, Enter follows links and presses buttons, Space presses buttons and ticks checkboxes, the arrow keys move within menus and radio buttons, and Escape closes dialogs.',
        },
      ],
    },
  ];

  async function renderActorEditor(slug) {
    const isNew = slug === 'new';
    const { actors } = await getJson('/api/definitions');
    const entry = actors.find((a) => a.slug === slug);
    if (!isNew && !entry)
      return [
        pageHeader({
          back: { href: '/actors', label: 'Actors' },
          title: 'There’s no actor called ' + slug,
          description: 'It may have been renamed or deleted. Go back to Actors to see who’s there.',
        }),
      ];
    if (entry && entry.error) {
      return [
        pageHeader({ back: { href: '/actors', label: 'Actors', trail: slug }, title: slug }),
        h(
          'div',
          { class: 'notice warning' },
          icon('alert-triangle'),
          h('p', {}, fixIt(entry.error, 'actors', slug))
        ),
      ];
    }
    if (entry) picked.actors = slug;
    const data = entry ? entry.data : { knowledge: [] };
    const notice = noticeBox();
    const name = input({ value: data.name ?? '', placeholder: 'First-time shopper' });
    const slugInput =
      isNew &&
      input({ class: 'input mono', placeholder: 'first-time-shopper', spellcheck: 'false' });
    if (slugInput)
      name.addEventListener(
        'input',
        () => !slugInput.dataset.touched && (slugInput.value = slugify(name.value))
      );
    if (slugInput) slugInput.addEventListener('input', () => (slugInput.dataset.touched = '1'));
    const description = textarea(
      { rows: 2, placeholder: 'Price-sensitive, on a phone, new to the site' },
      data.description
    );
    const prompt = textarea({ rows: 3, maxlength: 1000 }, data.system_prompt);
    const persist = h('input', {
      type: 'checkbox',
      id: 'persist-login',
      'aria-describedby': 'persist-login-hint',
    });
    persist.checked = Boolean(data.persist_login);
    const knowledge = rowEditor({
      items: data.knowledge,
      blank: () => ({ kind: 'reference' }),
      label: 'Knowledge',
      addLabel: 'Add knowledge',
      path: 'knowledge',
      build: (k, i) => {
        const p = 'knowledge.' + i + '.';
        const kind = select(
          {},
          [
            ['reference', 'Reference'],
            ['account', 'Test account'],
            ['process', 'Process'],
            ['expertise', 'Expertise'],
          ],
          k.kind
        );
        const title = input({ value: k.title ?? '', maxlength: 120 });
        const content = textarea({ rows: 3, maxlength: 8000 }, k.content);
        return {
          node: h(
            'div',
            { class: 'row-fields knowledge-row' },
            field('Kind', kind, { path: p + 'kind' }),
            field('Title', title, { path: p + 'title' }),
            field('Details', content, {
              path: p + 'content',
              className: 'wide',
              hint: 'Use a test account, never a real password. This file is saved in your project.',
            })
          ),
          read: () => ({
            kind: kind.value,
            title: title.value.trim(),
            content: content.value.trim(),
          }),
        };
      },
    });
    // A persona fills in only what is empty or still as the last persona left
    // it, so choosing one never discards what the person wrote.
    let filled = { name: '', description: '', system_prompt: '', knowledge: '[]' };
    function startFrom(persona) {
      const next = {
        name: persona.name,
        description: persona.description,
        system_prompt: persona.system_prompt,
        knowledge: JSON.stringify(persona.knowledge ?? []),
      };
      let kept = false;
      const fill = (key, current, set) => {
        if (current === filled[key]) set();
        else kept = true;
      };
      fill('name', name.value, () => {
        name.value = next.name;
        if (!slugInput.dataset.touched) slugInput.value = slugify(next.name);
      });
      fill('description', description.value, () => (description.value = next.description));
      fill('system_prompt', prompt.value, () => (prompt.value = next.system_prompt));
      fill('knowledge', JSON.stringify(knowledge.values()), () =>
        knowledge.replace(persona.knowledge ?? [])
      );
      filled = next;
      announce('Filled in from ' + persona.name + (kept ? '. Your own changes were kept' : ''));
    }
    // One already in the project would only clash with its own file.
    const personas = isNew
      ? PERSONAS.filter((p) => !actors.some((a) => a.slug === slugify(p.name)))
      : [];
    const personaRow =
      personas.length > 0 &&
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'label', id: 'personas-label' }, 'Start from a common persona'),
        h(
          'div',
          {
            class: 'presets',
            role: 'group',
            'aria-labelledby': 'personas-label',
            'aria-describedby': 'personas-hint',
          },
          personas.map((p) =>
            h(
              'button',
              { type: 'button', class: 'btn outline', onclick: () => startFrom(p) },
              p.name
            )
          )
        ),
        h(
          'p',
          { class: 'hint', id: 'personas-hint' },
          'Fills in the form for you to edit. Anything you’ve written stays as it is.'
        )
      );
    const save = h('button', { type: 'submit', class: 'btn primary' }, h('span', {}, 'Save actor'));
    const saved = h('span', { class: 'note', role: 'status' });
    const form = h(
      'form',
      {
        class: 'form',
        novalidate: true,
        onsubmit: async (event) => {
          event.preventDefault();
          const body = tidy({
            ...data,
            name: name.value.trim(),
            description: description.value.trim() || undefined,
            system_prompt: prompt.value.trim() || undefined,
            knowledge: knowledge.values(),
            persist_login: persist.checked,
          });
          const target = isNew ? slugInput.value.trim() : slug;
          const done = pending(save, 'Saving');
          const res = await send('PUT', '/api/studio/actors/' + encodeURIComponent(target || '-'), {
            data: body,
            create: isNew,
          });
          done();
          if (!res.ok)
            return showErrors(
              form,
              res.data.issues || [{ path: '', message: res.data.error }],
              notice
            );
          showErrors(form, [], notice);
          if (isNew) return go('/actors/' + encodeURIComponent(res.data.slug));
          saved.textContent = 'Saved to .aictors/actors/' + slug + '.json';
          announce('Saved');
        },
      },
      notice,
      h(
        'section',
        { class: 'form-section' },
        h('h2', {}, 'Who they are'),
        personaRow,
        h(
          'div',
          { class: 'fields two' },
          field('Name', name, {
            path: 'name',
            hint: 'A role, such as “Busy manager”, not a person’s name.',
          }),
          slugInput &&
            field('File name', slugInput, {
              path: 'slug',
              hint: 'Lowercase letters, digits and hyphens.',
            })
        ),
        field('Description', description, {
          path: 'description',
          hint: 'Background, goals and how comfortable they are with technology.',
        }),
        field('How they behave', prompt, {
          path: 'system_prompt',
          hint: 'Anything else the actor should keep in mind, up to 1,000 characters. You can leave it empty.',
        }),
        h(
          'div',
          { class: 'check-field' },
          h(
            'label',
            { class: 'check-label', for: 'persist-login' },
            persist,
            h('span', {}, 'Keep this actor signed in between runs')
          ),
          h(
            'p',
            { class: 'hint', id: 'persist-login-hint' },
            'Its browser profile is kept on this computer, in ~/.aictors/profiles/.'
          )
        )
      ),
      h('section', { class: 'form-section' }, h('h2', {}, 'What they know'), knowledge.node),
      h('div', { class: 'form-actions' }, save, saved)
    );
    return [
      pageHeader({
        back: { href: '/actors', label: 'Actors', trail: isNew ? null : slug },
        title: isNew ? 'New actor' : data.name,
      }),
      form,
    ];
  }

  // ── Run ───────────────────────────────────────────────────────────────────
  async function startRun(checklist, where, resume, button) {
    const done = button && pending(button, 'Starting');
    const res = await send('POST', '/api/studio/run', { checklist, where, resume });
    done?.();
    if (res.ok) {
      await refresh();
      go('/runs/' + encodeURIComponent(res.data.run_id));
      return null;
    }
    return res.data.error || 'The run didn’t start. Try again.';
  }

  async function renderRunPicker(slug) {
    await refresh();
    const { checklists, actors } = await getJson('/api/definitions');
    const entry = checklists.find((c) => c.slug === slug && c.data);
    if (!entry)
      return [
        pageHeader({
          back: { href: '/checklists', label: 'Checklists' },
          title: 'There’s no checklist called ' + slug,
          description:
            'It may have been renamed or deleted. Go back to Checklists to see what’s there.',
        }),
      ];
    picked.checklists = slug;
    const actorName =
      actors.find((a) => a.slug === entry.data.actor && a.data)?.data.name ?? entry.data.actor;
    const count = entry.data.checks.length;
    const c = status.connection;
    const { agents } = await getJson('/api/studio/agents').catch(() => ({ agents: [] }));
    const agentHint = (kind, name) =>
      agents.some((a) => a.kind === kind)
        ? 'Connected. Paste the prompt into ' + name + ' and it plays the actor itself.'
        : 'Not connected yet. Connect it in Settings, under Coding agents, then paste the prompt into ' +
          name +
          '.';
    const local = c.configured && !(c.key === 'none' && c.provider === 'anthropic');
    const option = (value, title, hint, enabled, mark) =>
      h(
        'label',
        {},
        h('input', { type: 'radio', name: 'where', value, disabled: !enabled }),
        h('strong', {}, icon(mark), title),
        h('span', { class: 'hint' }, hint)
      );
    const choice = h(
      'div',
      { class: 'choice', role: 'radiogroup', 'aria-label': 'Who plays the actor' },
      option(
        'local',
        'Here, with your model',
        local
          ? 'A Chrome window opens on this computer and ' +
              c.model +
              ' plays the actor. It can reach localhost.'
          : 'Studio needs a model to play the actor. Add one in Settings, under Model.',
        local,
        'window'
      ),
      option(
        'claude-code',
        'In Claude Code',
        agentHint('claude-code', 'Claude Code'),
        true,
        'claude'
      ),
      option('codex', 'In Codex', agentHint('codex', 'Codex'), true, 'terminal')
    );
    const first = choice.querySelector('input:not(:disabled)');
    if (first) first.checked = true;
    const error = h('p', { class: 'result-text bad', role: 'alert' });
    const start = h(
      'button',
      { type: 'submit', class: 'btn primary', disabled: !first },
      icon('play'),
      h('span', {}, 'Start run')
    );
    // Choosing an agent shows the prompt to paste; the run opens when it appears.
    const handoff = h('div', { class: 'handoff', hidden: true });
    const label = start.lastChild;
    let waiting = null;
    const here = location.pathname;
    const stopWaiting = () => {
      clearInterval(waiting);
      waiting = null;
    };
    const sync = () => {
      const where = choice.querySelector('input:checked')?.value;
      const agent = where === 'claude-code' || where === 'codex';
      stopWaiting();
      clearTimeout(start.resetLabel);
      delete label.dataset.label;
      label.textContent = agent ? 'Copy the prompt' : 'Start run';
      start.firstChild.replaceWith(icon(agent ? 'copy' : 'play'));
      handoff.hidden = !agent;
      if (!agent) return;
      const prompt = agentPrompt(where, slug);
      handoff.replaceChildren(
        h(
          'span',
          { class: 'hint' },
          'Paste this into ' + (where === 'codex' ? 'Codex' : 'Claude Code') + ':'
        ),
        h('div', { class: 'code plain' }, h('pre', {}, prompt))
      );
    };
    choice.addEventListener('change', sync);
    sync();
    const waitFor = async (where) => {
      const known = new Set((await getJson('/api/runs')).map((r) => r.id));
      const since = Date.now();
      const note = h(
        'p',
        { class: 'result-text', role: 'status' },
        'Now paste it into ' +
          (where === 'codex' ? 'Codex' : 'Claude Code') +
          '. The run opens here as soon as it starts.'
      );
      handoff.append(note);
      waiting = setInterval(async () => {
        // A redraw may replace this form; the wait is over only when the person leaves.
        if (location.pathname !== here) return stopWaiting();
        const runs = await getJson('/api/runs').catch(() => []);
        const found = runs.find(
          (r) =>
            r.checklist === slug &&
            !known.has(r.id) &&
            r.runner.kind === 'local' &&
            r.runner.client &&
            Date.parse(r.started_at) >= since - 5000
        );
        if (!found) return;
        stopWaiting();
        go('/runs/' + encodeURIComponent(found.id));
      }, 1500);
    };
    const form = h(
      'form',
      {
        class: 'form',
        onsubmit: async (event) => {
          event.preventDefault();
          const where = choice.querySelector('input:checked')?.value;
          if (!where) return;
          if (where === 'claude-code' || where === 'codex') {
            const prompt = agentPrompt(where, slug);
            await sd.copy(prompt, start);
            if (!waiting) await waitFor(where);
            return;
          }
          error.textContent = (await startRun(slug, where, false, start)) || '';
        },
      },
      choice,
      handoff,
      h(
        'div',
        { class: 'form-actions' },
        start,
        !first &&
          h(
            'a',
            { class: 'btn outline', href: '/settings', 'data-nav': true },
            icon('settings'),
            h('span', {}, 'Settings')
          )
      ),
      error
    );
    return [
      pageHeader({
        back: { href: '/checklists/' + encodeURIComponent(slug), label: entry.data.name },
        title: 'Run ' + entry.data.name,
        description:
          actorName +
          ' works through ' +
          count +
          (count === 1 ? ' check' : ' checks') +
          ', starting at ' +
          entry.data.url +
          '.',
      }),
      form,
    ];
  }

  /** On a run's page: what a Studio run has used so far, from the server. */
  function usageLine(run) {
    const job = status && status.jobs.find((j) => j.run_id === run.id);
    const usage = (job && job.usage) || run.runner.usage;
    if (!usage || !run.runner.model) return null;
    const tokens = usage.input_tokens + usage.output_tokens;
    return h(
      'section',
      { class: 'card usage', id: 'usage', 'aria-label': 'Model use' },
      h(
        'span',
        { class: 'fact' },
        icon('sparkles'),
        h('span', { class: 'mono' }, run.runner.model.id)
      ),
      h(
        'span',
        { class: 'fact' },
        h('span', { class: 'mono' }, String(usage.steps)),
        ' model calls'
      ),
      h(
        'span',
        { class: 'fact' },
        h('span', { class: 'mono' }, tokens.toLocaleString()),
        ' tokens'
      ),
      usage.cost_usd != null &&
        h(
          'span',
          { class: 'fact' },
          icon('coins'),
          'about ',
          h('span', { class: 'mono' }, '$' + usage.cost_usd.toFixed(2))
        ),
      job &&
        job.usage &&
        h('span', { class: 'fact' }, 'stops at ' + status.limits.maxSteps + ' calls')
    );
  }
  sd.runExtras = usageLine;

  // A finished run's one primary action is running it again, here.
  sd.runActions = (run, running, resumable) => {
    if (running) return null;
    const error = h('span', { class: 'stop-error', role: 'alert' });
    const again = h(
      'button',
      {
        type: 'button',
        class: 'btn primary',
        'data-focus-key': 'again',
        onclick: async (event) => {
          error.textContent =
            (await startRun(
              run.checklist,
              'local',
              resumable && run.runner.kind === 'local',
              event.currentTarget
            )) || '';
        },
      },
      icon('play'),
      h(
        'span',
        {},
        resumable && run.runner.kind === 'local' ? 'Pick up where it stopped' : 'Run again'
      )
    );
    return [again, error].filter(Boolean);
  };

  // While a run is going, the usage line follows it without redrawing the page.
  setInterval(async () => {
    if (!status || status.jobs.length === 0) return;
    await refresh().catch(() => null);
    const box = document.getElementById('usage');
    const id = decodeURIComponent(location.pathname.slice('/runs/'.length));
    const run = location.pathname.startsWith('/runs/') && {
      id,
      runner: { model: status.jobs.find((j) => j.run_id === id)?.model },
    };
    if (box && run && run.runner.model) {
      const line = usageLine(run);
      if (line) box.replaceWith(line);
    }
  }, 2000);

  // ── Settings ──────────────────────────────────────────────────────────────
  const PRESETS = [
    ['OpenAI', 'https://api.openai.com/v1', 'gpt-5'],
    ['OpenRouter', 'https://openrouter.ai/api/v1', 'anthropic/claude-sonnet-5.5'],
    ['Ollama', 'http://localhost:11434/v1', 'qwen3.5:9b'],
    ['LM Studio', 'http://localhost:1234/v1', ''],
  ];

  // ── Agents ────────────────────────────────────────────────────────────────
  // Claude Code and Codex connect to this project as MCP clients. Studio never
  // starts them: it shows who is connected and the one-time setup to copy.
  const shellQuote = (v) => (/^[\w@%+=:,./-]+$/.test(v) ? v : "'" + v.replace(/'/g, "'\\''") + "'");

  function agentSetup(project) {
    const env = 'AICTORS_PROJECT_DIR=' + project;
    return {
      'claude-code': [
        {
          label: 'Install the Aictors plugin, once:',
          text: [
            'claude plugin marketplace add https://aictors.app/marketplace.json',
            'claude plugin install aictors@aictors',
          ].join('\n'),
        },
      ],
      codex: [
        {
          label: 'Install the Aictors plugin, once:',
          text: [
            'codex plugin marketplace add turnout-labs/aictors',
            'codex plugin add aictors@aictors',
          ].join('\n'),
        },
        {
          label: 'Or, without the plugin (use one or the other, not both):',
          text: 'codex mcp add aictors --env ' + shellQuote(env) + ' -- npx -y aictors mcp',
        },
      ],
      other: [
        {
          label: 'Any MCP client can start Aictors with this command:',
          text: shellQuote(env) + ' npx -y aictors mcp',
        },
      ],
    };
  }

  const AGENTS = [
    ['claude-code', 'Claude Code', 'claude'],
    ['codex', 'Codex', 'terminal'],
    ['other', 'Other MCP clients', 'mcp'],
  ];

  /** The prompt a person pastes into their agent to run a checklist. */
  function agentPrompt(kind, checklist) {
    if (kind === 'claude-code') return '/aictors:run ' + checklist;
    return (
      'Use the aictors MCP server to run the checklist "' +
      checklist +
      '": call start_run with checklist "' +
      checklist +
      '", follow the brief it returns, judge each check with evaluate_check as you go, and end with finish_run.'
    );
  }

  function connectedBadge(agents) {
    return agents.length
      ? h(
          'span',
          { class: 'badge success' },
          'Connected, ' + agents.map((a) => a.version).join(', ')
        )
      : h('span', { class: 'badge quiet' }, 'Not connected');
  }

  function agentsSection() {
    const list = h('div', { class: 'agent-list' });
    const setup = agentSetup(status.project);
    const draw = (agents) =>
      list.replaceChildren(
        ...AGENTS.map(([kind, title, mark]) =>
          h(
            'div',
            { class: 'card settings-card' },
            h(
              'div',
              { class: 'agent-top' },
              h('strong', {}, icon(mark), title),
              connectedBadge(agents.filter((a) => a.kind === kind))
            ),
            ...setup[kind].map((block) =>
              h(
                'div',
                { class: 'agent-block' },
                h('span', { class: 'label' }, block.label),
                sd.codeBlock(block.text)
              )
            )
          )
        )
      );
    const load = async () => {
      const { agents } = await getJson('/api/studio/agents');
      draw(agents);
    };
    load().catch(() => draw([]));
    // Connected agents come and go while the page is open.
    const timer = setInterval(() => {
      if (!list.isConnected) return clearInterval(timer);
      load().catch(() => {});
    }, 3000);
    return h(
      'section',
      { class: 'section' },
      h('h2', { class: 'section-title' }, 'Coding agents'),
      h(
        'p',
        { class: 'section-note' },
        'Claude Code or Codex can play the actor instead, on the plan you already have. You connect them to Studio once. Studio never starts them and never reads their sign-in.'
      ),
      list
    );
  }

  // ── Account ───────────────────────────────────────────────────────────────
  // Optional, and the same account as Backsaw. The page hears whether the person
  // is signed in and the names of their projects, never a token or the address
  // of the sign-in page: that goes from the server to the tab it opens in.
  const ACCOUNT = '/api/studio/account';

  function accountSection() {
    const card = h('div', { class: 'card settings-card' });
    let shown = '';
    let turn = 0;
    /** A write is being answered: a poll now would show what it is changing. */
    let writing = false;

    function draw(s) {
      const state = s.signed_in ? 'Signed in' : s.pending ? 'Waiting for you' : 'Not signed in';
      const next = JSON.stringify(s);
      if (next === shown) return;
      const first = !shown;
      shown = next;
      const focused = card.contains(document.activeElement);
      const body = s.pending ? waiting() : s.signed_in ? signedIn(s) : signedOut();
      card.replaceChildren(
        h(
          'div',
          { class: 'account-state' },
          h('strong', {}, 'Backsaw'),
          h('span', { class: 'badge ' + (s.signed_in ? 'success' : 'quiet') }, state)
        ),
        ...(s.message
          ? [h('div', { class: 'notice warning' }, icon('alert-triangle'), h('p', {}, s.message))]
          : []),
        ...body
      );
      // The control that was used is gone: keep the keyboard in the same place.
      if (focused) card.querySelector('a, button')?.focus({ preventScroll: true });
      if (!first) announce(state + (s.message ? '. ' + s.message : ''));
    }

    const signedOut = () => {
      const attempt = crypto.randomUUID();
      const note = h(
        'p',
        { class: 'section-note', id: 'account-grant' },
        'The connection acts as you: it can do whatever your role on each project allows, including making changes. You can remove it at any time in your Backsaw settings.'
      );
      const email = h(
        'p',
        { class: 'section-note' },
        'If you use Backsaw with an email address, sign in to Backsaw in this browser first.'
      );
      // A real link, so no popup blocker stops the tab. The click starts the
      // sign-in, and the tab waits on the server for it.
      const begin = (event) => {
        if (event.type === 'auxclick' && event.button !== 1) return;
        void change('/sign-in', { attempt });
        // After the click, which still needs its link.
        setTimeout(() => {
          if (writing) draw({ signed_in: false, pending: true, projects: [], message: null });
        });
      };
      return [
        note,
        email,
        h(
          'div',
          { class: 'form-actions' },
          h(
            'a',
            {
              class: 'btn outline',
              href: ACCOUNT + '/open?attempt=' + attempt,
              target: '_blank',
              rel: 'noopener',
              'aria-describedby': 'account-grant',
              onclick: begin,
              onauxclick: begin,
            },
            icon('external-link'),
            h('span', {}, 'Sign in with Backsaw', h('span', { class: 'sr-only' }, ' (new tab)'))
          )
        ),
      ];
    };

    const waiting = () => [
      h(
        'p',
        { class: 'section-note' },
        'Sign in and approve Aictors in the tab that opened, then come back here. If Backsaw says you need a project, create one there or ask to join one, then sign in again.'
      ),
      h(
        'div',
        { class: 'form-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn outline',
            onclick: (e) => {
              pending(e.currentTarget, 'Cancelling');
              void change('/cancel');
            },
          },
          h('span', {}, 'Cancel')
        ),
        h(
          'a',
          { class: 'btn ghost', href: ACCOUNT + '/open', target: '_blank', rel: 'noopener' },
          icon('external-link'),
          h('span', {}, 'Open the tab again')
        )
      ),
    ];

    const signedIn = (s) => [
      ...(s.projects.length
        ? [
            h(
              'div',
              { class: 'agent-block' },
              h('span', { class: 'label', id: 'account-projects' }, 'Your Backsaw projects:'),
              h(
                'ul',
                { class: 'account-projects', role: 'list', 'aria-labelledby': 'account-projects' },
                s.projects.map((name) => h('li', {}, name))
              )
            ),
          ]
        : []),
      h(
        'div',
        { class: 'form-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn outline',
            onclick: (e) => {
              pending(e.currentTarget, 'Signing out');
              void change('/sign-out');
            },
          },
          h('span', {}, 'Sign out')
        )
      ),
    ];

    /** Only the newest answer is shown: a slow one may be out of date. */
    async function show(request) {
      const mine = ++turn;
      const s = await request;
      if (mine === turn) draw(s);
    }
    const load = () => show(getJson(ACCOUNT));
    async function change(path, body) {
      writing = true;
      const res = await send('POST', ACCOUNT + path, body);
      writing = false;
      // A refusal changed nothing here, so look at how things are, and say why.
      await show(
        res.ok
          ? res.data
          : getJson(ACCOUNT).then(
              (s) => ({ ...s, message: s.message || res.data.error }),
              () => ({ signed_in: false, pending: false, projects: [], message: res.data.error })
            )
      );
    }

    card.append(h('p', { class: 'section-note' }, 'Checking your sign-in.'));
    load().catch((err) =>
      draw({ signed_in: false, pending: false, projects: [], message: err.message })
    );
    // The answer arrives in another tab, so look for it, only while waiting for one.
    const timer = setInterval(() => {
      if (!card.isConnected) return clearInterval(timer);
      if (shown && JSON.parse(shown).pending && !writing) load().catch(() => {});
    }, 1500);
    return h(
      'section',
      { class: 'section' },
      h('h2', { class: 'section-title' }, 'Account'),
      h(
        'p',
        { class: 'section-note' },
        'You don’t need an account to run on this computer. Signing in to Backsaw is for cloud runs, which you start from a terminal in a project that has hosted checklists turned on:'
      ),
      sd.cmd('npx aictors run <checklist> --cloud'),
      card
    );
  }

  async function renderSettings() {
    await refresh();
    const c = status.connection;
    const notice = noticeBox();
    const provider = select(
      { name: 'provider' },
      [
        ['anthropic', 'Anthropic API'],
        ['openai', 'OpenAI-compatible service'],
      ],
      c.configured ? c.provider : 'anthropic'
    );
    const model = input({
      name: 'model',
      value: c.configured ? c.model : 'claude-opus-5-5',
      spellcheck: 'false',
      class: 'input mono',
    });
    const baseUrl = input({
      name: 'base_url',
      type: 'url',
      value: c.configured && c.provider === 'openai' ? c.base_url : '',
      placeholder: 'https://api.openai.com/v1',
      class: 'input mono',
    });
    const key = input({
      name: 'api_key',
      type: 'password',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const forget = h('input', { type: 'checkbox', id: 'forget-key' });
    const keyState = () => {
      if (!c.configured || c.provider !== provider.value) return 'No key yet.';
      if (c.key === 'stored')
        return 'A key is stored on this computer. Leave this empty to keep it.';
      if (c.key === 'env')
        return (
          'Using ' + c.key_env + ' from your environment. A key you enter here is used instead.'
        );
      return 'No key yet.';
    };
    const keyHint = h('span', {});
    const forgetRow = h(
      'label',
      { class: 'check-label', for: 'forget-key' },
      forget,
      h('span', {}, 'Forget the stored key')
    );
    const presets = h(
      'div',
      { class: 'presets', role: 'group', 'aria-label': 'Fill in a known service' },
      PRESETS.map(([label, url, suggested]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'btn outline',
            onclick: () => {
              baseUrl.value = url;
              if (suggested) model.value = suggested;
              key.focus();
            },
          },
          label
        )
      )
    );
    const baseField = field('Address', baseUrl, {
      path: 'base_url',
      hint: 'The service’s base address, which usually ends in /v1. Ollama and LM Studio need no key.',
    });
    const presetRow = h(
      'div',
      { class: 'field' },
      h('span', { class: 'label' }, 'Quick fill'),
      presets
    );
    const sync = () => {
      const openai = provider.value === 'openai';
      baseField.hidden = !openai;
      presetRow.hidden = !openai;
      keyHint.textContent = keyState();
      forgetRow.hidden = !(c.configured && c.key === 'stored' && c.provider === provider.value);
      if (!openai && !/^claude-/.test(model.value)) model.value = 'claude-opus-5-5';
    };
    provider.addEventListener('change', sync);
    const keyField = field('API key', key, { path: 'api_key' });
    keyField.querySelector('label').after(keyHint);
    keyHint.className = 'hint';
    sync();

    const result = h('p', { class: 'result-text', role: 'status' });
    const save = h('button', { type: 'submit', class: 'btn primary' }, h('span', {}, 'Save model'));
    const test = h(
      'button',
      {
        type: 'button',
        class: 'btn outline',
        onclick: async (event) => {
          const done = pending(event.currentTarget, 'Testing');
          const res = await send('POST', '/api/studio/connection/test');
          done();
          result.className = 'result-text ' + (res.data.ok ? 'ok' : 'bad');
          result.textContent = res.data.message || res.data.error || '';
        },
      },
      h('span', {}, 'Test the model')
    );
    const form = h(
      'form',
      {
        class: 'card settings-card',
        novalidate: true,
        onsubmit: async (event) => {
          event.preventDefault();
          const done = pending(save, 'Saving');
          const res = await send('POST', '/api/studio/connection', {
            provider: provider.value,
            model: model.value.trim(),
            base_url: provider.value === 'openai' ? baseUrl.value.trim() : null,
            api_key: key.value,
            clear_key: forget.checked,
          });
          done();
          if (!res.ok)
            return showErrors(
              form,
              res.data.issues || [{ path: '', message: res.data.error }],
              notice
            );
          showErrors(form, [], notice);
          key.value = '';
          forget.checked = false;
          await refresh();
          Object.assign(c, status.connection);
          sync();
          result.className = 'result-text ok';
          result.textContent = 'Saved. Test it to make sure it answers.';
        },
      },
      notice,
      h(
        'div',
        { class: 'fields two' },
        field('Provider', provider, { path: 'provider' }),
        field('Model', model, { path: 'model' })
      ),
      presetRow,
      baseField,
      keyField,
      forgetRow,
      h('div', { class: 'form-actions' }, save, test),
      result
    );

    return [
      pageHeader({
        title: 'Settings',
        description:
          'Your keys and sign-ins stay on this computer, in ~/.aictors/credentials.json. They’re never saved in your project and never shown on this page.',
      }),
      h(
        'div',
        { class: 'stack' },
        h(
          'section',
          { class: 'section' },
          h('h2', { class: 'section-title' }, 'Model'),
          h(
            'p',
            { class: 'section-note' },
            'The AI model that plays the actor when you run a checklist here. Use your own Anthropic API key, or any OpenAI-compatible service such as OpenAI, OpenRouter, Ollama or LM Studio. Studio can’t use a Claude subscription.'
          ),
          form
        ),
        accountSection(),
        agentsSection()
      ),
    ];
  }

  // ── Runs, with the Studio's empty state ───────────────────────────────────
  async function renderHome() {
    const runs = await getJson('/api/runs');
    const action = (href, label, mark = 'play') =>
      h('a', { class: 'btn primary', href, 'data-nav': true }, icon(mark), h('span', {}, label));
    if (runs.length) return sd.renderRuns(action('/checklists', 'Run a checklist'));
    const { checklists } = await getJson('/api/definitions');
    const ready = checklists.filter((c) => c.data);
    const first = ready.find((c) => c.slug === 'first-look') || ready[0];
    // One heading, one action and the three steps.
    return [
      pageHeader({
        title: 'What will your first run find?',
        description:
          'Run a checklist and watch an actor work through it. Every check comes back as a pass or a fail, with what they saw.',
        actions: first
          ? action(
              '/checklists/' + encodeURIComponent(first.slug) + '/run',
              'Run ' + first.data.name
            )
          : action('/checklists/new', 'Write your first checklist', 'plus'),
      }),
      loopList(),
    ];
  }

  // ── Routes ────────────────────────────────────────────────────────────────
  const views = [
    [/^\/$/, renderHome],
    [/^\/definitions$/, renderChecklists],
    [/^\/checklists$/, renderChecklists],
    [
      /^\/checklists\/([^/]+)\/run$/,
      (m) => renderRunPicker(decodeURIComponent(m[1])),
      { narrow: true },
    ],
    [
      /^\/checklists\/([^/]+)$/,
      (m) => renderChecklistEditor(decodeURIComponent(m[1])),
      { keep: true, narrow: true },
    ],
    [/^\/actors$/, renderActors],
    [
      /^\/actors\/([^/]+)$/,
      (m) => renderActorEditor(decodeURIComponent(m[1])),
      { keep: true, narrow: true },
    ],
    [/^\/settings$/, renderSettings, { keep: true, narrow: true }],
  ];
  for (const [pattern, view, opts] of views) {
    sd.routes.push({
      match: (path) => pattern.test(path),
      ...opts,
      render: async (path) => {
        if (!status) await refresh();
        // No project yet: everything but Settings starts with setting one up.
        if ((!status.initialised || sd.setupOpen?.()) && path !== '/settings') {
          await refresh();
          if (!status.initialised || sd.setupOpen?.()) return renderWelcome();
        }
        return view(path.match(pattern));
      },
    });
  }
  refresh().catch(() => null);
})();
