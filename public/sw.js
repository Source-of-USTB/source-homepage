/* =============================================================================
 * 索思科技协会 — Service Worker（弱网络静态缓存优化）v7
 *
 * 参考东方钟鼎铭例会的低网络优化：
 *   · 预缓存核心页面及其 hashed JS/CSS
 *   · 静态资源二次访问直接命中本地缓存
 *   · 命中缓存时立即返回，并在后台静默刷新（stale-while-revalidate）
 *   · 页面导航网络优先；断网时回退到已缓存的页面或首页
 *   · 只缓存 GET、同源、健康（2xx + 正确 Content-Type）的响应
 *   · 不缓存 /sw.js 自身，也不缓存跨域请求
 *
 * 更新规则：
 *   更新缓存策略或预缓存资源时递增 CACHE 版本，activate 会清掉旧缓存。
 *   Astro 的 /_astro/* 资源自带内容哈希，更新后自然换 URL。
 * ========================================================================== */
const CACHE = 'source-homepage-static-v7';

// 核心页面和稳定资源：安装时预取，保证断网/弱网时至少能进入站点。
// 路径与导航配置保持一致，包含资源页及各个题库，兼容带尾斜杠的请求。
// 刷题分块由 Vite 输出到 /_astro/*.js，走下面的静态缓存策略；页面本身在此预取。
const CORE_ASSETS = [
  '/',
  '/about',
  '/members',
  '/blogs',
  '/resources',
  '/resources/maogai',
  '/resources/xigai',
  '/logo.png',
  '/logo.svg',
  '/images/brand/SourceLogoString_v3.svg',
  '/gallery/hero-autumn-2026.webp',
];

const STATIC_PREFIXES = [
  '/_astro/',
  '/images/',
  '/gallery/',
  '/palette/',
  '/vendor/',
  '/planet/',
];

const STATIC_ROOT_FILES = new Set([
  '/logo.png',
  '/logo.svg',
  '/logo-full.svg',
  '/favicon.ico',
  '/favicon.svg',
]);

function isStaticPath(pathname) {
  return (
    STATIC_PREFIXES.some(prefix => pathname.startsWith(prefix)) ||
    STATIC_ROOT_FILES.has(pathname)
  );
}

// Collect the page's hashed JS/CSS so a precached page also works offline on
// the first visit, before the user has navigated around while controlled.
function extractPageAssets(html) {
  const assets = new Set();
  const pattern = /(?:src|href)="(\/_astro\/[^"]+\.(?:js|css))"/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    assets.add(match[1]);
  }
  return [...assets];
}

async function cachePageAssets(cache, html) {
  await Promise.all(
    extractPageAssets(html).map(async asset => {
      try {
        const response = await fetch(asset, { cache: 'reload' });
        if (isCacheableStatic(response, new URL(asset, self.location.origin).pathname)) {
          await cache.put(asset, response);
        }
      } catch {
        // A single asset failure must not block the SW install.
      }
    }),
  );
}

function isHtmlResponse(response) {
  if (!response || !response.ok || response.status !== 200) return false;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  return type.startsWith('text/html') || type.startsWith('application/xhtml');
}

// 弱网/下载中断可能得到半截资源或错误页；只允许健康的静态响应进缓存。
function isCacheableStatic(response, pathname) {
  if (!response || !response.ok || response.status !== 200) return false;
  if (response.type === 'opaque') return false;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (!type) return false;

  if (/\.js$/i.test(pathname)) return type.includes('javascript');
  if (/\.css$/i.test(pathname)) return type.startsWith('text/css');
  if (/\.(png|jpe?g|webp|avif|gif|svg|ico)$/i.test(pathname)) return type.startsWith('image/');
  if (/\.(woff2?|ttf|otf)$/i.test(pathname)) {
    return /font|woff|truetype|opentype/.test(type);
  }
  if (/\.json$/i.test(pathname)) return type.includes('json') || type.includes('text/plain');
  if (/\.(bin|wasm)$/i.test(pathname)) {
    return type.includes('octet-stream') || type.includes('wasm');
  }
  return true;
}

// ClientRouter 用 fetch 取下一页时不是 navigate 模式，因此按「无扩展名的页面
// 路径」也识别为页面请求，这样弱网/断网下的站内跳转仍能走缓存。
function isPageRequest(request, url) {
  if (request.mode === 'navigate') return true;
  const accept = (request.headers.get('accept') || '').toLowerCase();
  if (accept.includes('text/html')) return true;
  if (url.pathname === '/sw.js') return false;
  if (/\.[a-z0-9]+$/i.test(url.pathname)) return false;
  return true;
}

async function refreshStatic(cache, request) {
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    const pathname = new URL(request.url).pathname;
    if (isCacheableStatic(response, pathname)) {
      await cache.put(request, response.clone());
    }
  } catch {
    // 弱网后台刷新失败：保留旧缓存，不影响本次访问。
  }
}

async function handleStatic(event, request) {
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  let hit = await cache.match(request);

  if (hit && !isCacheableStatic(hit, url.pathname)) {
    await cache.delete(request);
    hit = null;
  }

  if (hit) {
    // 先返回缓存；后台静默刷新，服务器更新后下一次访问自动自愈。
    event.waitUntil(refreshStatic(cache, request));
    return hit;
  }

  try {
    const response = await fetch(request);
    if (isCacheableStatic(response, url.pathname)) {
      event.waitUntil(cache.put(request, response.clone()));
    }
    return response;
  } catch (error) {
    // 弱网/断网兜底：忽略查询串，尽量给一个可用的旧资源。
    const fallback = await cache.match(request, { ignoreSearch: true });
    if (fallback) return fallback;
    throw error;
  }
}

async function handlePage(event, request) {
  const cache = await caches.open(CACHE);

  try {
    const response = await fetch(request);
    if (isHtmlResponse(response)) {
      event.waitUntil(cache.put(request, response.clone()));
    }
    return response;
  } catch {
    const exact = await cache.match(request);
    if (exact) return exact;

    // 兼容 /about 与 /about/ 两种缓存键。
    const pathname = new URL(request.url).pathname;
    const alternate = pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : `${pathname}/`;
    const alternateHit = await cache.match(alternate);
    if (alternateHit) return alternateHit;

    // 请求页尚未缓存时，至少回退到预缓存的首页。
    const home = await cache.match('/');
    if (home) return home;

    return new Response('Offline', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        CORE_ASSETS.map(async asset => {
          try {
            const response = await fetch(asset, { cache: 'reload' });
            const pathname = new URL(asset, self.location.origin).pathname;

            if (isHtmlResponse(response)) {
              const html = await response.clone().text();
              await cache.put(asset, response);
              await cachePageAssets(cache, html);
              return;
            }

            if (isCacheableStatic(response, pathname)) {
              await cache.put(asset, response);
            }
          } catch {
            // 任意一条预缓存失败都跳过，不影响 SW 安装。
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter(key => key !== CACHE).map(key => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;

  // Range 请求（视频/大文件）不缓存，避免写入 206 半截响应。
  if (request.headers.has('range')) return;

  if (isStaticPath(url.pathname)) {
    event.respondWith(handleStatic(event, request));
    return;
  }

  if (isPageRequest(request, url)) {
    event.respondWith(handlePage(event, request));
  }
});
