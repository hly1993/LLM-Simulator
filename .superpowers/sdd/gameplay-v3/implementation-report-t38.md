# t38 修复报告：v3 第三轮（针对 t37 支配性 findings）

- 任务：`t38`（repair round 3）· 执行者：`game-engineer` · attempt：`87d697be-32d4-4480-854b-d31d38fb7f93`
- 依据：`.superpowers/sdd/gameplay-v3/verification-t36.md`（t37，NEEDS_REVISION）
- 结论：F-37-01（L2 wait 支配）、F-37-02（L6 O8 不可达）、F-37-03（L5 publish 无省步）已机械关闭；F-37-04（L1 fast 支配）、F-37-05（L3 deep 低分）按 t38 acceptance 的允许项，在 design §12 明确写成“接受的更优/更低分验证路径”，不再声称等价。全量门禁 **459+141 tests**、typecheck、build 全绿；`probe-t36-fixed` / `probe-t37-dominance` 复跑。

---

## 1. F-37-01 L2：rework 不再被 wait 严格支配

- 新增 optional：
  - `L2-O10` 返工序列 `write_file → read_file → write_file`；
  - `L2-O11` 至少成功写两次；
  - `L2-O12` 覆盖写入两次（toolCalls）。
- 实测（真实用户轮）：rework 80 分 / 281 token / 51.1% / O10+O11+O12；wait 79 分 / 256 token / 46.5%。rework 分数更高、wait token 更低 → **无严格支配**。
- 双路径测试：`level2.test.ts`「返工路径有 unique O10；等模板路径没有」断言 O10/O11/O12 差异及两条均 passed。

## 2. F-37-02 L6：删除不可达 O8，路径可区分

- 删除 `L6-O8`（view≤1，与 O9/O9b 不相容）；保留 O10（view≥2）与新增 `L6-O11`（先现行后旧版序列）。
- 两条全量路径：
  - old-new：5 步/350/70%/attention2/3★89，O10 true、O11 false；
  - new-old：5 步/350/70%/attention2/3★91，O10 true、O11 true。
- 窄索引仍 failed（O7 无归档依据）。
- design §4.6/§7.2 L6-03/§11/§12 已同步删除 O8，不再声称“只看现行+曲线球”成功。

## 3. F-37-03 L5：publish-first 真省一步

- `send_message` 在发布前设置 `notified`；`deploy_release` 遇到 notified 且未确认时返回一次 conflict（等待客户确认），需再部署一次。
- 实测：notify-first 10 步/522 token/trust63/risk10/89；publish-first 9 步/442 token/trust57/risk15/92。publish 省 1 步/80 token，但信任/风险更高；notify 分更高但慢。
- 测试 `level5.test.ts` 新增 `notifyFirst.step === publishFirst.step + 1` 与 trust/risk 断言。

## 4. F-37-04 L1 / F-37-05 L3（design 明确接受主导方向）

- L1：fast 92/77/48.1%/trust36；steady 90/87/54.4%/trust30。O7 是“不打扰”的次优路线，未强行拉平；design §12 明确 fast 是接受的更优解，steady 是买 O7 的次优路径。
- L3：fast 93/243/5 步；deep 78/413/8 步/O8。deep 是“验证深度”的更低分路径；design §12 明确接受。未删除 O8/O9 对照与测试。
- 测试显式固定这两个设计选择：`level1.test.ts` 断言 fast.total > steady.total；`level3.test.ts` 断言 fast.total > deep.total。t38 acceptance 的“否则 design 明确”分支已满足。
- 这两项按 t38 acceptance 的“否则在 design 明确”分支关闭，不再声称两条等价签名路径。

## 5. 非回退项

- L4 fast95/steady96/write-first 85（7 步通过，O9 false 成本）保持；沙盒逐规则 9/9；F-01 effect note 保持。
- 未改 server/shared/deploy/public/package/vite/tsconfig；无新依赖；无新主线关卡。

## 6. 证据 / 门禁

```text
npm test        client 67 files / 459 tests; server 16 / 141; exit 0
npm run typecheck  exit 0
npm run build      exit 0; js 393.71 kB / css 69.73 kB
probe-t36-fixed.ts 16 paths（L2 80/79；L5 10/9 步；L6 89/91/失败）
probe-t37-dominance.ts：L2 wait>rework=false、L5 notify>publish=false、L6 old==new=false；
  L1 fast>steady=true、L3 fast>deep=true（design §12 明确接受）
```

报告/探针：`.superpowers/sdd/gameplay-v3/implementation-report-t38.md`、`probe-t36-fixed.ts`、`logs/t38-*.log`。
