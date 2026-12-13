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

## Member data

`src/data/planet/` and `public/planet/avatars/` are synced from
[Planet-Source-of-USTB](https://github.com/Source-of-USTB/Planet-Source-of-USTB).
The GitHub Actions workflow `.github/workflows/sync-planet.yml` runs
`npm run sync:planet` every 6 hours.
