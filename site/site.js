// aictors.app, enhanced: copy buttons, tabs, the film and the current section in the
// header. The page reads the same without this file; it only makes it quicker.
(() => {
  const doc = document.documentElement;
  doc.classList.add('js');

  // Copy a command. A block's comment lines (.c) are left out.
  const status = document.createElement('p');
  status.className = 'sr';
  status.setAttribute('role', 'status');
  document.body.append(status);

  const textFor = (button) => {
    const holder = button.closest('[data-copy]');
    if (holder) return holder.dataset.copy;
    const pre = button.parentElement.querySelector('pre').cloneNode(true);
    for (const comment of pre.querySelectorAll('.c')) comment.remove();
    return pre.textContent
      .split('\n')
      .filter((line) => line.trim())
      .join('\n');
  };

  const copy = async (button) => {
    const label = button.querySelector('span');
    try {
      await navigator.clipboard.writeText(textFor(button));
      label.textContent = 'Copied';
      status.textContent = 'Copied to the clipboard';
    } catch {
      label.textContent = 'Press Ctrl+C';
      status.textContent = 'Could not copy. Select the text and copy it yourself.';
    }
    clearTimeout(button.timer);
    button.timer = setTimeout(() => {
      label.textContent = 'Copy';
      status.textContent = '';
    }, 2000);
  };

  document.addEventListener('click', (event) => {
    const button = event.target.closest('.copy');
    if (button) return void copy(button);
    // A click anywhere on a one-line command copies it too, unless text is being selected.
    const chip = event.target.closest('.cmd');
    if (chip && !String(getSelection())) copy(chip.querySelector('.copy'));
  });

  // The headline action copies a prompt for a coding agent. Without this script it is a link to the setup.
  document.addEventListener('click', async (event) => {
    const link = event.target.closest('a[data-prompt]');
    if (!link) return;
    event.preventDefault();
    const label = link.querySelector('span');
    link.dataset.label ??= label.textContent;
    try {
      await navigator.clipboard.writeText(link.dataset.prompt);
    } catch {
      location.hash = link.hash; // No clipboard here: go to the setup instead.
      return;
    }
    label.textContent = 'Copied. Now paste it into your agent';
    status.textContent = 'Prompt copied to the clipboard';
    clearTimeout(link.timer);
    link.timer = setTimeout(() => {
      label.textContent = link.dataset.label;
      status.textContent = '';
    }, 4000);
  });

  // Tabs: the WAI-ARIA pattern, with arrow keys. Groups nest (Studio's views hold lists).
  for (const group of document.querySelectorAll('[data-tabs]')) {
    const tabs = [...group.querySelectorAll('[role="tab"]')].filter(
      (tab) => tab.closest('[data-tabs]') === group
    );
    const vertical = tabs[0].parentElement.getAttribute('aria-orientation') === 'vertical';
    const select = (chosen, focus) => {
      for (const tab of tabs) {
        const on = tab === chosen;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
      }
      if (focus) chosen.focus();
    };
    tabs.forEach((tab, at) => {
      tab.addEventListener('click', () => select(tab));
      tab.addEventListener('keydown', (event) => {
        const step = {
          [vertical ? 'ArrowDown' : 'ArrowRight']: 1,
          [vertical ? 'ArrowUp' : 'ArrowLeft']: -1,
        }[event.key];
        const to =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : step && (at + step + tabs.length) % tabs.length;
        if (to === undefined) return;
        event.preventDefault();
        select(tabs[to], true);
      });
    });
    select(tabs.find((tab) => tab.getAttribute('aria-selected') === 'true') ?? tabs[0]);
  }

  // A link marked data-dialog opens that dialog over the page. Without this script it is a plain link.
  for (const opener of document.querySelectorAll('[data-dialog]')) {
    const dialog = document.getElementById(opener.dataset.dialog);
    if (!dialog || !dialog.showModal) continue;
    opener.addEventListener('click', (event) => {
      event.preventDefault();
      dialog.showModal();
    });
    dialog.addEventListener('click', (event) => {
      // A click on the backdrop lands on the dialog itself; one on Close has data-close.
      if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
    });
  }

  // Sections rise into view once, as the reader reaches them.
  const rising = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const reached = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('in');
          reached.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px' }
    );
    for (const el of rising) reached.observe(el);
  } else {
    for (const el of rising) el.classList.add('in');
  }

  // Play the film once, when most of it is in view, and hold it while it is not.
  // Its controls do the rest, and are all there is for anyone who asked for less.
  if (
    'IntersectionObserver' in window &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !navigator.connection?.saveData
  ) {
    const film = new IntersectionObserver(
      (entries) => {
        for (const { target: video, isIntersecting } of entries) {
          if (isIntersecting) {
            // Paused by the reader, or watched: theirs to start again.
            if (video.dataset.held === 'no') continue;
            video.dataset.held = 'no';
            video.play().catch(() => {});
          } else if (!video.paused) {
            video.dataset.held = 'yes';
            video.pause();
          }
        }
      },
      { threshold: 0.6 }
    );
    for (const video of document.querySelectorAll('.film video')) film.observe(video);
  }

  // Mark the section being read in the header.
  const links = new Map(
    [...document.querySelectorAll('header.bar nav a[href^="#"]')].map((a) => [a.hash.slice(1), a])
  );
  if ('IntersectionObserver' in window) {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          for (const link of links.values()) link.removeAttribute('aria-current');
          links
            .get(entry.target.dataset.nav ?? entry.target.id)
            ?.setAttribute('aria-current', 'true');
        }
      },
      { rootMargin: '-40% 0px -55% 0px' }
    );
    for (const section of document.querySelectorAll('main > section')) seen.observe(section);
  }
})();
