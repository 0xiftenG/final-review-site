# 计算机网络基础复习站

React 19 + Vite 8。295 道原题、80 道变式和 8 节零基础教学。答题、判分和进度备份都在浏览器内完成。

## 开发与构建

使用 Node.js 20.19+（20.x）或 22.12+，已用 Node.js 24 验证。

```sh
npm ci
npm run dev
```

在项目根目录执行 `npm test` 检查题库、判分、题单、备份和课程。执行 `npm run build` 生成 **`dist/index.html`**，可单独复制、离线打开或作为静态站点发布。执行 `npm run preview` 可预览构建版。根目录的 `index.html` 是 Vite 开发入口，直接双击请使用构建后的文件。

## 沿用旧进度

同一浏览器、同一网站来源下会读取原有的本地记录。更换域名、端口、浏览器或本地文件路径前，在旧版的「进度备份」中选择「导出进度 JSON」。打开新版后选择「进度备份 → 导入进度」，确认记录数量后再替换。导入会覆盖当前记录，没有云端同步。

## 代码位置

- `src/questions.json` 保留原始题号、答案和拓扑图，题号对应已有进度，勿随意重排。
- `src/review.js` 处理判分、复习间隔、题单和备份校验。`src/useReview.js` 管理 React 状态和本地存储。
- `src/Overview.jsx`、`src/Question.jsx`、`src/Blanks.jsx` 分别展示进度与题单、原题、综合填空。
- `src/drills.js` 和 `src/lessons.js` 保存变式及教学生成逻辑，界面在对应的 `Drill.jsx` 和 `Lesson.jsx`。
- `src/Dialog.jsx` 管理弹窗、复习分析、备份和题单小结。消息提示使用 Sonner。
