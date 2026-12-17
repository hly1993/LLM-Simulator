# Task 5 报告：游戏内动画屏、编辑器、本地图片上传与入口

- 执行人：Captain（inline）
- 日期：2026-12-16
- 结论：完成；`tests/ui/llmAnimationScreen.test.tsx` 15/15 通过；Task 5 完成时全量 `npm run test:client` 652/652 通过；`npm run typecheck:client` 通过。Task 6 之后补充 4 个组件测试，最终客户端为 656/656。

## 交付

### 屏幕（`src/ui/screens/LlmAnimationScreen.tsx`）

- props：`onBack`、`backLabel?`（默认「返回标题」）、`reduced?`（来自 App 的 `systemReduceMotion || save.prefs.reduceMotion`）。
- 根 `.llm-anim-screen` + `data-testid="llm-animation-screen"`；页面唯一 `h1`「多模态大模型如何读懂一张图」；顶部栏：返回按钮（`llm-anim-back`）、标题区、预设按钮组（`llm-anim-preset-lighthouse` / `llm-anim-preset-cat`，`aria-pressed` 表示当前应用的预设）、编辑切换按钮（`llm-anim-edit-toggle`，`aria-expanded`/`aria-controls`）。
- 播放器：`<LlmProcessAnimation key={applied.rev} scenario={applied.scenario} autoplay reduced={reduced} showHeader={false} />`；预设切换或应用新草稿都会递增 `rev` 从头播放。
- 校验：复用 `compileScenario`；`preview.ok === false` 时中文错误列表展示在 `role="alert"`（`llm-anim-editor-errors`），实时字符/token 计数，错误时禁用「生成并播放」；不做 `maxLength` 截断。
- 应用：草稿（trim 后）与某预设的 prompt/answer/image/imageName 完全一致时复用预设（保留 v1 手写内容/双问答卡）；否则构造自定义 scenario（`id: 'custom'`，带当前图片、`imageName`，有 16 个 patchLabels 时带上）；成功后关闭编辑器、`rev++`、显示 `role="status"` 提示（`llm-anim-apply-status`）、焦点回到编辑切换按钮并滚动播放器入视口（reduced 时用 `auto`，否则 `smooth`）。
- 取消：放弃草稿并关闭编辑器；再次打开编辑器会从当前已应用场景同步草稿。
- 图片：`<input type="file" accept="image/*">`；仅接受 `file.type.startsWith('image/')`，≤5MB；`FileReader.readAsDataURL` 读取；读取成功更新图片 data URL、`imageName`（`sanitizeImageName`：去扩展名、截 12 字、回退「上传图片」）并清除 `patchLabels`；类型/大小/读取失败给出中文错误；`uploadSeqRef` 丢弃过期 FileReader 回调；上传后 `event.target.value = ''` 允许重选同一文件；「恢复当前演示图片」从已应用场景恢复图片/名称/patchLabels。
- 无障碍/焦点：打开编辑器自动聚焦提问输入框；校验错误与输入 `aria-describedby` 关联；错误 `role="alert"`；取消/应用后焦点回到切换按钮；预设/按钮均为原生 `button`；图片提示包含「仅使用本地图片，不会上传网络」。
- 屏幕不写 localStorage/存档，不发起网络请求。

### 游戏入口

- `src/ui/screens/TitleScreen.tsx`：新增可选 `onOpenAnimation?: () => void`；在动作区渲染「推理动画」按钮（`data-testid="open-llm-animation"`）；未传时不渲染，既有测试不变。
- `src/ui/screens/LevelSelectScreen.tsx`：新增可选 `onOpenAnimation?: () => void`；头部（返回标题按钮旁）渲染同名按钮。
- `src/App.tsx`：`Screen` 增加 `'animation'`；新增 `animationReturn` state（`'title' | 'levels'`）与 `openAnimation(from)`；标题页/关卡选择打开；动画屏返回回到来源屏并显示对应 `backLabel`（返回标题 / 返回关卡）；查看动画不调用 `acknowledgeMigration`、`recordResult`、不修改存档。
- `src/styles/llm-animation.css`：追加 `.llm-anim-screen*` 样式（顶栏换行、编辑器 3 列→≤1100px 单列、图片预览/错误/状态/脚注、无横向溢出）；`back` 按钮提升对比度；播放器宽度 `min(100%, 1600px, calc((100vh - 300px) * 16 / 9))`；全部 `.llm-anim-screen` 前缀，不覆盖 `.btn`/`.topbar` 等全局类。

### 测试（`tests/ui/llmAnimationScreen.test.tsx`，15 项）

- 结构/默认状态（唯一 h1、h2 场景标题、默认预设、`aria-expanded`、autoplay 真实启动 rAF、图片提示隐藏）。
- 预设切换（橘猫摘要/文本/图片名、`aria-pressed`、从 t=0 播放；编辑器打开时切预设同步草稿并收起；切回灯塔）。
- 编辑器：默认值/焦点/计数；空、超 14 字、含空白、回答超 24 字中文错误与按钮禁用；合法应用后关闭编辑器、重挂载、从头播放、进入解码幕动态摘要；取消不应用与焦点恢复；输入框聚焦时不触发快捷键；草稿恢复预设文本后匹配默认预设。
- 图片：非图片、6MB 超限、合法 PNG 读取后的名称/预览/data URL、应用后摘要与场景；「恢复当前演示图片」。
- App 集成：从标题页进入/返回（唯一 h1、不改存档）；从关卡选择进入/返回；`reduceMotion` 存档偏好传入组件，点击「播放动效」opt-in 生效。
- 静态约束：新 CSS 无 `color-mix(`/`:has(`/`@container`/`oklch(`/`light-dark(`，无未作用域的 `.topbar`/`.btn`/`button` 规则；`tokens.css` 含 `--c-image-token: #7ce38b`；renderer/scenario/controller 无 `Math.random`/`Date.now`/`new Date(`。

## 验证

```powershell
npx vitest run tests/ui/llmAnimationScreen.test.tsx --reporter=dot   # 15/15 passed
npm run test:client                                                # 652/652 passed（Task 5 完成时）
npm run typecheck:client                                           # passed
```

## 遗留

- Task 6 按独立审查补充了 2 个屏幕测试（回答 token 超 12 错误、FileReader 读取失败与过期竞态），最终屏幕/入口测试 17 项；全量客户端测试最终 661 项。
- 真实浏览器布局/视觉/上传/1024/reduced 截图在 Task 6 完成：见 `qa-report.md`、`qa/` 与 `final-report.md`。
