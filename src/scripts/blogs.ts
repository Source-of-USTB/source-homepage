/**
 * Blogs index: client-side search + pagination.
 *
 * All posts stay in the static HTML (good for crawlers and no-JS), and this
 * controller only toggles visibility. State is mirrored into `?q=&page=` so a
 * filtered view can be shared or reloaded.
 */
const FALLBACK_PAGE_SIZE = 10;

interface BlogCard {
  element: HTMLElement;
  search: string;
}

function must<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing blogs element: ${selector}`);
  }
  return element;
}

function pageRange(
  current: number,
  total: number,
): Array<number | '…'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages]
    .filter((page) => page >= 1 && page <= total)
    .sort((a, b) => a - b);

  const result: Array<number | '…'> = [];
  let previous = 0;

  for (const page of sorted) {
    if (previous && page - previous > 1) {
      result.push('…');
    }
    result.push(page);
    previous = page;
  }

  return result;
}

class BlogsIndex {
  private readonly root: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly clearButton: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly pagination: HTMLElement;
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly pages: HTMLElement;
  private readonly cards: BlogCard[];
  private readonly pageSize: number;
  private readonly controller = new AbortController();
  private readonly signal = this.controller.signal;

  private query = '';
  private page = 1;
  private debounceTimer = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.input = must(root, '[data-blog-search]');
    this.clearButton = must(root, '[data-blog-clear]');
    this.status = must(root, '[data-blog-status]');
    this.empty = must(root, '[data-blog-empty]');
    this.pagination = must(root, '[data-blog-pagination]');
    this.prev = must(root, '[data-blog-prev]');
    this.next = must(root, '[data-blog-next]');
    this.pages = must(root, '[data-blog-pages]');

    this.cards = [...root.querySelectorAll<HTMLElement>('[data-blog-card]')].map(
      (element) => ({
        element,
        search: (element.textContent ?? '').toLowerCase(),
      }),
    );

    const size = Number.parseInt(root.dataset.pageSize ?? '', 10);
    this.pageSize =
      Number.isFinite(size) && size > 0 ? size : FALLBACK_PAGE_SIZE;

    this.readUrl();
    this.bind();
    this.render(true);
  }

  destroy(): void {
    this.controller.abort();
    window.clearTimeout(this.debounceTimer);
  }

  private readUrl(): void {
    const params = new URLSearchParams(window.location.search);
    this.query = (params.get('q') ?? '').trim();

    const requested = Number.parseInt(params.get('page') ?? '1', 10);
    this.page = Number.isFinite(requested) && requested > 0 ? requested : 1;

    this.input.value = this.query;
  }

  private bind(): void {
    this.input.addEventListener(
      'input',
      () => {
        window.clearTimeout(this.debounceTimer);
        this.debounceTimer = window.setTimeout(() => {
          this.query = this.input.value.trim();
          this.page = 1;
          this.render(true);
        }, 150);
      },
      { signal: this.signal },
    );

    this.clearButton.addEventListener(
      'click',
      () => {
        window.clearTimeout(this.debounceTimer);
        this.input.value = '';
        this.query = '';
        this.page = 1;
        this.render(true);
        this.input.focus();
      },
      { signal: this.signal },
    );

    this.prev.addEventListener(
      'click',
      () => this.goTo(this.page - 1, true),
      { signal: this.signal },
    );
    this.next.addEventListener(
      'click',
      () => this.goTo(this.page + 1, true),
      { signal: this.signal },
    );
  }

  private goTo(page: number, scroll: boolean): void {
    this.page = page;
    this.render(true);
    if (scroll) this.scrollToTop();

    // Page buttons are recreated on render; keep keyboard focus on the new
    // active page instead of dropping it back to <body>.
    this.pages
      .querySelector<HTMLButtonElement>('.blog-page-btn.is-active')
      ?.focus({ preventScroll: true });
  }

  private filteredCards(): BlogCard[] {
    if (!this.query) return this.cards;
    const query = this.query.toLowerCase();
    return this.cards.filter((card) => card.search.includes(query));
  }

  private render(updateUrl: boolean): void {
    const filtered = this.filteredCards();
    const totalPages = Math.max(1, Math.ceil(filtered.length / this.pageSize));

    this.page = Math.min(Math.max(1, this.page), totalPages);

    const start = (this.page - 1) * this.pageSize;
    const visible = new Set(
      filtered
        .slice(start, start + this.pageSize)
        .map((card) => card.element),
    );

    for (const card of this.cards) {
      card.element.hidden = !visible.has(card.element);
    }

    const hasResults = filtered.length > 0;
    this.empty.hidden = hasResults;
    this.pagination.hidden = totalPages <= 1;
    this.clearButton.hidden = this.query.length === 0;
    this.prev.disabled = this.page <= 1;
    this.next.disabled = this.page >= totalPages;

    this.empty.textContent = this.query
      ? `没有找到“${this.query}”相关的文章。`
      : '暂无文章。';

    const pageText =
      totalPages > 1 ? ` · 第 ${this.page} / ${totalPages} 页` : '';
    this.status.textContent = hasResults
      ? `共 ${filtered.length} 篇${pageText}`
      : this.query
        ? `没有找到“${this.query}”相关的文章`
        : '暂无文章';

    this.renderPages(totalPages);

    if (updateUrl) this.syncUrl();
  }

  private renderPages(totalPages: number): void {
    this.pages.replaceChildren();
    if (totalPages <= 1) return;

    for (const item of pageRange(this.page, totalPages)) {
      if (item === '…') {
        const ellipsis = document.createElement('span');
        ellipsis.className = 'blog-page-ellipsis';
        ellipsis.textContent = '…';
        this.pages.append(ellipsis);
        continue;
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'blog-page-btn';
      button.textContent = String(item);
      button.setAttribute('aria-label', `第 ${item} 页`);

      if (item === this.page) {
        button.classList.add('is-active');
        button.setAttribute('aria-current', 'page');
      }

      button.addEventListener(
        'click',
        () => {
          if (item === this.page) return;
          this.goTo(item, true);
        },
        { signal: this.signal },
      );

      this.pages.append(button);
    }
  }

  private syncUrl(): void {
    const url = new URL(window.location.href);

    if (this.query) url.searchParams.set('q', this.query);
    else url.searchParams.delete('q');

    if (this.page > 1) url.searchParams.set('page', String(this.page));
    else url.searchParams.delete('page');

    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`,
    );
  }

  private scrollToTop(): void {
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)')
      .matches
      ? 'auto'
      : 'smooth';

    this.root.scrollIntoView({ behavior, block: 'start' });
  }
}

let app: BlogsIndex | null = null;
let appRoot: HTMLElement | null = null;

function init(): void {
  const root = document.querySelector<HTMLElement>('[data-blog-index]');

  if (!root) {
    app?.destroy();
    app = null;
    appRoot = null;
    return;
  }

  if (app && appRoot === root) return;

  app?.destroy();
  appRoot = root;

  try {
    app = new BlogsIndex(root);
  } catch (error) {
    console.error('[blogs] initialization failed', error);
    app = null;
    appRoot = null;
  }
}

function destroy(): void {
  app?.destroy();
  app = null;
  appRoot = null;
}

if (!(window as any).__blogsPageInitialized) {
  (window as any).__blogsPageInitialized = true;
  document.addEventListener('astro:page-load', init);
  document.addEventListener('astro:before-swap', destroy);
}

init();
