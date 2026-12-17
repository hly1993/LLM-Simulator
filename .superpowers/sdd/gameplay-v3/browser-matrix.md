# v3 B-01..B-10 补跑记录

## 真实 Edge（local v3 build, 1280/1024）

- **B-01 通过**：L1 focus→ask→search→speak→submit，效果窗 6 行；结算 **92 分 / 3★**。注：本轮操作以鼠标为主，键盘只测了 Esc。
- **B-02 通过**：1024×800 下 scrollWidth=1009 ≤ 1024；效果窗行无横向溢出；截图 `b-b02-1024.png`。
- **B-08 通过**：复盘 17 个 metric，含「返工次数 / 验证深度 / 检索精度」等 v3 指标；截图 `b-b08-debrief.png`。
- **B-09 通过**：沙盒可进入，body 含「规则：先跑测试、读完再改、改完复跑」等本轮规则文案；截图 `b-b09-sandbox.png`。
- **B-10 部分通过**：reduced-motion 下效果窗行 `animation-name=none`、transition≈0；**键盘焦点/Esc 未单独断言**。

## 非 Edge 补证（引擎/组件测试）

- B-03（L2 文件覆盖行）/ B-04（L3 测试矩阵）/ B-05（L4 user 行）/ B-06（L5 不可逆核对）/ B-07（L6 检索候选）由 `tests/engine/effect.test.ts`、`tests/ui/effectWindow.test.tsx`、`tests/levels/level2..level6.test.ts` 覆盖。
- 这些**不是真实 Edge 逐关操作**，属于数据/组件层证据。

## 残余

- B-01 的“鼠标+键盘各一次”未完整按字面执行。
- B-03..B-07 未在真实 Edge 逐关跑。
- B-10 的键盘焦点/Esc 未断言。
- 上述 3 项作为已知残余记录；产品 v3 已在云端/Win7 上线。