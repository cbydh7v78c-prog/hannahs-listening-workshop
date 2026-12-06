# Hannah's Listening Workshop

Cambridge IGCSE ESL 0511 · Paper 1 Listening 精讲站（纯静态，无构建）。

## 内容

| 部分 | 内容 | 题号 | 音频 |
|---|---|---|---|
| Part 3 · Listening 1 | 五段短录音（派、健康饮食讲座、意面演讲、新餐厅、厨师访谈） | Q12–21（10 分） | `audio/u3.mp3` |
| Part 4 · Listening 2 | Huy Bien 讲早期铁路史 | Q22–29（8 分） | `audio/u4.mp3` |

## 页面结构

- **顶部**：音频播放器（播放/暂停、拖动进度、±15 秒、0.75/1/1.25 倍速、循环）。
- **左栏**：听力原文，按录音分段、按说话人标记（M/F/T）；答案句常亮高亮并带题号角标。
- **右栏**：三个标签页
  - **题目**：18 道选择题，点选项即判分；判分后每个选项按类型上色（正确 / 原词陷阱 / 部分正确 / 与原文相反 / 未提及），并给出中文解析。
  - **词汇**：46 条 B2–C1 词条，含英式 IPA、发音（Web Speech API）、词性、英文释义、中文释义、原文例句（点击可定位）。
  - **长难句**：10 句结构拆解（角色标注 + 主干 + 译文 + 考点）。

## 交互

- 点题号 / 「定位原文」→ 左栏滚动到答案句，精确短语用 highlighter 标出，干扰项证据句按类型用不同颜色标出并带 A/B/C 角标。
- 点左栏任意句子 → 跳回对应题目（无对应题目的句子只做临时定位）。
- 空格键播放/暂停，Esc 取消聚焦。

## 本地预览

```bash
node tools/serve.mjs . 8902
# 打开 http://127.0.0.1:8902
```

> 必须用支持 HTTP Range 的服务器（`tools/serve.mjs` 已实现），否则音频无法拖动进度。
> `python -m http.server` 不支持 Range，拖动会失效。

## 自检

```bash
node tools/check-data.mjs        # 答案句/干扰项/例句是否都能在原文中定位；字段完整性
node tools/console-check.mjs http://127.0.0.1:8902/index.html   # 控制台异常（需 Chrome 开 9222 调试端口）
```

页面内也留了钩子：控制台执行 `window.__selfCheck()` 返回未匹配的条目数组。

## 数据

`data/l1.js`、`data/l2.js` 各 push 一个 unit 到 `window.UNITS`，字段：

```js
{
  id, part, label, title, sub, audio, meta[], intro,
  blocks: [{ tag, head, who, lines: [{ w:'M'|'F'|'T', t:'...' }] }],
  questions: [{ no, ans, marks, stem, opts[3], ev, note, why:{A,B,C:{t,s}}, dev:{A,B,C} }],
  vocab: [{ w, pos, ipa, lvl, def, cn, sent }],
  syntax: [{ en, tags[], parts:[[文本, 角色]], main, cn, note }]
}
```

`ev` / `dev` / `vocab.sent` / `syntax.en` 必须是原文中的连续片段（脚本会校验）。
