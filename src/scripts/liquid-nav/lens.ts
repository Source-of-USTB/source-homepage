import { ensureFilter, WOBBLE_MAP_ID } from './filter';

const LENS_PAD = 8;
const LENS_X_K = 260;
const LENS_X_C = 24;
const LENS_W_FOLLOW = 18;
const LENS_H = 34;
const LENS_H_PRESS = 46;
const LENS_H_K = 320;
const LENS_H_C = 19;
const LENS_PRESS_K = 160;
const LENS_PRESS_C = 19;
const SQUASH_SPEED = 1100;
const HOLD_MS = 260;
const FADE_AFTER_S = 0.55;
const FADE_TIME_S = 0.25;
const DRAG_PX = 6;

interface LensTarget {
  x: number;
  w: number;
}

export interface LensOptions {
  nav: HTMLElement;
  links: HTMLElement;
  lens: HTMLElement;
  root: HTMLElement;
  isSplit: () => boolean;
}

export interface LensController {
  remeasure: () => void;
  destroy: () => void;
}

/**
 * The travelling glass lens: travel spring, squash, press bloom/dissolve,
 * jelly wobble, drag-to-commit and selection suppression.
 */
export function setupLens({
  nav,
  links,
  lens,
  root,
  isSplit,
}: LensOptions): LensController {
  const lensFrost = lens.querySelector<HTMLElement>('.nav-lens-frost');
  const navLinks = [...links.querySelectorAll<HTMLAnchorElement>('a.nav-link')];
  const activeLink =
    navLinks.find((link) => link.getAttribute('aria-current') === 'page') ??
    null;

  ensureFilter();
  const wobble = document.getElementById(WOBBLE_MAP_ID);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const { signal } = controller;

  let preview: HTMLAnchorElement | null = null;
  let target: LensTarget | null = null;
  let started = false;
  let raf = 0;
  let last = 0;
  let destroyed = false;
  let pressTarget = 0;
  let pressAt = 0;
  let pressTimer = 0;
  let pressInfo: { id: number; x: number; y: number } | null = null;
  let dragMoved = false;
  let pressSuppress = false;
  let allowCommitClick = false;
  let suppressTimer = 0;

  const state = {
    x: 0,
    w: 0,
    vx: 0,
    h: LENS_H,
    vh: 0,
    press: 0,
    vp: 0,
    fade: 0,
  };

  function measure(link: HTMLAnchorElement): LensTarget | null {
    const wrapRect = links.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    if (wrapRect.width === 0 || linkRect.width === 0) return null;
    return {
      x: linkRect.left - wrapRect.left - LENS_PAD,
      w: linkRect.width + LENS_PAD * 2,
    };
  }

  function renderLens(): void {
    let w = state.w;
    if (state.press > 0.001) {
      const circle = Math.min(state.w, state.h);
      w = state.w + (circle - state.w) * state.press;
    }
    const x = state.x + (state.w - w) / 2;

    lens.style.setProperty('--nav-lens-x', `${x.toFixed(2)}px`);
    lens.style.setProperty('--nav-lens-w', `${w.toFixed(2)}px`);
    lens.style.setProperty('--nav-lens-h', `${state.h.toFixed(2)}px`);
    lens.style.setProperty('--nav-lens-o', `${(1 - state.fade).toFixed(3)}`);
    // Inline height/filter keep deformation working even while a dev page holds
    // an older scoped-CSS chunk.
    lens.style.height = `${state.h.toFixed(2)}px`;

    if (wobble) {
      const scale = reduced.matches
        ? 0
        : Math.min(5, Math.abs(state.vx) * 0.01);
      wobble.setAttribute('scale', scale.toFixed(2));
    }
  }

  function stopLens(): void {
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    lens.classList.remove('is-moving');
    if (lensFrost) lensFrost.style.filter = '';
    wobble?.setAttribute('scale', '0');
  }

  function hide(): void {
    target = null;
    preview = null;
    pressTarget = 0;
    pressAt = 0;
    window.clearTimeout(pressTimer);
    lens.style.setProperty('--nav-lens-o', '0');
    stopLens();
  }

  function startLens(): void {
    if (raf) return;
    last = 0;
    lens.classList.add('is-moving');
    if (lensFrost) lensFrost.style.filter = 'url(#liquid-nav-wobble)';
    raf = requestAnimationFrame(frame);
  }

  function frame(now: number): void {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    if (!target) {
      raf = 0;
      return;
    }

    /* travel: underdamped x + width follow */
    state.vx += (-LENS_X_K * (state.x - target.x) - LENS_X_C * state.vx) * dt;
    state.x += state.vx * dt;
    state.w += (target.w - state.w) * Math.min(1, dt * LENS_W_FOLLOW);
    if (Math.abs(target.x - state.x) < 0.2 && Math.abs(state.vx) < 4) {
      state.x = target.x;
      state.vx = 0;
    }
    if (Math.abs(target.w - state.w) < 0.2) state.w = target.w;

    /* press bloom and dissolve */
    const pTarget = reduced.matches ? 0 : pressTarget;
    state.vp +=
      (-LENS_PRESS_K * (state.press - pTarget) - LENS_PRESS_C * state.vp) * dt;
    state.press = Math.max(0, Math.min(1, state.press + state.vp * dt));
    if (
      Math.abs(state.press - pTarget) < 0.002 &&
      Math.abs(state.vp) < 0.01
    ) {
      state.press = pTarget;
      state.vp = 0;
    }

    const held = pressAt ? (performance.now() - pressAt) / 1000 : 0;
    const fadeTarget =
      pTarget === 1
        ? Math.max(0, Math.min(1, (held - FADE_AFTER_S) / FADE_TIME_S))
        : 0;
    state.fade += (fadeTarget - state.fade) * Math.min(1, dt * 12);
    if (Math.abs(state.fade - fadeTarget) < 0.002) {
      state.fade = fadeTarget;
    }

    /* squash along the direction of fast travel */
    const speed = reduced.matches
      ? 0
      : Math.min(1, Math.abs(state.vx) / SQUASH_SPEED);
    const goal =
      (LENS_H + (LENS_H_PRESS - LENS_H) * state.press) *
      (1 - 0.55 * speed * (1 - state.press));
    state.vh += (-LENS_H_K * (state.h - goal) - LENS_H_C * state.vh) * dt;
    state.h = Math.max(8, Math.min(52, state.h + state.vh * dt));
    if (
      Math.abs(state.h - goal) < 0.05 &&
      Math.abs(state.vh) < 0.25 &&
      goal === LENS_H
    ) {
      state.h = LENS_H;
      state.vh = 0;
    }

    renderLens();

    const settled =
      Math.abs(target.x - state.x) < 0.2 &&
      Math.abs(target.w - state.w) < 0.2 &&
      state.press === pTarget &&
      state.vp === 0 &&
      state.fade === 0 &&
      state.vh === 0 &&
      Math.abs(state.h - LENS_H) < 0.05;

    if (settled) {
      state.h = LENS_H;
      state.vh = 0;
      state.vx = 0;
      renderLens();
      stopLens();
    } else {
      raf = requestAnimationFrame(frame);
    }
  }

  function apply(link: HTMLAnchorElement | null, snap = false): void {
    if (!link) {
      hide();
      return;
    }

    const next = measure(link);
    if (!next) {
      hide();
      return;
    }

    target = next;

    if (snap || reduced.matches || !started) {
      state.x = next.x;
      state.w = next.w;
      state.vx = 0;
      state.h = LENS_H;
      state.vh = 0;
      state.press = 0;
      state.vp = 0;
      state.fade = 0;
      pressTarget = 0;
      pressAt = 0;
      started = true;
      stopLens();
      renderLens();
      return;
    }

    startLens();
  }

  function currentLink(): HTMLAnchorElement | null {
    return preview ?? activeLink;
  }

  function onPointerOver(event: PointerEvent): void {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
      'a.nav-link',
    );
    if (!link || !links.contains(link)) return;
    preview = link;
    apply(link);
  }

  function onPointerLeave(): void {
    preview = null;
    apply(currentLink());
  }

  function onFocusIn(event: FocusEvent): void {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
      'a.nav-link',
    );
    if (!link || !links.contains(link)) return;
    preview = link;
    apply(link);
  }

  function onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && links.contains(next)) return;
    preview = null;
    apply(currentLink());
  }

  function clearPressState(): void {
    window.clearTimeout(pressTimer);
    pressInfo = null;
    dragMoved = false;
    pressTarget = 0;
    pressAt = 0;
    root.classList.remove('is-dragging');
    document.documentElement.classList.remove('nav-dragging');
    document.documentElement.style.removeProperty('user-select');
    document.documentElement.style.removeProperty('-webkit-user-select');
  }

  function onPressDown(event: PointerEvent): void {
    if (isSplit()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
      'a.nav-link',
    );
    if (!link || !nav.contains(link) || pressInfo) return;

    pressInfo = { id: event.pointerId, x: event.clientX, y: event.clientY };
    dragMoved = false;
    root.classList.add('is-dragging');
    document.documentElement.classList.add('nav-dragging');
    document.documentElement.style.setProperty('user-select', 'none');
    document.documentElement.style.setProperty('-webkit-user-select', 'none');

    clearTimeout(pressTimer);
    pressTimer = window.setTimeout(() => {
      if (!pressInfo) return;
      pressTarget = 1;
      pressAt = performance.now();
      startLens();
    }, HOLD_MS);

    preview = link;
    apply(link);
  }

  function onPressMove(event: PointerEvent): void {
    if (!pressInfo || event.pointerId !== pressInfo.id) return;

    const dx = event.clientX - pressInfo.x;
    const dy = event.clientY - pressInfo.y;
    if (!dragMoved && Math.hypot(dx, dy) > DRAG_PX) {
      dragMoved = true;
      clearTimeout(pressTimer);
      pressTarget = 0;
      pressAt = 0;
      startLens();
    }
  }

  function onPressUp(event: PointerEvent): void {
    if (!pressInfo) {
      clearPressState();
      return;
    }
    if (event.pointerId !== pressInfo.id) return;

    const wasDrag = dragMoved;
    const x = event.clientX;
    const y = event.clientY;
    clearPressState();
    startLens();

    if (!wasDrag) return;

    // Swallow the browser's synthetic click for this drag. The programmatic
    // click below is allowed exactly once so a drag can commit a route link.
    pressSuppress = true;
    window.clearTimeout(suppressTimer);
    suppressTimer = window.setTimeout(() => {
      pressSuppress = false;
    }, 300);

    const el = document.elementFromPoint(x, y);
    const link = el?.closest<HTMLAnchorElement>('a.nav-link');
    if (link && nav.contains(link)) {
      allowCommitClick = true;
      link.click();
      allowCommitClick = false;
    } else {
      preview = null;
      apply(currentLink());
    }
  }

  function onPressCancel(): void {
    if (!pressInfo) return;
    clearPressState();
    startLens();
  }

  function onClickCapture(event: MouseEvent): void {
    if (pressSuppress && !allowCommitClick) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (allowCommitClick) allowCommitClick = false;
  }

  function remeasure(): void {
    if (!destroyed) apply(currentLink(), true);
  }

  function destroy(): void {
    destroyed = true;
    controller.abort();
    cancelAnimationFrame(raf);
    window.clearTimeout(pressTimer);
    window.clearTimeout(suppressTimer);
    clearPressState();
    lens.classList.remove('is-moving');
    if (lensFrost) lensFrost.style.filter = '';
    wobble?.setAttribute('scale', '0');
    lens.style.removeProperty('--nav-lens-o');
  }

  links.addEventListener('pointerover', onPointerOver, { signal });
  links.addEventListener('pointerleave', onPointerLeave, { signal });
  links.addEventListener('focusin', onFocusIn, { signal });
  links.addEventListener('focusout', onFocusOut, { signal });
  nav.addEventListener('pointerdown', onPressDown, { signal });
  window.addEventListener('pointermove', onPressMove, { signal, passive: true });
  window.addEventListener('pointerup', onPressUp, { signal, passive: true });
  window.addEventListener('pointercancel', onPressCancel, { signal });
  window.addEventListener('blur', onPressCancel, { signal });
  nav.addEventListener('click', onClickCapture, { signal, capture: true });
  nav.addEventListener('dragstart', (event) => event.preventDefault(), {
    signal,
  });
  nav.addEventListener('selectstart', (event) => event.preventDefault(), {
    signal,
  });
  for (const link of navLinks) link.draggable = false;

  if (activeLink) apply(activeLink, true);
  else hide();

  return { remeasure, destroy };
}
