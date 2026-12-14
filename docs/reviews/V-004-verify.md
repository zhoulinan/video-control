# V-004 独立验证报告（重建版）

- 重建日期：2026-12-15
- 重建依据：① codex 验证者 dispatch ctx_75fecbb08569 回报原文；② 首轮独立审计报告 `knowledge/07_输出/巡检报告/audit-2026-12-15.md`（对 main 证据的只读核对）
- 重建说明：验证者原始报告未提交随 terrapin worktree 清理丢失（清理时机早于报告入库——流程漏洞，见下方教训）。本报告按验证者回报 + 审计核对重建，关键结论均与 main 证据链一致（审计 B 项已核：合并宣称与 git 祖先关系一致）。

## 验证对象
worktree terrapin，分支 feat/v-004-orchestrator（c8b343e，已合并 main 4521894）。验证者 codex，与执行者 pi 分离，只读约束守约（审计核对：零实现改动）。

## 三层门禁复跑结果
- **L1 静态**：空心/实心节点视觉区分 DOM 机器可检（V-004-shot-orchestrator.png + live 截图）；mock 标注文案存在。✅
- **L2 逻辑**：参数透传实测同 /api/briefs 管线；mock/占位触发返回 400+明确文案（非 500 非静默）；统计口径同 platform+range 窗口同屏交叉核对，mock 不计入；node 列留痕、无平行表污染 V-003 schema。✅
- **L3 运行态**：pytest 54、vitest 36、tsc 0、eslint 0、node tools/check.js 全绿；loading 防重实测；/ 与 /workshop 不回归。✅

## blocked 项申报
- 密钥态真实出稿（点击文案节点真实生成）：本机无 MAAS_API_KEY，验证者按 blocked 申报——先例如 V-003（密钥注入后 5/5 通过），合并前置非阻断。

## 结论
通过，无代码阻断。唯一 blocked 项待 owner 注入 MAAS_API_KEY 后补做抽验（进程环境变量，零入库）。

## 教训（审计触发，回写 worktree-policy.md）
验证者报告未入库 main 即清 worktree → 证据丢失。政策修正：worktree 清理前核「验证者报告已入库 main」，未入库不得清。
