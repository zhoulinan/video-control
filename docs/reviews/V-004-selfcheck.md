# V-004 自测证据（执行者 pi，feat/v-004-orchestrator）

- 分支：feat/v-004-orchestrator（基线 main @ f7186a8，未合并 main）
- 切片边界：扩现有 Web 塔（FastAPI + 前端），新增 /orchestrator 面板页；不新立服务；不做自动 DAG；数据分析/引流仅占位不实现能力。

## 跑过的门禁命令与结果（全绿）

| 门禁 | 命令 | 结果 |
| --- | --- | --- |
| pytest | `python -m pytest tests/ -q` | 54 passed（V-003 存量 39 + V-004 新增 15） |
| tsc | `npx tsc --noEmit` | 0 error |
| eslint | `npx eslint src tests` | 0 problem |
| vitest | `npx vitest run` | 36 passed（5 文件，含 orchestrator.test.tsx 新增 8） |
| L3 check | `node tools/check.js` | 全部通过（服务启动/主页可达/三 Tab/六状态截图+DOM 核验/V-004 接口契约核验/控制台零 Error） |

## L3 端到端实测结论

- 已实测（check.js L3 + vitest 组件级 e2e）：
  - mock/占位节点触发接口实测返回 **400 + 明确文案**（选题=数据 mock V-002 延期；口播=P2 边界；数据分析/引流=能力未定义），不 500、不静默忽略、不入库；
  - 真实节点（文案）链路接通：参数透传 → briefs.generate_and_store（与 /api/briefs 同一函数）→ 引擎调用；无密钥态实测 503 明确提示（MAAS_API_KEY），零入库；
  - 空心/实心视觉区分机器可检：DOM 核验 1 实心（node--solid，仅文案）+ 4 空心（node--hollow，角标「数据 mock，V-002 延期 / P2 边界 / 能力未定义」），截图 V-004-shot-orchestrator.png 可检；
  - loading 防重实测：触发请求期间按钮禁用 + 「生成中…」文案（vitest e2e gate 实测）；
  - 统计口径：与看板同 platform+range 窗口（db.date_window 同源），mock/占位触发 400 不入库不计入（mock_counted=false）；
  - 留痕复用 V-003 范式：briefs 表加 node 列（加列而非平行表），存量行默认 'brief' 兼容 V-003；
  - / 与 /workshop 不回归：V-001 四态 + V-003 工作台截图与 DOM 核验全部通过。
- **blocked 项**：「点击文案节点真实出稿」需 MAAS_API_KEY 环境变量注入——当前机器密钥未设置（.local/env 为空目录、用户/进程环境变量缺失、探测脚本已按 owner 授权清理）。与 V-003 同一处理模式：其余门禁照常全绿，该项按 blocked 回报，密钥由 owner 进程环境变量注入后补做抽验（零入库）。

## 截图（docs/reviews/）

- V-004-shot-orchestrator.png：/orchestrator 面板页（实心/空心节点图 + 角标 + 统计条）
- V-004-side-orchestrator.png：并排对照（左参照区块描述，右当前截图）

## 密钥零泄露自查

- `git status --porcelain` 仅本切片源码/测试/证据文件；无 .env 入库；`git grep` 密钥模式（sk-*/api_key 赋值）零命中；密钥仅经进程环境变量（本机未注入）。
