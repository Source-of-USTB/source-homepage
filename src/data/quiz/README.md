# 题库数据层

刷题模块自包含在 `src/data/quiz`、`src/components/quiz`、`src/scripts/quiz`、
`src/scripts/quiz-practice.ts` 和 `src/styles/quiz-practice.css` 中，不读取任何外部目录或旧项目文件。

## 文件

| 文件 | 说明 |
| --- | --- |
| `types.ts` | 题型、题目、分块清单、题库类型，判题与答案格式化 |
| `bank.ts` | 清单查询：按全局序号找分块、按题型找候选分块 |
| `loader.ts` | 懒加载分块：`import.meta.glob`、超时重试、内存缓存、并发去重 |
| `planner.ts` | 顺序/随机练习的出题计划、题型配比、下一分块预取 |
| `storage.ts` | 错题本与顺序练习光标的 `localStorage` 读写 |
| `history.ts` | 练习历史：gzip 压缩存储、统计汇总、筛选与题型成分 |
| `modes.ts` | 四种练习模式的配置 |
| `index.ts` | 题库注册表，导出 `defaultQuizBank` |
| `banks/<id>/manifest.json` | 题库清单，首屏只加载这一小段 |
| `banks/<id>/chunks/001.json` … | 按原顺序切分的题目分块，默认每块 50 题 |

## 清单格式

```json
{
  "id": "maogai",
  "version": 1,
  "chunkSize": 50,
  "total": 780,
  "byType": { "single": 331, "multiple": 226, "judge": 223 },
  "chunks": [
    {
      "file": "chunks/001.json",
      "start": 0,
      "count": 50,
      "byType": { "single": 50, "multiple": 0, "judge": 0 }
    }
  ]
}
```

- `start`：该分块第一题在整本题库中的全局序号（0 开始），分块保持原题库顺序。
- `byType`：分块内的题型数量，随机模式据此挑选候选分块。

## 分块加载

- `loader.ts` 用 `import.meta.glob('./banks/*/chunks/*.json')` 建立懒加载表。
  Vite 会把每个 JSON 输出成独立的异步模块（构建后位于 `/_astro/*.js`），
  首屏不会下载整本题库。
- 顺序练习通常只加载 1 个分块，跨块时加载 2 个；随机练习按题型各取候选块，
  常见情况是 3 个分块。
- 每个分块有 12 秒超时、3 次重试、内存缓存和并发去重；弱网下失败会交给页面
  的错误/重试 UI。
- 页面空闲时会预取顺序练习的当前分块；完成一组后预取下一组的分块。

## 出题与状态

- **顺序练习**：每组 20 题，从 `quiz:cursor:<bankId>` 记录的位置继续，做完
  20 题后光标前进并循环。
- **随机抽取**：按整本题库的题型比例分配 20 题，再从各题型的随机分块中抽题，
  最后打乱顺序。
- **自定义**：指定各题型题量，同一题型内随机抽题，按单选、多选、判断的顺序练习。
  可选分钟数时限，0 表示不限时；倒计时自加载完题目开始，到期自动结算已提交的题目，未作答题可在结果和历史中查看。
- **错题本**：答错时把整道题快照写入 `localStorage`；同一题连续答对 2 次后移出。
  错题模式最多取 20 题，不依赖题库分块，离线也能复习已缓存的错题。
- 答对自动翻页：偏好保存在 `quiz:auto-next`，默认关闭；开启后答对停留
  850ms 再进入下一题。
- 保存键：`quiz:wrong-book:<bankId>`、`quiz:cursor:<bankId>`、
  `quiz:auto-next`、`quiz:history:<bankId>:v1`。只保存在当前浏览器。

## 练习历史

- 每组完成时写入 `quiz:history:<bankId>:v1`，记录时间、模式、题数、正确数、
  用时、题型组成，以及正确题/错题快照。
- 使用 `CompressionStream('gzip')` + base64 保存，读取时解压；不支持压缩的
  浏览器退回原始 JSON。
- 最多保留最近 120 条。写入时若压缩后仍超过 2,000,000 字符，或 localStorage
  配额不足，会自动减半重试，避免把存储撑爆。
- 统计口径：已完成 = 所有场次的答题数之和；正确/错误/正答率由这些场次汇总，
  即按答题次数累计，不是去重后的题目数。
- 首页四张进度卡片分别打开：全部场次、有答对的场次、有答错的场次、全部场次
  （正答率视图）。表格列包括时间、模式、题数、正确率、题目成分和查看详情。
- 历史记录同时保存正确题和错题快照；点击“查看详情”会用记录重建结果页的
  题目回看，支持观看全部 / 只看正确题目 / 只看错题，不需要重新联网加载题目。
- 旧版本记录没有正确题快照，仍可读取；正确题筛选会为空。

## 新增题库

1. 准备单文件 JSON 数组（字段与 `types.ts` 的 `QuizQuestion` 一致）。
2. 拆分为清单 + 分块：

   ```bash
   npm run split:quiz -- path/to/bank.json src/data/quiz/banks/<id> --id=<id>
   ```

   默认每块 50 题，脚本会校验题型、选项、答案和重复 id，并验证分块能无损还原
   原数组。
3. 新建 `banks/<id>.ts`，导入 `manifest.json` 并导出 `QuizBank`。
4. 在 `index.ts` 的 `quizBanks` 中注册；`/resources` 入口和 `/resources/<id>` 页面会自动生成。
5. `loader.ts` 的 glob 会自动发现 `banks/*/chunks/*.json`，无需改加载器。

## 当前题库

| 题型 | 毛概 | 习概 |
| --- | ---: | ---: |
| 单选题 | 331 | 501 |
| 多选题 | 226 | 455 |
| 判断题 | 223 | 264 |
| **合计** | **780** | **1220** |

习概题库使用 `习概刷题.zip` 中整理后的 `questions_data.js`，按原顺序导入题目、选项、答案及解析。
历史地址 `/quiz` 重定向至 `/resources/maogai`。

题库答案整理自学习通，如遇争议以教材和课堂讲授为准。
