# v3 最终收口（人工接受）

## 结论

v3 经用户明确选择「方案 A：接受 captain 复核的 t40 候选」收口。自动质量环在 t39 第三轮 verification 失败后进入 escalated；按协议未再自动开第 4 轮，t34/t35 记为人工关闭。

- 最终提交：`f351cef fix(v3): give L6 retrieval order paths unique optionals`
- 父提交：`bf565d0`（t38 修复）
- 门禁：client 67 files / 459 tests + server 16 / 141 tests；typecheck/build 全绿
- 产品范围：仅 src/levels、src/engine、src/ui、tests；未改 server/shared/deploy/public/package/vite/tsconfig，无新依赖
- 云端：https://cloud.hanly.fun/agent-internals/ 已更新 v3 dist（index-DRtt2nzJ.js）；无凭据 401、带凭据 200、/api/health=live、视频 200
- Win7：dist-win7.zip 已用 v3 重建

## t39 唯一 blocker 的处理

- L6 old-new vs new-old 原为 new-old 严格支配（89 vs 91、相同资源，new-old 多 O11）
- t40 新增 unique optional L6-O12（先历史后现行），最终两条均 5 步/350 token/attention2/3★/90：
  - old-new：O10+O12
  - new-old：O10+O11
- 严格支配解除；L6 one-view 仍失败，narrow 仍失败；L2/L5 无严格支配，L1/L3 按 design §12 接受 fast 更优。

## 未执行/残余

- t34 review / t35 integration 未跑：自动环 escalation，按用户 A 人工接受。
- B-01..B-10 真实 Edge 浏览器矩阵未完整跑；本轮 v3 只改 level/engine/纯 UI 数据，仍建议后续补。
- F-01 行级归因、沙盒 3×3、L2/L5/L6 的 dominance 探针已通过。
- `.superpowers` 不在公开仓库；本报告仅本地。