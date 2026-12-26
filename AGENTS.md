# 前端组件与交互

项目使用 React + Vite。做 UI 前先检查项目已有组件和下面两份清单。优先复用成熟开源组件，只有现成方案无法满足需求时才自行实现缺失部分。引入依赖前检查 `package.json` 和锁文件，按需安装。

保留单文件离线构建，避免引入在线 CDN、外部字体和运行时网络依赖。启动使用 `npm run dev`，修改后运行 `npm test` 和 `npm run build`。离线交付文件为 `dist/index.html`，不要手工改构建产物。

## 动画与视觉组件

按场景选择。醒目的视觉效果优先用 React Bits，克制的产品微交互优先用 Motion Primitives，AI 界面特效优先用 Libraries.dev。

| 资源 | 适用场景 | 使用原则 |
| --- | --- | --- |
| [React Bits](https://reactbits.dev) | 文字特效、动态背景、交互动画 | 优先用于需要视觉强调的区域，避免干扰读题 |
| [Aceternity UI](https://ui.aceternity.com) | 落地页动画素材 | 只用免费区，不购买或使用付费组件 |
| [Motion Primitives](https://motion-primitives.com) | 按钮反馈、状态切换、内容过渡 | 适合答题和复习等高频操作 |
| [Cult UI](https://www.cult-ui.com) | Apple 风格的应用组件 | 仅在项目已采用 shadcn/ui 时考虑，可用 shadcn CLI 安装 |
| [Animate UI](https://animate-ui.com) | 为现有 shadcn/ui 组件添加动画 | 仅在项目已采用 shadcn/ui 时考虑，替换导入前检查接口兼容性 |
| [Libraries.dev](https://libraries.dev) | 边框光束、思考动画、液态金属等 AI 特效 | 优先选择无额外运行时依赖的实现 |

## 功能组件

Sonner 已接入。其余组件按实际需求选用。

| 需求 | 交互参考 | React 优先候选 |
| --- | --- | --- |
| 操作反馈、Toast | [Sonner](https://github.com/emilkowalski/sonner) | `sonner` |
| 题库搜索、Cmd/Ctrl+K 命令菜单 | [cmdk](https://github.com/dip/cmdk) | `cmdk` |
| 验证码输入 | [Input OTP](https://github.com/guilhermerodz/input-otp) | `input-otp` |
| 进度数字滚动 | [NumberFlow](https://github.com/barvian/number-flow) | `@number-flow/react` |
| 轮播、滑动切换 | [Embla Carousel](https://github.com/davidjerleke/embla-carousel) | `embla-carousel-react` |
| 拖拽排序 | [dnd kit](https://github.com/clauderic/dnd-kit) | `@dnd-kit/react` |
| 日历、考试日期选择 | [DayPicker](https://github.com/gpbl/react-day-picker) | `react-day-picker` |
| 拖入备份文件 | [React Dropzone](https://github.com/react-dropzone/react-dropzone) | `react-dropzone` |
| 复习分析表格、排序筛选 | [TanStack Table](https://github.com/TanStack/table) | `@tanstack/react-table` |
| 气泡提示、浮层定位 | [Floating UI](https://github.com/floating-ui/floating-ui) | `@floating-ui/react` |

## 选型与验证

选型时查阅 GitHub 官方仓库、示例和发布记录，核对许可证、维护状态、依赖兼容性及体积。接入后验证手机触控、键盘操作和焦点管理。动画应尊重 `prefers-reduced-motion`。修改答题界面后检查判分、刷新恢复进度和随机练习。
