// Hero sync illustration. The markup holds the final state (works without JS).
// The rename happens in the diagram's inline label editor (#sync-name). Every valid
// change updates the text and the form, and the changed spots are marked in Sync
// amber for about 1.5 s.
// Unless reduced motion is requested, an animation then plays a fixed number of
// steps while the figure is on screen: it renames the task through the names in
// data-names, and removes and re-adds a transition in between. It ends in the
// state of the markup. A button pauses, resumes and replays it; someone who
// focuses the label takes over, and it continues a few seconds after they leave.
(() => {
  const figure = document.querySelector('.sync');
  if (!figure) return;
  const input = figure.querySelector('#sync-name');
  const hint = figure.querySelector('#sync-name-hint');
  const error = figure.querySelector('#sync-name-error');
  const targets = [...figure.querySelectorAll('[data-sync="name"]')];
  const marks = [...targets, ...figure.querySelectorAll('[data-sync-mark]'), input];
  const isName = (s) => /^[A-Za-z][A-Za-z0-9_]*$/.test(s);
  let clearTimer;

  function flash() {
    for (const el of marks) el.classList.add('is-synced');
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      for (const el of marks) el.classList.remove('is-synced');
    }, 1500);
  }

  function apply(name, mark = true) {
    for (const el of targets) el.textContent = name;
    if (mark) flash();
  }

  // The label ships read-only: without JS, nothing would follow an edit.
  input.readOnly = false;
  hint.hidden = false;
  let lastValid = input.value;

  const setValid = (ok) => {
    input.setAttribute('aria-invalid', String(!ok));
    error.hidden = ok;
    hint.hidden = !ok;
  };
  // An invalid name never reaches the text and the form; leaving the label restores
  // the last valid name, so the three views agree again.
  const restore = () => {
    if (input.getAttribute('aria-invalid') !== 'true') return;
    input.value = lastValid;
    setValid(true);
  };

  input.addEventListener('input', () => {
    const ok = isName(input.value);
    setValid(ok);
    if (ok) {
      lastValid = input.value;
      apply(input.value);
    }
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      restore();
      input.blur();
    }
  });

  const names = [...new Set((figure.dataset.names || '').split(/\s+/).filter(isName))];
  const control = figure.querySelector('.sync__play');
  if (names.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    input.addEventListener('blur', restore);
    return;
  }

  // Erase back to the common prefix, then type the rest.
  function steps(from, to) {
    let common = 0;
    while (common < from.length && from[common] === to[common]) common++;
    const out = [];
    for (let i = from.length - 1; i >= common; i--) out.push({ value: from.slice(0, i), delay: 70 });
    for (let i = common + 1; i <= to.length; i++) out.push({ value: to.slice(0, i), delay: 95 });
    return out;
  }

  // The transition PickItems -> Ship: its text line, its diagram edge and the
  // form's "To" value.
  const edgeParts = [...figure.querySelectorAll('[data-edge]')];
  const edgeTarget = figure.querySelector('[data-edge-target]');
  const edgeAll = [...edgeParts, edgeTarget];
  const targetName = edgeTarget.textContent;
  let edgeShown = true;
  let edgeTimer;

  function markEdge() {
    for (const el of edgeAll) el.classList.add('is-synced');
    clearTimeout(edgeTimer);
    edgeTimer = setTimeout(() => {
      for (const el of edgeAll) el.classList.remove('is-synced');
    }, 1500);
  }

  function setEdge(show) {
    edgeShown = show;
    markEdge();
    if (show) {
      for (const el of edgeParts) el.classList.remove('is-removed');
      edgeTarget.textContent = targetName;
      edgeTarget.classList.remove('is-none');
      return;
    }
    // Mark what goes, then take it out.
    setTimeout(() => {
      for (const el of edgeParts) {
        el.classList.add('is-removed');
        el.classList.remove('is-synced');
      }
      edgeTarget.textContent = 'none';
      edgeTarget.classList.add('is-none');
    }, 700);
  }

  // Renames and edge changes alternate. Four of each (two removals, two re-adds)
  // lead from names[0] back to the name and the edge of the markup.
  const STEPS = 8;
  let done = 0;
  let next = 1;
  let timer;
  let paused = false; // by the button
  let userHasLabel = false;
  let onScreen = true;
  let waiting = false; // a step is due, but the figure is off screen or the tab hidden

  const setControl = (label) => { control.textContent = label; };
  const finished = () => done >= STEPS;

  function step() {
    if (paused || userHasLabel || finished()) return;
    if (!onScreen || document.hidden) {
      waiting = true;
      return;
    }
    done++;
    if (done % 2) rename();
    else {
      setEdge(!edgeShown);
      after(3300);
    }
  }

  // Schedule the next step, or mark the end.
  function after(ms) {
    if (finished()) setControl('Replay animation');
    else timer = setTimeout(step, ms);
  }

  // One rename: open the editor, type the next name, close it.
  function rename() {
    const queue = steps(lastValid, names[next % names.length]);
    next++;
    input.classList.add('is-editing');
    const tick = () => {
      const { value } = queue.shift();
      input.value = lastValid = value;
      apply(value);
      if (queue.length) timer = setTimeout(tick, queue[0].delay);
      else timer = setTimeout(() => {
        input.classList.remove('is-editing');
        after(2600);
      }, 600);
    };
    timer = setTimeout(tick, 400);
  }

  const halt = () => {
    clearTimeout(timer);
    input.classList.remove('is-editing');
    // A rename stopped halfway still shows a valid prefix; finish it on resume.
    if (done % 2 && input.value !== names[(next - 1) % names.length]) {
      done--;
      next--;
    }
  };

  function start() {
    input.value = lastValid = names[0];
    apply(names[0], false);
    if (!edgeShown) setEdge(true);
    done = 0;
    next = 1;
    timer = setTimeout(step, 900);
  }

  control.hidden = false;
  control.addEventListener('click', () => {
    if (finished()) {
      paused = false;
      setControl('Pause animation');
      start();
    } else if (paused) {
      paused = false;
      setControl('Pause animation');
      step();
    } else {
      paused = true;
      halt();
      setControl('Play animation');
    }
  });

  input.addEventListener('focus', () => {
    userHasLabel = true;
    halt();
  });
  input.addEventListener('blur', () => {
    restore();
    userHasLabel = false;
    // Continue from the name they left, after a pause.
    next = Math.max(0, names.indexOf(lastValid)) + 1;
    timer = setTimeout(step, 5000);
  });

  const resume = () => {
    if (waiting && onScreen && !document.hidden) {
      waiting = false;
      step();
    }
  };
  new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    resume();
  }).observe(figure);
  document.addEventListener('visibilitychange', resume);

  start();
})();
