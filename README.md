# 索思科技协会 Official Website

Astro static site for the Source of USTB association. The public site is built
around a photo-archive Home page, association pages and a member feed
aggregator.

## Commands

```bash
npm install
npm run dev      # local development
npm run check    # Astro type/content checks
npm run build    # check + static build to dist/
npm run preview  # preview the build
npm run sync:planet  # refresh member/blog feed data
npm run split:quiz -- <input.json> <out-dir>  # split a bank into chunks
```

## Routes

| Route | Page |
| --- | --- |
| `/` | Home / photo archive |
| `/about` | Association introduction |
| `/members` | Member directory and blog feeds |
| `/blogs` | Aggregated member posts (search + pagination) |
| `/tags` | Local blog tag index |
| `/photos/group` | 合照 / 团体照 archive |
| `/photos/activity` | 活动照 archive |
| `/photos/single` | 个人照 archive |
| `/quiz` | 刷题巩固（顺序 / 随机 / 错题本，自动翻页，题目回看，弱网缓存） |
| `/gallery` | Redirects to `/` |

The default colour mode is **light**. `Auto` (follow the system/device clock)
and `Dark` are opt-in and persist only after the user explicitly selects them
from the theme controls.

Local blog content is read from `src/content/blog` (currently empty); the
`/members` and `/blogs` pages use the mirrored feed data under
`src/data/planet`.

`/blogs` keeps all posts in the static HTML and paginates 10 per page in the
browser; the search field filters titles, authors and post text across the whole
feed. The current query and page are mirrored into `?q=&page=` for sharing and
reloading.

Quiz practice can auto-advance after a correct answer (remembered in local
storage). Result pages review all / only-correct / only-wrong questions without
re-running the session; history records now keep both correct and wrong
snapshots so historical detail supports the same filters.

The top navigation uses a scroll-driven liquid-glass split: at the top of the
page it is a flat, unblurred rim; once scrolled it becomes the frosted capsule,
then splits into the logo, current-page pill and controls. The active pill uses
the Members card's second-deepest shade in both light and dark mode. Its lens
also squashes during fast travel, blooms/dissolves on press-and-hold, wobbles
while moving, and supports drag-to-commit routes with page-wide selection
suppression while the pointer is down.

## Project structure

```text
src/
  pages/
    index.astro             Home gallery markup
    about.astro             Association page
    members.astro           Member feeds
    blogs.astro             Aggregated posts
    photos/[category].astro Photo archive pages
    quiz.astro              Quiz landing/session page composition
    [...slug].astro         Local blog post route
  layouts/
    BaseLayout.astro        HTML shell, theme bootstrap and shared widgets
  components/
    Navigation.astro        Capsule navigation
    Footer.astro            Site footer
    PageReveal.astro        Page-load reveal/transition state
    ServiceWorker.astro     Production-only service worker registration
    SmoothScroll.astro      Hash-link scrolling with f-g-s easing
    HomeLanding.astro       First-load flame icon and scroll lock
    Companion.astro         Sakana companion widget
    BackToTop.astro
    Lightbox.astro
    PaletteTheme.astro      PaletteNet colour controls
    ReadingProgress.astro
    TableOfContents.astro
    CodeBlockCopy.astro
    quiz/
      QuizHero.astro        Quiz header and status badge
      QuizStats.astro       Question counts by type
      QuizModeGrid.astro    Practice-mode section
      QuizModeCard.astro    Single practice-mode card
      QuizProgress.astro    Personal progress cards (completed/correct/...)
      QuizPractice.astro    Practice session shell and states
      QuizQuestionPanel.astro  Question, options and feedback
      QuizResultPanel.astro    Result summary and filterable question review
      QuizHistoryPanel.astro   Practice-history table and empty state
  styles/
    global.css              Theme tokens, base styles, watermark, shell
    motion.css              Page-load and photo-wall motion
    gallery.css             Home gallery layout
    photo-archive.css       Per-category photo archive pages
    home-landing.css        First-load flame animation
    sakana.css              Vendored Sakana widget CSS
    callout.css             GitHub-style markdown alerts
    code-block.css          Code block presentation
    blogs.css               Blogs search/pagination controls
    navigation.css          Site nav capsule, glass split, lens and mobile menu
    quiz-practice.css       Quiz shell/question UI
    quiz-result.css         Quiz score and filterable review table
    quiz-history.css        Practice-history table and mobile cards
  scripts/
    blogs.ts                Blogs search, pagination and URL state
    gallery.ts              Home gallery UI, observers and lightbox
    liquid-nav.ts           Nav split/lens controller (filter + press/drag)
    quiz-practice.ts        Quiz bootstrap and ClientRouter lifecycle
    quiz/
      controller.ts         Session/history orchestration
      view.ts               Quiz DOM rendering and element refs
      keyboard.ts           Quiz keyboard shortcuts
      session-utils.ts      Cursor, duration, mode labels, history record
      warmup.ts             Idle prefetch for the first sequential chunk
      history-view.ts       Practice-history table rendering
      progress-view.ts      Landing progress-card hydration
  utils/
    gallery.ts              Shared photo-category manifest
  data/
    gallery.json            Home photo wall manifest
    planet/                 Synced member/blog feed data
    quiz/                   Chunked banks, loader, planner and storage
  content.config.ts         Astro content collections
public/
  sw.js                     Weak-network static cache service worker
  gallery/                  Home photo wall images
  images/brand/             Brand line art
  images/live2d/            Companion artwork
  vendor/sakana.min.js      Vendored Sakana library (ISC)
  palette/                  PaletteNet runtime/model data
  planet/avatars/           Synced member avatars
```

## Quiz / 刷题

`/quiz` is the entry point for the 毛概 practice feature: sequential practice,
random practice and a local wrong book, 20 questions per session. The module is
self-contained under `src/data/quiz`, `src/components/quiz`,
`src/scripts/quiz`, `src/scripts/quiz-practice.ts` and
`src/styles/quiz-practice.css`; it does not read from any external app or
directory.

The default bank (`maogai`, 780 questions: 331 single / 226 multiple / 223 judge)
is split into a small manifest plus 16 chunks (50 per chunk, last one 30)
under
`src/data/quiz/banks/maogai/`. The loader uses `import.meta.glob`, so Vite emits
each chunk as a separate async module; a session only downloads the chunk or
chunks it needs. `src/data/quiz/index.ts` exposes a bank registry, so another
subject can be added by splitting its JSON and registering the new bank. See
[`src/data/quiz/README.md`](src/data/quiz/README.md) for the schema, the splitter
command and the bank registration steps.

The landing shows **我的进度** (completed questions, correct, wrong and
accuracy), hydrated from saved practice history. Clicking any card opens the
practice-history table — time, mode, question count, accuracy and question mix —
and each row can reopen the saved result page. History records are gzip-
compressed in `localStorage` and capped at the latest 120 entries; the wrong book
and sequential cursor stay in separate local keys.

The landing page warms the first sequential chunk while idle, and each finished
session prefetches the next chunk. The quiz page itself is precached by the
service worker together with its hashed JS/CSS; lazy chunks use the existing
`_astro` cache-first path.

## Weak-network cache

Production builds register `/sw.js` after the page loads. The service worker:

- precaches `/`, `/about`, `/members`, `/blogs`, `/quiz` and the core logo/hero
  assets, plus the hashed JS/CSS referenced by those pages
- serves same-origin static assets (`_astro`, images, gallery, palette, vendor,
  planet avatars) from cache first, then refreshes them in the background
- caches quiz chunks on demand as they are loaded from `/_astro/`
- fetches page HTML network-first and falls back to cached pages, then `/`, when
  the network is unavailable
- also handles the ClientRouter's HTML fetches, so client-side navigation works
  offline after a page has been visited
- refuses malformed/partial responses, cross-origin requests, Range requests and
  the service worker script itself

The worker is not registered during `npm run dev`. When changing `public/sw.js`
or its cache strategy, bump the `CACHE` version in that file.

## Member data

`src/data/planet/` and `public/planet/avatars/` are synced from
[Planet-Source-of-USTB](https://github.com/Source-of-USTB/Planet-Source-of-USTB).
The GitHub Actions workflow `.github/workflows/sync-planet.yml` runs
`npm run sync:planet` every 6 hours.
