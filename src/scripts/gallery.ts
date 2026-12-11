/**
 * Home / photo-gallery interactions.
 *
 * Extracted from index.astro. Handles the gallery nav/watermark, horizontal
 * rows, theme buttons, photo-wall IntersectionObserver and the gallery
 * lightbox/dialog keyboard behaviour.
 */

if (!(window as any).__galleryPageScriptInitialized) {
  (window as any).__galleryPageScriptInitialized = true;

  let navScrollHandler: (() => void) | null = null;
  let navRafId = 0;
  let galleryHero: HTMLElement | null = null;
  let galleryHeroBottom = 0;
  let galleryResizeHandler: (() => void) | null = null;
  let galleryRevealObserver: IntersectionObserver | null = null;
  let galleryWallTimers: number[] = [];
  let galleryWallSectionCount = 0;
  const completedWallSections = new Set<HTMLElement>();
  let lightboxOpen = false;
  let lightboxItems: { full: string; caption: string }[] = [];
  let lightboxIndex = 0;
  let lightboxLastFocus: HTMLElement | null = null;

  function syncThemeButtons() {
    const mode = document.documentElement.getAttribute('data-theme') || 'light';
    document.querySelectorAll<HTMLElement>('[data-gallery-theme]').forEach(button => {
      const active = button.dataset.galleryTheme === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll<HTMLElement>('.theme-option').forEach(button => {
      button.classList.toggle('active', button.getAttribute('data-theme') === mode);
    });
  }

  function applyTheme(mode: string) {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const effective = mode === 'auto' ? (prefersDark ? 'dark' : 'light') : mode;
    localStorage.setItem('theme', mode);
    localStorage.setItem('theme-user', '1');
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.classList.remove('dark', 'light');
    document.documentElement.classList.add(effective);
    syncThemeButtons();
  }

  function measureGalleryHero() {
    galleryHero = document.querySelector<HTMLElement>('.gallery-hero');
    if (!galleryHero) {
      galleryHeroBottom = 0;
      return;
    }
    // Cache the document-space bottom once; scrolling then only reads
    // window.scrollY instead of forcing a layout through getBoundingClientRect.
    galleryHeroBottom = galleryHero.getBoundingClientRect().bottom + window.scrollY;
  }

  function updateGalleryNav() {
    if (!document.body.classList.contains('gallery-mode')) return;
    document.body.classList.toggle('gallery-nav-visible', window.scrollY > 24);

    if (!galleryHero || !document.contains(galleryHero)) measureGalleryHero();
    const heroBottom = galleryHeroBottom - window.scrollY;
    const fadeDistance = Math.min(280, Math.max(160, window.innerHeight * 0.3));
    const watermarkProgress = heroBottom >= 0
      ? 0
      : Math.min(1, -heroBottom / fadeDistance);
    document.body.style.setProperty(
      '--gallery-watermark-progress',
      watermarkProgress.toFixed(3),
    );
  }

  function updateRowControls(row: HTMLElement) {
    const section = row.closest('.gallery-section');
    if (!section) return;
    const prev = section.querySelector<HTMLButtonElement>('[data-gallery-scroll="-1"]');
    const next = section.querySelector<HTMLButtonElement>('[data-gallery-scroll="1"]');
    const max = row.scrollWidth - row.clientWidth;
    if (prev) prev.disabled = row.scrollLeft <= 4;
    if (next) next.disabled = row.scrollLeft >= max - 4;
  }

  function markGalleryWallReady() {
    if (!document.body.classList.contains('gallery-mode')) return;
    document.body.classList.add('gallery-wall-ready');
  }

  function completeGalleryWallSection(section: HTMLElement) {
    completedWallSections.add(section);
    if (galleryWallSectionCount > 0 &&
        completedWallSections.size >= galleryWallSectionCount) {
      markGalleryWallReady();
    }
  }

  function initGalleryReveal() {
    if (galleryRevealObserver) return;

    const sections = [...document.querySelectorAll<HTMLElement>('.gallery-section')];
    const cards = document.querySelectorAll<HTMLElement>('.gallery-card');
    galleryWallSectionCount = sections.length;

    // Reduced motion / missing IO: no entrance motion at all.
    if (!('IntersectionObserver' in window) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      sections.forEach(section => section.classList.add('is-revealed'));
      cards.forEach(card => card.classList.add('is-visible', 'is-instant'));
      sections.forEach(section => completeGalleryWallSection(section));
      return;
    }

    // f-g-s reveals a block when its top is 200px above the viewport bottom.
    // Animate only the cards that are actually visible when the row first
    // appears; all other cards are made visible immediately, so scrolling a
    // row to the right never introduces a second fade-in.
    const revealSection = (section: HTMLElement, animate: boolean) => {
      if (section.dataset.wallTracked === 'true') return;
      section.dataset.wallTracked = 'true';
      section.classList.add('is-revealed');

      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      let anyAnimatedCard = false;

      section.querySelectorAll<HTMLElement>('.gallery-card-slot').forEach(slot => {
        const card = slot.querySelector<HTMLElement>('.gallery-card');
        if (!card) return;
        const rect = slot.getBoundingClientRect();
        const visible = rect.right > 0 &&
          rect.left < viewportWidth &&
          rect.bottom > 0 &&
          rect.top < viewportHeight;
        card.classList.add('is-visible');
        if (!animate || !visible) {
          card.classList.add('is-instant');
        } else {
          anyAnimatedCard = true;
        }
      });

      // Card motion: 2.2s. The rise row adds up to 0.5s stagger.
      // If only the section head is visible, wait for its 1.2s reveal.
      const delay = anyAnimatedCard
        ? (section.dataset.reveal === 'rise' ? 2780 : 2280)
        : 1280;
      const timer = window.setTimeout(() => {
        completeGalleryWallSection(section);
      }, delay);
      galleryWallTimers.push(timer);
    };

    galleryRevealObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const section = entry.target as HTMLElement;
        const index = sections.indexOf(section);

        // If a fast scroll jumps over a row, still resolve that row so the
        // completion gate cannot get stuck. Its off-screen cards are instant.
        for (let i = 0; i < index; i += 1) {
          revealSection(sections[i], false);
        }
        revealSection(section, true);
        galleryRevealObserver?.unobserve(section);
      }
    }, {
      rootMargin: '0px 0px -200px 0px',
      threshold: 0.01,
    });

    sections.forEach(section => galleryRevealObserver?.observe(section));
  }

  function initGalleryPage() {
    const page = document.querySelector('.gallery-page');
    if (!page) return;

    measureGalleryHero();
    updateGalleryNav();
    initGalleryReveal();
    if (!navScrollHandler) {
      navScrollHandler = () => {
        if (navRafId) return;
        navRafId = requestAnimationFrame(() => {
          navRafId = 0;
          updateGalleryNav();
        });
      };
      window.addEventListener('scroll', navScrollHandler, { passive: true });
    }
    if (!galleryResizeHandler) {
      galleryResizeHandler = () => {
        measureGalleryHero();
        updateGalleryNav();
      };
      window.addEventListener('resize', galleryResizeHandler, { passive: true });
    }

    document.querySelectorAll<HTMLElement>('[data-gallery-row]').forEach(row => {
      if (row.dataset.galleryBound === 'true') return;
      row.dataset.galleryBound = 'true';
      row.addEventListener('scroll', () => updateRowControls(row), { passive: true });
      updateRowControls(row);
    });

    syncThemeButtons();
  }

  function openLightbox(cards: HTMLElement[], index: number) {
    const lightbox = document.querySelector<HTMLElement>('#gallery-lightbox');
    if (!lightbox) return;

    lightboxItems = cards.map(card => ({
      full: card.dataset.full || '',
      caption: card.dataset.caption || '',
    }));
    lightboxIndex = index;
    lightboxOpen = true;
    lightboxLastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
    document.documentElement.style.overflow = 'hidden';
    updateLightbox();
    lightbox.querySelector<HTMLButtonElement>('.gallery-lightbox-close')?.focus();
  }

  function updateLightbox() {
    const item = lightboxItems[lightboxIndex];
    if (!item) return;
    const image = document.querySelector<HTMLImageElement>('#gallery-lightbox-image');
    const caption = document.querySelector<HTMLElement>('#gallery-lightbox-caption-text');
    const counter = document.querySelector<HTMLElement>('#gallery-lightbox-counter');
    if (image) {
      image.src = item.full;
      image.alt = item.caption;
    }
    if (caption) caption.textContent = item.caption;
    if (counter) {
      counter.textContent = `${String(lightboxIndex + 1).padStart(2, '0')} / ${String(lightboxItems.length).padStart(2, '0')}`;
    }
    for (const offset of [1, -1]) {
      const preload = lightboxItems[(lightboxIndex + offset + lightboxItems.length) % lightboxItems.length];
      if (preload?.full) {
        const nextImage = new Image();
        nextImage.src = preload.full;
      }
    }
  }

  function moveLightbox(direction: number) {
    if (!lightboxOpen || lightboxItems.length === 0) return;
    lightboxIndex = (lightboxIndex + direction + lightboxItems.length) % lightboxItems.length;
    updateLightbox();
  }

  function closeLightbox() {
    const lightbox = document.querySelector<HTMLElement>('#gallery-lightbox');
    if (!lightbox) return;
    const wasOpen = lightboxOpen;
    lightboxOpen = false;
    lightboxItems = [];
    lightbox.classList.remove('is-open');
    lightbox.setAttribute('aria-hidden', 'true');
    document.documentElement.style.overflow = '';
    if (wasOpen && lightboxLastFocus && document.contains(lightboxLastFocus)) {
      lightboxLastFocus.focus();
    }
    lightboxLastFocus = null;
  }

  function cleanupGalleryPage() {
    if (navScrollHandler) {
      window.removeEventListener('scroll', navScrollHandler);
      navScrollHandler = null;
    }
    if (navRafId) {
      cancelAnimationFrame(navRafId);
      navRafId = 0;
    }
    if (galleryResizeHandler) {
      window.removeEventListener('resize', galleryResizeHandler);
      galleryResizeHandler = null;
    }
    galleryHero = null;
    galleryHeroBottom = 0;
    galleryWallTimers.forEach(timer => clearTimeout(timer));
    galleryWallTimers = [];
    completedWallSections.clear();
    galleryWallSectionCount = 0;
    galleryRevealObserver?.disconnect();
    galleryRevealObserver = null;
    document.querySelectorAll<HTMLElement>('.gallery-section').forEach(section => {
      delete section.dataset.wallTracked;
    });
    document.body.classList.remove('gallery-nav-visible', 'gallery-wall-ready');
    document.body.style.removeProperty('--gallery-watermark-progress');
    if (lightboxOpen) closeLightbox();
  }

  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const themeButton = target.closest('[data-gallery-theme]') as HTMLElement | null;
    if (themeButton) {
      event.preventDefault();
      applyTheme(themeButton.dataset.galleryTheme || 'auto');
      return;
    }

    const scrollButton = target.closest('[data-gallery-scroll]') as HTMLElement | null;
    if (scrollButton) {
      event.preventDefault();
      const direction = Number(scrollButton.dataset.galleryScroll);
      const row = scrollButton.closest('.gallery-section')?.querySelector<HTMLElement>('[data-gallery-row]');
      if (row) {
        row.scrollBy({ left: direction * Math.max(280, row.clientWidth * 0.8), behavior: 'smooth' });
      }
      return;
    }

    const card = target.closest('[data-gallery-item]') as HTMLElement | null;
    if (card) {
      event.preventDefault();
      const row = card.closest('[data-gallery-row]');
      if (!row) return;
      const cards = [...row.querySelectorAll<HTMLElement>('[data-gallery-item]')];
      openLightbox(cards, cards.indexOf(card));
      return;
    }

    if (target.closest('[data-gallery-close]')) {
      event.preventDefault();
      closeLightbox();
      return;
    }

    if (target.closest('[data-gallery-prev]')) {
      event.preventDefault();
      moveLightbox(-1);
      return;
    }

    if (target.closest('[data-gallery-next]')) {
      event.preventDefault();
      moveLightbox(1);
    }
  });

  document.addEventListener('keydown', event => {
    if (!lightboxOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeLightbox();
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveLightbox(-1);
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveLightbox(1);
      return;
    }

    if (event.key === 'Tab') {
      const lightbox = document.querySelector<HTMLElement>('#gallery-lightbox');
      if (!lightbox) return;
      const focusable = [...lightbox.querySelectorAll<HTMLElement>('button:not([disabled])')];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  const themeObserver = new MutationObserver(syncThemeButtons);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });

  document.addEventListener('astro:page-load', initGalleryPage);
  document.addEventListener('astro:before-swap', cleanupGalleryPage);
  initGalleryPage();
}
