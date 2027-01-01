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
    label.textContent = 'Copied for your agent';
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
      chosen.dispatchEvent(new Event('actor', { bubbles: true }));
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

  // Live steel: the folds of steel.svg, drawn by the graphics card so that light can move over
  // them, and the same sheet hung as a curtain behind the personas. It draws only while something
  // moves (the light settling, a pointer, a new actor) and is idle otherwise. Without WebGL, or
  // for anyone who asked for less motion or more contrast, the still beneath it is all there is.
  const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FRAGMENT = `precision highp float;
uniform vec2 size;uniform vec2 light;uniform float fan,dark,drift;uniform vec3 sheet;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 uv=gl_FragCoord.xy/size;
  float glow=0.;vec3 c;
  if(fan>.5){
    // The sheet is 1600 by 700 and covers the box from its bottom right, as the still does.
    float s=max(size.x/1600.,size.y/700.);
    vec2 q=vec2(1600.-(size.x-gl_FragCoord.x)/s,gl_FragCoord.y/s);
    float t=max(q.x/1600.,.02);
    float fold=log(max(q.y/(t*t),1.)/16.)/log(1.19);
    fold+=drift*.5*sin(t*5.+drift*3.);
    float d=distance(uv*vec2(size.x/size.y,1.),light*vec2(size.x/size.y,1.));
    glow=exp(-d*d*2.2);
    // Each fold turns towards the light and away again, and breaks at a crease.
    fold+=((light.x-.72)*.9+(light.y-.62)*.5)*.35;
    float px=5.75/max(gl_FragCoord.y,1.);
    float u=fract(fold);
    float tone=mix(mix(.52,.1,smoothstep(0.,.38,u)),-.85,smoothstep(.3,.62,u));
    tone=mix(tone,-.12,smoothstep(.62,1.,u));
    tone=mix(tone,.2,smoothstep(1.-min(px,.5),1.,u)*.5);
    tone=mix(tone,-.12,smoothstep(.25,.8,px));
    float grain=(noise(vec2(t*26.,fold*60.))-.5)*.05;
    c=mix(sheet,vec3(.172,.188,.184),max(tone,0.)*(dark>.5?.7:1.));
    c+=(vec3(1.)-c)*max(-tone,0.)*(dark>.5?.13+.34*glow:.6+.4*glow);
    c+=grain*(dark>.5?.35:1.);
  }else{
    // A curtain: uneven pleats that sway as the light crosses them, and a spot on one actor.
    float x=gl_FragCoord.x/size.y*9.;
    float w=x*6.2+1.1*sin(x*.9+drift*2.)+.6*sin(x*2.3-drift*3.)+.3*sin(uv.y*2.5+x);
    float n=cos(w),m=sin(w);
    vec2 to=(light-uv)*vec2(size.x/size.y,1.);
    // The beam comes down from above and opens as it falls.
    float fall=clamp(1.05-uv.y,0.,1.);
    float beam=exp(-pow(to.x/(.07+.2*fall),2.))*smoothstep(-.05,.5,uv.y);
    float d=length(to*vec2(1.,.55));
    glow=exp(-d*d*7.)+.55*beam;
    float side=max(0.,n*.75+m*clamp(to.x*1.4,-.6,.6)+.12);
    float grain=(noise(vec2(gl_FragCoord.x*.6,gl_FragCoord.y*.02))-.5)*.5;
    float lit=(.012+side*side*(.05+.34*glow)+pow(side,10.)*.2*glow)*(1.+grain*.5)+.035*glow;
    c=vec3(.96,1.,.985)*lit*smoothstep(-.1,.4,uv.y);
  }
  c+=(hash(gl_FragCoord.xy)-.5)/200.;
  gl_FragColor=vec4(c,1.);
}`;
  const still = matchMedia('(prefers-reduced-motion: reduce), (prefers-contrast: more)');
  const darkScheme = matchMedia('(prefers-color-scheme: dark)');

  function live(section) {
    const canvas = document.createElement('canvas');
    canvas.className = 'live';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    const at = (name) => gl.getUniformLocation(program, name);
    const [size, light, fan, dark, drift, sheet] = [
      'size',
      'light',
      'fan',
      'dark',
      'drift',
      'sheet',
    ].map(at);
    const isFan = section.dataset.live === 'fan';
    gl.uniform1f(fan, isFan ? 1 : 0);

    // Where the light is, and where it is going.
    const now = { x: isFan ? 1.25 : 0.5, y: isFan ? 1.1 : 0.95, drift: 1 };
    const goal = { x: 0.72, y: 0.62, drift: 0 };
    let frame = 0;
    let seen = false;
    let last = 0;
    const draw = (time) => {
      frame = 0;
      const step = 1 - Math.exp(-Math.min(time - last || 16, 50) / 420);
      last = time;
      let moving = 0;
      for (const key of ['x', 'y', 'drift']) {
        now[key] += (goal[key] - now[key]) * step;
        moving += Math.abs(goal[key] - now[key]);
      }
      gl.uniform2f(light, now.x, now.y);
      gl.uniform1f(drift, now.drift);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (moving > 0.002) wake();
    };
    const wake = () => {
      if (!frame && seen && !still.matches) frame = requestAnimationFrame(draw);
    };
    const tint = () => {
      gl.uniform1f(dark, darkScheme.matches ? 1 : 0);
      const [r, g, b] = darkScheme.matches ? [21, 22, 21] : [213, 216, 215];
      gl.uniform3f(sheet, r / 255, g / 255, b / 255);
      wake();
    };
    const fit = () => {
      const scale = Math.min(devicePixelRatio, 1.5);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(size, canvas.width, canvas.height);
      wake();
    };
    const aim = (x, y) => {
      const box = canvas.getBoundingClientRect();
      goal.x = (x - box.left) / box.width;
      goal.y = 1 - (y - box.top) / box.height;
      wake();
    };
    canvas.addEventListener('webglcontextlost', () => {
      seen = false;
      canvas.remove();
    });
    section.prepend(canvas);
    tint();
    new ResizeObserver(fit).observe(canvas);
    darkScheme.addEventListener('change', tint);
    still.addEventListener('change', () => {
      canvas.classList.toggle('on', !still.matches);
      wake();
    });
    new IntersectionObserver(
      ([entry]) => {
        seen = entry.isIntersecting;
        canvas.classList.toggle('on', !still.matches);
        wake();
      },
      { rootMargin: '120px' }
    ).observe(canvas);
    if (isFan) {
      section.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'mouse') aim(event.clientX, event.clientY);
      });
    } else {
      // The spotlight finds the persona that is chosen.
      const follow = () => {
        const box = section
          .querySelector('[role="tab"][aria-selected="true"] img')
          .getBoundingClientRect();
        aim(box.left + box.width / 2, box.top + box.height * 0.35);
        goal.drift = goal.drift ? 0 : 0.35;
      };
      section.addEventListener('actor', follow);
      section.querySelector('[role="tablist"]').addEventListener('scroll', follow);
      new IntersectionObserver(([entry]) => entry.isIntersecting && follow(), {
        threshold: 0.3,
      }).observe(section);
    }
  }
  if ('ResizeObserver' in window && !still.matches) {
    for (const section of document.querySelectorAll('[data-live]')) live(section);
  }

  // Fix it: one slider moves the line between the two runs.
  for (const slider of document.querySelectorAll('.compare input')) {
    slider.addEventListener('input', () =>
      slider.parentElement.style.setProperty('--at', `${slider.value}%`)
    );
  }

  // The steps under the film say how far it has got, and take it there.
  const steps = [...document.querySelectorAll('ol.steps button')];
  const films = [...document.querySelectorAll('.film video')];
  const onShow = () => films.find((video) => video.offsetParent) ?? films[0];
  for (const button of steps) {
    button.addEventListener('click', () => {
      const video = onShow();
      video.dataset.held = 'no';
      video.currentTime = Number(button.dataset.at);
      video.play().catch(() => {});
      const box = video.getBoundingClientRect();
      if (box.top < 0) video.scrollIntoView({ block: 'center' });
    });
  }
  for (const video of films) {
    video.addEventListener('timeupdate', () => {
      steps.forEach((button, i) => {
        const from = Number(button.dataset.at);
        const to = Number(steps[i + 1]?.dataset.at ?? video.duration);
        const done = Math.min(1, Math.max(0, (video.currentTime - from) / (to - from)));
        button.closest('li').style.setProperty('--done', done.toFixed(3));
      });
    });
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
