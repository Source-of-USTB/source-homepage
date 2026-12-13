import { setupLens, type LensController } from './liquid-nav/lens';

const TOP_GLASS = 8;

/**
 * Scroll-driven liquid-glass split for the site nav bar.
 *
 * The lens/press/drag logic lives in `liquid-nav/lens.ts`; this file owns the
 * scroll state, geometry, top-only flat state, top wash and lifecycle.
 */
function setup(nav: HTMLElement): () => void {
  const linksNode = nav.querySelector<HTMLElement>('.nav-links');
  const lensNode = nav.querySelector<HTMLElement>('[data-nav-lens]');
  const spotNode = nav.querySelector<HTMLElement>('[data-nav-spot]');
  const leadNode = nav.querySelector<HTMLElement>('[data-nav-lead]');
  const trailNode = nav.querySelector<HTMLElement>('[data-nav-trail]');
  if (!linksNode || !lensNode || !spotNode || !leadNode || !trailNode) {
    return () => {};
  }

  const links: HTMLElement = linksNode;
  const lensEl: HTMLElement = lensNode;
  const spot: HTMLElement = spotNode;
  const lead: HTMLElement = leadNode;
  const trail: HTMLElement = trailNode;
  const root = nav.closest<HTMLElement>('.capsule-nav') ?? nav;
  const topwash = document.querySelector<HTMLElement>('.nav-topwash');

  const controller = new AbortController();
  const { signal } = controller;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = window.matchMedia('(max-width: 760px)');

  let lens: LensController | null = null;
  let want = 0;
  let shown = 0;
  let splitRaf = 0;
  let splitLast = 0;
  let snapTimer = 0;
  let scrollRaf = 0;
  let settleTimer = 0;
  let lastY = window.scrollY;
  let destroyed = false;

  function measureLayout(): void {
    const shellW = nav.clientWidth;
    const leadW = lead.offsetWidth;
    const trailW = trail.offsetWidth;
    const spotW = spot.offsetWidth;
    if (shellW === 0 || spotW === 0) return;

    nav.style.setProperty('--nav-spot-w', `${spotW}px`);
    nav.style.setProperty('--nav-lead-x0', '14px');
    nav.style.setProperty(
      '--nav-lead-x1',
      `${((shellW - spotW) / 2 - leadW - 16).toFixed(2)}px`,
    );
    nav.style.setProperty(
      '--nav-trail-x0',
      `${(shellW - 14 - trailW).toFixed(2)}px`,
    );
    nav.style.setProperty(
      '--nav-trail-x1',
      `${((shellW + spotW) / 2 + 16).toFixed(2)}px`,
    );
    nav.style.setProperty('--nav-links-x', `${14 + leadW + 14}px`);
  }

  function renderSplit(): void {
    nav.style.setProperty('--liquid-split', shown.toFixed(4));
    root.classList.toggle('is-split', shown > 0.5);
  }

  function splitFrame(now: number): void {
    const dt = splitLast ? Math.min(0.05, (now - splitLast) / 1000) : 1 / 60;
    splitLast = now;
    shown += (want - shown) * Math.min(1, dt * 12);
    if (Math.abs(want - shown) < 0.002) shown = want;
    renderSplit();

    if (shown !== want) {
      splitRaf = requestAnimationFrame(splitFrame);
    } else {
      splitRaf = 0;
      splitLast = 0;
    }
  }

  function startSplit(): void {
    if (splitRaf) return;
    splitLast = 0;
    splitRaf = requestAnimationFrame(splitFrame);
  }

  function setSplitWant(value: number, immediate = false): void {
    want = mobile.matches ? 0 : Math.max(0, Math.min(1, value));

    if (immediate || reduced.matches) {
      shown = want;
      cancelAnimationFrame(splitRaf);
      splitRaf = 0;
      splitLast = 0;
      renderSplit();
      return;
    }

    startSplit();
  }

  function snapSoon(): void {
    clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => {
      if (!destroyed) setSplitWant(Math.round(want));
    }, 180);
  }

  function closeSplit(): void {
    if (want !== 0) setSplitWant(0);
  }

  function updateWash(): void {
    if (!topwash) return;
    topwash.style.opacity = String(Math.min(1, window.scrollY / 140));
  }

  function updateTop(): void {
    root.classList.toggle('is-top', window.scrollY <= TOP_GLASS);
  }

  function tickScroll(): void {
    const y = window.scrollY;
    const dy = y - lastY;
    lastY = y;
    updateWash();
    updateTop();

    if (mobile.matches) {
      if (want !== 0) setSplitWant(0);
      return;
    }

    if (y < 24) {
      if (want !== 0) setSplitWant(0);
      return;
    }

    const next = Math.max(0, Math.min(1, want + dy / 160));
    if (next !== want) {
      setSplitWant(next);
      snapSoon();
    }
  }

  function onScroll(): void {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      if (!destroyed) tickScroll();
    });
  }

  function remeasure(): void {
    measureLayout();
    updateTop();
    if (mobile.matches) setSplitWant(0, true);
    else renderSplit();
    lens?.remeasure();
  }

  window.addEventListener('resize', remeasure, { signal, passive: true });
  window.addEventListener('scroll', onScroll, { signal, passive: true });

  root.addEventListener(
    'pointerenter',
    (event) => {
      if (event.pointerType === 'mouse') closeSplit();
    },
    { signal },
  );

  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || event.clientY >= 90) return;

      // Keep the split while visiting the logo/theme islands or the page spot;
      // only moving into the empty top strip re-joins the bar.
      const target = event.target as Element | null;
      if (
        target?.closest(
          '[data-nav-lead], [data-nav-trail], [data-nav-spot]',
        )
      ) {
        return;
      }

      closeSplit();
    },
    { signal, passive: true },
  );

  nav.addEventListener(
    'focusin',
    (event) => {
      const target = event.target as Element | null;
      if (
        target?.closest(
          '[data-nav-lead], [data-nav-trail], [data-nav-spot]',
        )
      ) {
        return;
      }
      closeSplit();
    },
    { signal },
  );

  spot.addEventListener(
    'pointerdown',
    (event) => {
      // Mouse clicks on the page pill should be inert; only touch/pen taps
      // dismiss the split (matching the reference's first-tap-to-close).
      if (event.pointerType === 'mouse') return;
      if (shown > 0.5) {
        event.preventDefault();
        closeSplit();
      }
    },
    { signal },
  );

  let observer: ResizeObserver | null = null;
  if ('ResizeObserver' in window) {
    observer = new ResizeObserver(remeasure);
    observer.observe(nav);
    observer.observe(links);
    observer.observe(lead);
    observer.observe(trail);
    observer.observe(spot);
  }

  measureLayout();
  updateWash();
  updateTop();
  lastY = window.scrollY;
  setSplitWant(0, true);

  lens = setupLens({
    nav,
    links,
    lens: lensEl,
    root,
    isSplit: () => root.classList.contains('is-split'),
  });

  // Fonts and the View Transition can change/settle link geometry after init.
  const settle = () => {
    if (destroyed) return;
    measureLayout();
    lens?.remeasure();
  };
  requestAnimationFrame(() => requestAnimationFrame(settle));
  settleTimer = window.setTimeout(settle, 450);
  document.fonts?.ready.then(settle);

  return () => {
    destroyed = true;
    lens?.destroy();
    controller.abort();
    observer?.disconnect();
    cancelAnimationFrame(splitRaf);
    cancelAnimationFrame(scrollRaf);
    window.clearTimeout(settleTimer);
    window.clearTimeout(snapTimer);
    root.classList.remove('is-split', 'is-top');
  };
}

let currentNav: HTMLElement | null = null;
let teardown: (() => void) | null = null;

function init(): void {
  const nav = document.querySelector<HTMLElement>('[data-liquid-nav]');

  if (!nav) {
    teardown?.();
    teardown = null;
    currentNav = null;
    return;
  }

  if (currentNav === nav && teardown) return;

  teardown?.();
  currentNav = nav;
  teardown = setup(nav);
}

function destroy(): void {
  teardown?.();
  teardown = null;
  currentNav = null;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', destroy);
