# 索思科技协会官网 — 前序工作总结 / Agent 交接

生成日期：2026-12-16  
仓库：`/home/shizuru/dev/code/source-homepage`  
当前分支：`main`  
当前 HEAD：`b89ffb6`（工作区 clean）

> 这份文档总结前一阶段由我完成的工作，方便后续 agent 接手。
> 当前 HEAD 已合并其他贡献者的 quiz、liquid-glass nav、blog 搜索/分页等改动；
> 与本次总结直接相关的提交是：
> - `089b05c` — Default Palette to Light（照片归档、主页照片墙、主题、加载动画等）
> - `31093e8` — Added Weak Network Optimization through adding local cache（弱网 Service Worker，以及最后几轮主页/换色改动）
>
> 当前仓库无未提交修改；下面的文件路径均为当前实际路径。

---

## 1. 当前状态速览

- Astro 7 静态站点。
- `npm run build` 当前通过，构建 **10 个页面**。
- 当前路由包含：
  - `/`、`/about`、`/members`、`/blogs`、`/tags`、`/quiz`
  - `/photos/group`、`/photos/activity`、`/photos/single`
  - `/gallery` 重定向到 `/`
- 构建时仍会提示：

  ```text
  [WARN] [content] The collection "blog" does not exist or is empty.
  ```

  这是本地没有 blog collection 内容导致的既有警告，不是本次功能引入的回归。
- `README.md` 在 `b89ffb6` 被精简为 Commands + Member data；此前写过的弱网缓存文档已被删掉，细节可参考本文件和 `public/sw.js` 顶部注释。

---

## 2. 主页照片墙

相关文件：

- `src/pages/index.astro`
- `src/scripts/gallery.ts`
- `src/styles/gallery.css`
- `src/styles/motion.css`
- `src/utils/gallery.ts`

### 2.1 结构

- 主页保留三行横向照片墙：
  - `group`（合照）
  - `activity`（活动照）
  - `single`（个人照）
- 前两行使用水平滑入，第三行使用上升 + 0.1s 错峰。
- 每行标题栏含 `More →`，分别跳转：
  - `/photos/group`
  - `/photos/activity`
  - `/photos/single`

### 2.2 首次揭示与即时显示

- `initGalleryReveal()` 只观察 `.gallery-section`，不再逐张观察卡片。
- 某个 section 首次进入视口时：
  - section 增加 `.is-revealed`
  - 卡片增加 `.is-visible`
  - 不在当前视口内的卡片立刻增加 `.is-instant`
- `.is-instant` 的卡片和图片媒体层由 CSS 取消 transition，因此：
  - 横向向右滑动时新出现的照片**不会二次渐入**
  - 只有 section 首次出现时真正在视口内的卡片才播放动画
- 横向滚动按钮、拖拽、点击放大仍然保留。

### 2.3 背景 Logo 完成门控

最近一轮要求：三行照片墙动画没有全部完成之前，背景火焰 Logo 不能出现。

实现：

- `gallery.ts` 中增加 `gallery-wall-ready` 门控：
  - 每行首次揭示后按动画时长计时
  - 前两行：约 `2.28s`
  - 第三行（rise + stagger）：约 `2.78s`
  - 只露出 section head、没有卡片动画时：`1.28s`
  - 三行全部完成后才给 `body` 加 `gallery-wall-ready`
- 快速滚动跳过前面行时，会把跳过的行补标为已揭示/即时，防止门控永久卡住。
- `gallery.css` 中：

  ```css
  body.gallery-mode:not(.gallery-wall-ready) .site-watermark {
    opacity: 0 !important;
  }
  body.gallery-mode.gallery-wall-ready .site-watermark {
    transition: opacity 1.2s cubic-bezier(0.455, 0.03, 0.515, 0.955);
  }
  ```

- 门控打开后仍按原有滚动进度控制透明度，不是固定显示。
- `prefers-reduced-motion` 下不做渐入。
- `cleanupGalleryPage()` 会清理计时器、`completedWallSections`、`gallery-wall-ready` 和 `data-wall-tracked`。

> 注意：计时器数值和 `motion.css` 的动画时长绑定；如果后续修改照片墙动画时长，需要同步修改 `gallery.ts` 里的 `2280 / 2780 / 1280`。

---

## 3. 照片分类归档页

新增：

- `src/pages/photos/[category].astro`
- `src/utils/gallery.ts`
- `src/styles/photo-archive.css`

行为：

- `photoCategories` 来自共享的 gallery 数据，当前真实类别只有：
  - `group` — 合照（副标题标注「合照 · 团体照」）
  - `activity` — 活动照
  - `single` — 个人照
- 没有单独的「团体照」数据集；如果后续要独立页面，需要增加数据源和分类，而不是只改文案。
- 归档页：
  - 全宽布局，最大宽度 `1900px`
  - 4 列（1440px 左右），1600px 以上 5 列；1100px 以下 3 列；720px 以下 2 列；480px 以下 1 列
  - 不再显示大幅背景水印：`body.photo-archive-mode .site-watermark { display: none; }`
  - 不再渲染右侧 Sakana 人偶：`BaseLayout` 中 `showCompanion` 排除了 `photo-archive-mode`
  - 不再显示每张照片的「照片 + 数字」captions
  - Lightbox 编号 caption 也已移除
  - 照片点击仍打开全局 Lightbox；`Lightbox.astro` 支持 `[data-photo-lightbox]`、`data-full`、`data-caption`
- 如后续修改 `BaseLayout` 的 companion 条件，注意不要又让照片页出现摇摆人偶。

---

## 4. 主页加载动画、滚动与背景火焰

相关文件：

- `src/components/HomeLanding.astro`
- `src/styles/home-landing.css`
- `src/styles/motion.css`
- `src/styles/gallery.css`
- `src/layouts/BaseLayout.astro`
- `src/components/PageReveal.astro`

### 4.1 Logo 原地淡出

- 已移除早期的「Logo 移动到背景位置」平移效果。
- 当前首次主页加载时序：
  - `0–0.9s`：中央 Logo 绘制
  - `0.9–1.6s`：原地淡出（只用 opacity，无 transform/平移）
  - `1.6s`：Logo 元素移除，主页页面开始渐入
  - `1.6–2.8s`：页面 shell / hero / sidebar 渐入
  - `2.8s`：解除滚动锁
- 关键常量在 `HomeLanding.astro`：
  - `DRAW_DURATION = 900`
  - `FADE_DURATION = 700`
  - `PAGE_DELAY = 1600`
  - `PAGE_REVEAL_DURATION = 1200`
  - `LANDING_DURATION = 2800`
- CSS 变量 `--home-page-delay` / `--home-page-duration` 由脚本写到 body，`motion.css` 用它们延迟 `.gallery-page`、hero、sidebar 的 reveal。
- 加载期间 `body.home-landing .site-watermark` 强制隐藏，避免中央火焰和背景火焰同时出现。

### 4.2 每次进入主页强制回顶

- `BaseLayout` inline head script：
  - `history.scrollRestoration = 'manual'`
  - 首屏 `window.scrollTo(0,0)`
  - `pageshow`（bfcache）再次回顶
- `HomeLanding.forceHomeTop()` 在每次主页 `astro:page-load` 都执行：
  - 临时关闭 CSS smooth，立即回顶
  - 重置 `--gallery-watermark-progress` 为 0
  - 移除 `gallery-nav-visible`
  - dispatch scroll 让照片墙导航状态同步
- 之前修复的 bug：如果刷新时浏览器恢复了滚动位置，会同时出现中央火焰和背景火焰；现在强制回顶 + `home-landing` 隐藏背影双重兜底。

### 4.3 非主页背景水印渐入

- `motion.css` 中为非主页增加：

  ```css
  html.js body:not(.gallery-mode) .site-watermark { opacity: 0; }
  @keyframes watermark-page-reveal { from { opacity: 0; } to { opacity: var(--watermark-opacity); } }
  html.js body:not(.gallery-mode).page-ready .site-watermark {
    animation:
      watermark-flow 5s ease-in-out infinite alternate,
      watermark-page-reveal 1.2s cubic-bezier(0.455, 0.03, 0.515, 0.955) both;
  }
  ```

- 首页不走该规则，首页水印由滚动进度 + `gallery-wall-ready` 门控。
- 首页背景水印顶部仍保持隐藏，只有页面滚出 Hero（且三行动画完成）后才出现。

---

## 5. 主题默认浅色

相关文件：

- `src/layouts/BaseLayout.astro`
- `src/components/Navigation.astro`
- `src/scripts/gallery.ts`

行为：

- 没有保存主题时默认 **light**，不再跟随系统 `prefers-color-scheme`。
- 只有用户手动点击主题控件才写入：

  ```js
  localStorage.setItem('theme', mode);
  localStorage.setItem('theme-user', '1');
  ```

- 读取逻辑：
  - `theme-user === '1'`：使用 `theme`（可为 `light` / `dark` / `auto`）
  - 没有 marker：保留旧的显式 `light` / `dark`；旧的 `auto` 或无值回退为 `light`
- 因此：
  - 默认设备深色 → 站点仍是浅色
  - 手动选 Dark → 持久化
  - 手动选 Auto → 才跟随系统/设备时钟变化
- `Navigation` 初始化 `applyTheme(getTheme(), false)` 不再自动写存储。
- 如果后续增加新的主题入口，必须同样写 `theme-user`，否则 `auto` 不会持久化。

---

## 6. 换色窗口（PaletteTheme）

相关文件：`src/components/PaletteTheme.astro`

已删除的可见文字：

- `WORD → COLOR`
- `词语换色` 标题
- `试试：`
- `输入一个词，按 Enter 换色（首次使用需加载本地模型）`
- 输入框 placeholder：`樱花 / 深夜的海 / 抹茶`

保留：

- 说明文字
- 输入框和「换色」按钮
- 三个快捷选择按钮：樱花 / 深夜的海 / 抹茶
- 恢复默认配色、本地模型说明

其他：

- 关闭按钮改为绝对定位到右上角，不再占顶部一行。
- 压缩面板 padding、描述/快捷词/底栏间距。
- 653×432 视口下实测面板高度约 `201px`（压缩前约 `252px`）。
- 状态区域初始为空时自动隐藏（`.palette-status:empty { display:none; }`）。
- 初始默认状态文本常量已清空；应用/失败/重置后的状态消息仍保留。
- 对话框仍有 `aria-label="词语换色"` 作为无障碍名称，但视觉上不显示标题。

---

## 7. 弱网络优化（Service Worker）

参考东方钟鼎铭例会的低网络缓存方案。

相关文件：

- `public/sw.js`
- `src/components/ServiceWorker.astro`
- `src/layouts/BaseLayout.astro`

行为：

- 只在生产构建注册（`import.meta.env.PROD`）；`npm run dev` 不注册，避免影响 HMR。
- 注册：

  ```js
  navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none'
  })
  ```

- 缓存版本：`source-homepage-static-v1`。
- 预缓存：
  - `/`、`/about`、`/members`、`/blogs`
  - `/logo.png`、`/logo.svg`
  - `/images/brand/SourceLogoString_v3.svg`
  - `/gallery/hero.webp`
- 静态资源缓存路径：
  - `/_astro/`、`/images/`、`/gallery/`、`/palette/`、`/vendor/`、`/planet/`
  - 根文件 `logo*.svg/png`、`favicon*`
- 策略：
  - 静态资源：缓存优先，命中后后台静默刷新（stale-while-revalidate）
  - 页面请求：网络优先；失败回退同 URL 缓存，再回退 `/`
  - 同时识别 ClientRouter 的 HTML fetch，所以站内客户端跳转也能离线
  - 只处理同源 GET
  - 不缓存 `/sw.js`、Range 请求、跨域请求
  - 校验 2xx、Content-Type、opacity/内容类型，避免半截图片或错误页进缓存
- 已验证（生产 preview）：
  - Service Worker 注册/接管页面
  - 核心资源预缓存
  - 刷新后缓存包含 `_astro` JS/CSS 和照片缩略图
  - 断网访问 `/about` 成功
  - 断网下 ClientRouter 点击 About 成功
  - 无控制台异常

注意事项：

- 修改 `public/sw.js` 策略后要提升文件内 `CACHE` 版本号（`v1` → `v2`）。
- 测试缓存需：

  ```bash
  npm run build
  npm run preview
  ```

- 如果浏览器里残留旧 Service Worker，使用新 profile 或清站点数据再测。
- 当前合并后的 quiz/blog search 等新页面没有做专门的离线回归，建议后续验证一次。

---

## 8. 已验证的历史结果

以下验证主要发生在本次提交对应的代码上；当前 HEAD 合并了 quiz/nav 新功能后，只重新确认了 `npm run build`（10 pages，warning 见上）。

- 主页横向滚动出现新照片：新卡片 `is-visible is-instant`，过渡时长 `0s`，不会渐入。
- 归档页：`/photos/group` 50 张、`/photos/activity` 27 张、`/photos/single` 30 张。
- 归档页无 caption、无 Sakana、无背景水印。
- 归档页 Lightbox 使用 `/gallery/full/...` 原图。
- 主页加载 Logo 在 `x ≈ 482.4` 保持不动，1.2s 左右仍居中淡出；1.7s 移除后页面开始渐入；2.9s 页面完整显示。
- 背景水印门控：第二行滚动进度 `0.592` 时背景水印为 `0`；第三行进度 `1.0` 时仍为 `0`；三行动画完成后门控打开，500ms 后约 `0.32`，1.4s 后 `0.4`。
- 主题：系统深色下首次访问 `data-theme=light`；手动 Dark 持久化；手动 Auto 后才随系统变化。
- SW 生产 preview：缓存、断网导航均通过。
- 换色窗口：已删除指定文字，三个快捷词保留，初始状态区域隐藏。

---

## 9. 未解决 / 需要后续注意

### 9.1 Planet 同步 bot 与 Git 冲突（重要）

仓库当前仍有：

- `.github/workflows/sync-planet.yml`：每 6 小时执行 `npm run sync:planet`，然后直接向 `main` 提交 `src/data/planet` 和 `public/planet/avatars`。
- `.gitignore` 含 `src/data/planet/`，且这些文件历史上已被 Git 跟踪；ignore 不会让已跟踪文件停止更新。
- 因此 bot 仍可能推进 `main`，导致本地 `git push` 被拒绝、需要先合并。

用户之前讨论过两种方向，但**尚未实施**：

1. 让 `.gitignore` 只作用于本地：从仓库 `.gitignore` 移除该行，把规则放 `.git/info/exclude`；或在 workflow `git add` 前用 `sed` 临时删除该行。
2. 彻底不再让 bot 提交 `main`：数据不入库，构建前 `sync:planet`，用 Deploy Hook 定时重建。
3. 保留数据入库但 bot 改推独立 data 分支。

后续 agent 需要先和用户确认最终方案，再改 workflow / `.gitignore`。不要在没有确认的情况下直接删除 `src/data/planet` 的跟踪关系。

### 9.2 README 被精简

`README.md` 当前只保留 Commands 和 Member data。此前新增的 `/photos/*` 路由、弱网缓存、项目结构说明在 `b89ffb6` 被移除。若后续需要对外文档，可考虑恢复一份精简版说明。

### 9.3 构建 warning

本地没有 blog collection 内容，`astro check/build` 会提示该 collection empty；不是构建失败。

### 9.4 新功能合并后的回归

当前 HEAD 已包含其他 agent 的 quiz、liquid-glass nav、blog 搜索/分页。与本次工作交叉的点：

- BaseLayout / Navigation 被改动过：需确认主题控件、palette 入口、Service Worker 注册仍正常。
- 首页导航外观改变：需确认 `gallery-nav-visible`、背景水印门控、HomeLanding 时序没有回归。
- 新增 quiz 静态页面：Service Worker 的页面网络优先和静态缓存应覆盖，但未重新跑离线回归。

---

## 10. 关键文件索引

| 区域 | 文件 |
|---|---|
| 主页 | `src/pages/index.astro` |
| 主页交互 | `src/scripts/gallery.ts` |
| 主页样式 | `src/styles/gallery.css`、`src/styles/motion.css` |
| 照片分类页 | `src/pages/photos/[category].astro`、`src/styles/photo-archive.css` |
| 共享相册数据 | `src/utils/gallery.ts` |
| 主页加载 Logo | `src/components/HomeLanding.astro`、`src/styles/home-landing.css` |
| 页面进入动画 | `src/components/PageReveal.astro`、`src/styles/motion.css` |
| 主题 | `src/layouts/BaseLayout.astro`、`src/components/Navigation.astro` |
| 换色窗口 | `src/components/PaletteTheme.astro` |
| 弱网缓存 | `public/sw.js`、`src/components/ServiceWorker.astro` |
| Lightbox | `src/components/Lightbox.astro` |
| 布局入口 | `src/layouts/BaseLayout.astro` |
| 相册/头像数据 | `src/data/gallery.json`、`public/gallery/` |

---

## 11. 建议接手顺序

1. 先确认 Planet bot / `.gitignore` 的长期方案，避免继续产生 push 冲突。
2. 在当前 HEAD 上做一次完整浏览器回归：
   - 主页加载时序、回顶、背景水印门控
   - 照片分类页、Lightbox、无 caption/Sakana/水印
   - 主题默认浅色与手动 Dark/Auto
   - palette 窗口
   - 生产 preview 下的 Service Worker / 断网
3. 如修改了首页动画时长，同步更新 `gallery.ts` 的三行完成计时。
4. 如修改了 `public/sw.js`，提升 `CACHE` 版本。
5. 视需要恢复 README 中的功能/路由/弱网说明。
