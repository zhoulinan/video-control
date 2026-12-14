# V-005 独立验证报告

- 分支：`feat/v-005-visual-rebuild` @ `2090fae`
- 验证者：codex（独立验证者，与执行者 claude 不同会话）
- 验证日期：2026-12-15
- 结论：**通过**
- 约束自查：只读验证，未修改任何实现代码；`git status` 仅新增本报告，无实现改动。

## 1. 令牌点测（坐标化）

| 项目 | 拆解表目标 | 实现值（`src/frontend/src/styles.css`） | 判定 |
|---|---|---|---|
| bg | `#0E1420` | `--vc-bg: #0E1420`（第 10 行） | ✅ |
| surface | `#151D2B` | `--vc-surface: #151D2B`（第 11 行） | ✅ |
| card | `#1A2333` | `--vc-card: #1A2333`（第 12 行） | ✅ |
| accent | `#4F8CFF` | `--vc-accent: #4F8CFF`（第 21 行） | ✅ |
| 顶栏 | 56 | `.topbar { height: 56px }`（第 86 行） | ✅ |
| 面板头 | 44 | `.panel__head { min-height: 44px }`（第 260 行） | ✅ |
| 表格行 | 44 | `.table__grid th, td { height: 44px }`（第 376 行） | ✅ |
| 分叉缩进 | 190±4 | `.orch__fork { margin-left: 190px }`（第 821 行） | ✅ |

全部令牌精确命中拆解表目标值，无偏差。

## 2. 同状态并排比对

- `V-005-rebuild-side-dashboard.png`：左样张 vs 右重构态，区块对齐（顶栏 / KPI 卡 / 趋势 / 明细表），深色令牌一致；数据脊成立——数值列右对齐 + 等宽数字（`styles.css:431-438` tabular-nums + text-align: right），排序列 accent 高亮 + 方向箭头可见。
- `V-005-rebuild-side-workshop.png`：左样张 vs 右重构态，选题卡三字段 + 一键生成 + 存量稿空态结构一致，控件/面板形态统一。
- `V-005-rebuild-side-orchestrator.png`：左样张 vs 右重构态，编排面板主线三节点 + 分叉两节点布局一致，统计条与节点链路形态保持。
- 图表渐变面积：`TrendChart.tsx` 新增 `areaPath` + `linearGradient`（`#4F8CFF` 0.25→0 透明渐变），与样张 D5 范式一致；实时复跑截图 `V-001-shot-default.png` 确认渐变面积 + 峰值标注 + 端点日期轴均在。

## 3. 空心/实心防稀释（V-004 红线）

- `NodeGraph.tsx:18`：`node--solid`（真实）与 `node--hollow`（mock/占位）类名双通道保留。
- `styles.css:845-875`：实心节点 accent 实线描边 + 实心点；空心节点虚线描边 + 空心点 + 角标（danger 语义仅数据边界）。
- 实时截图 `V-004-shot-orchestrator.png`：五角色节点——文案 Agent 实心 + 「真实能力」角标，选题/口播/数据分析/引流四节点空心 + 红色角标（数据 mock / P2 边界 / 能力未定义）。
- 结论：区分与角标在重构后成立，防稀释无回归。

## 4. 功能零改动核查

- `git diff HEAD~1..HEAD`：改动仅 `src/frontend/src/styles.css`（673 行样式重整）与 `src/frontend/src/components/TrendChart.tsx`（12 行视觉渐变面积）+ 截图证据文件。无 API、路由、统计口径、防重逻辑改动。
- 参数透传 / 统计口径 / 降级 400 契约 / 防重 / 真实节点链路：L3 `node tools/check.js` 复跑全绿确认——mock 选题节点与三占位节点触发均 400 + 明确文案；编排统计接口可达且与看板同窗口口径；节点定义接口可达（五角色单一事实源）；真实节点链路接通（缺密钥态 503 明确提示）。
- 三平台 overview/trend/contents 探活全通过，三 Tab 可切换。

## 5. 门禁复跑

| 门禁 | 结果 |
|---|---|
| pytest | 54 passed（`PYTHONPATH=.`） |
| vitest | 36 passed |
| tsc | `tsc --noEmit` 退出 0 |
| eslint | `src` + `tests/frontend` + `tools` 退出 0 |
| L3 check.js | 「全部检查通过」，控制台零 Error |

## 6. 证据清单

- 令牌：`src/frontend/src/styles.css:10-21`
- 顶栏 56：`src/frontend/src/styles.css:86`
- 面板头 44：`src/frontend/src/styles.css:260`
- 表格行 44：`src/frontend/src/styles.css:376`
- 数据脊（右对齐 + 等宽）：`src/frontend/src/styles.css:431-438`
- 分叉缩进 190：`src/frontend/src/styles.css:821`
- 节点实心/空心：`src/frontend/src/styles.css:845-875` + `src/frontend/src/orchestrator/NodeGraph.tsx:18`
- 渐变面积：`src/frontend/src/components/TrendChart.tsx`
- 并排图：`docs/reviews/V-005-rebuild-side-{dashboard,workshop,orchestrator}.png`
- 实时截图（L3 复跑刷新）：`docs/reviews/V-001-shot-default.png`、`docs/reviews/V-003-shot-workshop.png`、`docs/reviews/V-004-shot-orchestrator.png`

## 7. 备注（非阻断）

1. pytest 直接运行需 `PYTHONPATH=.`（或项目配置），否则模块导入失败；L3 与检查脚本不受影响，属环境配置而非本次改动引入。
2. `V-005-rebuild-shot-{dashboard,workshop,orchestrator}.png` 与 `V-001-shot-default.png` / `V-003-shot-workshop.png` / `V-004-shot-orchestrator.png` 内容一致（重构后同源截图），属命名层面的重复证据，不影响验证结论。
