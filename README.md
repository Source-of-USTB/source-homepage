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
```

## Routes

| Route | Page |
| --- | --- |
| `/` | Home / photo archive |
| `/about` | Association introduction |
| `/members` | Member directory and blog feeds |
| `/blogs` | Aggregated member posts |
| `/tags` | Local blog tag index |
| `/photos/group` | 合照 / 团体照 archive |
| `/photos/activity` | 活动照 archive |
| `/photos/single` | 个人照 archive |
| `/gallery` | Redirects to `/` |

The default colour mode is **light**. `Auto` (follow the system/device clock)
and `Dark` are opt-in and persist only after the user explicitly selects them
from the theme controls.

Local blog content is read from `src/content/blog` (currently empty); the
`/members` and `/blogs` pages use the mirrored feed data under
`src/data/planet`.

## Project structure

```text
src/
  pages/
    index.astro             Home gallery markup
    about.astro             Association page
    members.astro           Member feeds
    blogs.astro             Aggregated posts
    photos/[category].astro Photo archive pages
    [...slug].astro         Local blog post route
  layouts/
    BaseLayout.astro        HTML shell, theme bootstrap and shared widgets
  components/
    Navigation.astro        Capsule navigation
    Footer.astro            Site footer
    PageReveal.astro        Page-load reveal/transition state
    SmoothScroll.astro      Hash-link scrolling with f-g-s easing
    HomeLanding.astro       First-load flame icon and scroll lock
    Companion.astro         Sakana companion widget
    BackToTop.astro
    Lightbox.astro
    PaletteTheme.astro      PaletteNet colour controls
    ReadingProgress.astro
    TableOfContents.astro
    CodeBlockCopy.astro
  styles/
    global.css              Theme tokens, base styles, watermark, shell
    motion.css              Page-load and photo-wall motion
    gallery.css             Home gallery layout
    photo-archive.css       Per-category photo archive pages
    home-landing.css        First-load flame animation
    sakana.css              Vendored Sakana widget CSS
    callout.css             GitHub-style markdown alerts
    code-block.css          Code block presentation
  scripts/
    gallery.ts              Home gallery UI, observers and lightbox
  utils/
    gallery.ts              Shared photo-category manifest
  data/
    gallery.json            Home photo wall manifest
    planet/                 Synced member/blog feed data
  content.config.ts         Astro content collections
public/
  gallery/                  Home photo wall images
  images/brand/             Brand line art
  images/live2d/            Companion artwork
  vendor/sakana.min.js      Vendored Sakana library (ISC)
  palette/                  PaletteNet runtime/model data
  planet/avatars/           Synced member avatars
```

## Member data

`src/data/planet/` and `public/planet/avatars/` are synced from
[Planet-Source-of-USTB](https://github.com/Source-of-USTB/Planet-Source-of-USTB).
The GitHub Actions workflow `.github/workflows/sync-planet.yml` runs
`npm run sync:planet` every 6 hours.
