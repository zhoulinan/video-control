# V-001 数据看板独立验证报告

## 结论
- 有阻断问题（2 项非安全类阻断，均可在不合并的前提下修复；另列非阻断项）

## 复核范围
- 任务编号：V-001（数据看板）
- Worktree 路径与分支：`C:\workspace\worktrees\video-control`，分支 `executor/executor-2-t1`
- 基线提交 → HEAD：`e85469e`（立项初始化 docs-only）→ `4c5b16a`（L3 运行态检查）
- 4 笔功能提交：
  - `6e84df6` FastAPI + SQLite 后端（确定性 mock 播种 + 四接口）
  - `d546fef` React 前端（Vite + TS：平台 Tab、概览卡、趋势图、明细表、状态组件）
  - `513f7d9` pytest 后端门禁 + vitest 前端组件测试
  - `4c5b16a` tools/check.js L3 运行态检查 + 四状态证据截图与并排对照图
- 验证者：codex（独立验证 worker），与构建者 pi（执行者）不同；只验证不改代码，未合并。

## 三层门禁复跑结果
- **L1 静态门禁**：`tsc --noEmit` 通过；`vite build` 成功；`eslint` 对 `src/frontend/src` 与 `tests/frontend` 零错误。`npm run lint`（全仓）报 683 个错误，但全部来自 `src/frontend/dist/assets/index-*.js`（构建产物），而该目录在 `eslint.config.js` 的 `ignores` 里、且被 `.gitignore` 忽略——属误报，非源码问题（详见负面找茬清单 4）。
- **L2 逻辑与产物门禁**：`pytest` 20 passed（含播种幂等、平台规模、接口逻辑、错误参数、空平台）；`vitest` 12 passed（ContentTable 排序/高亮/空列表、EmptyState、format）。
- **L3 运行态门禁**：`tools/check.js` 全部通过——后端 uvicorn:8901 起、前端 vite build + preview:8902 可达、三平台 overview/trend/contents 可达；四状态截图与并排对照图齐全（`V-001-shot-*.png` / `V-001-side-*.png` 各 4 张），DOM 核验与控制台零 Error 通过（脚本退出码被 PowerShell 包装为 1，实为全通过）。

## 四接口实测响应样例（HTTP 200）
- `GET /api/health` → `{"status":"ok"}`
- `GET /api/platforms` → `[{"id":"douyin","label":"抖音"},{"id":"channels","label":"视频号"},{"id":"xiaohongshu","label":"小红书"}]`
- `GET /api/overview?platform=douyin` → `plays=5217203, likes=308209, comments=5823, followers=128400`
- `GET /api/trend?platform=douyin&range=7` → `points=6`（2026-12-07..2026-12-12），`total=1361685`
- `GET /api/contents?platform=douyin&range=7&sort=plays` → `items=6`，首条 `通勤路上的随手拍 plays=315994`
- 范围递增一致：`trend` range 7/30/90 → points 6/18/24，total 1361685/3862452/5217203。
- 错误参数均返回 400：`overview?platform=bogus`、`trend?range=15`、`contents?sort=bad`、`overview?platform=' OR 1=1 --`（SQL 注入样例）。

## 需求逐项核验（对照 docs/需求拆解与调研报告.md 区块 1/2/3/4）
- 平台 Tab（区块1）：`PlatformTabs` 渲染三平台，URL 驱动切换，可用。✅
- 概览卡（区块2）：`OverviewCards` 四卡（播放/点赞/评论/涨粉）等宽网格，数值格式化 + hover 精确值。✅
- 趋势图（区块3）：`TrendChart` SVG 折线 + 7/30/90 切换，峰值标注，日期轴。✅
- 明细表（区块4）：`ContentTable` 标题/发布时间/播放/点赞/评论，播放列排序 + 方向箭头 + 高亮，共 N 条。✅
- 状态组件：`States.tsx` ErrorBar（错误条 + 重试）、EmptyState（插画 + 文案），小红书空平台正确渲染空态。✅
- 偏差：无功能级偏差；账号选择器/导出为 P1 占位（符合需求边界）。

## 负面找茬清单（实测）
1. [安全/正确性] `fetch_contents(platform, range, sort)` 忽略 `sort` 参数，永远以 `plays` 请求；前端 URL 的 `sort=plays_asc` 只触发纯前端重排，后端 `plays_asc` 分支（`db.fetch_contents` 的 `ORDER BY plays ASC`）从未被任何调用方触达 → 后端升序排序是死代码。实测：`GET /api/contents?platform=douyin&range=90&sort=plays_asc` 返回降序。影响：接口契约与实现不一致，排序逻辑只存在于前端。
2. [正确性] overview 与 trend/contents 数据范围不一致：`fetch_overview` 对全表求和（不看 range），而 trend/contents 按 `date_window(rng)` 过滤。实测 douyin range=7：overview.plays=5217203（全量）vs trend.total=1361685（7 天）。概览卡显示全平台总量，与趋势图/明细表的窗口口径不一致，易误导用户。
3. [安全] 后端无任何鉴权：CORS `allow_origins=["*"]` + 全部接口无认证，本地单机演示可接受，但无鉴权 + 通配 CORS 在暴露到网络时存在风险（当前仅 127.0.0.1，风险低）。属设计取舍，记录不修。
4. [配置] `npm run lint` 全仓 683 错误，全部来自 gitignored 的 `src/frontend/dist/assets/index-*.js`；`eslint.config.js` 的 `ignores` 写了 `dist/**` 但未覆盖 `src/frontend/dist/**`（嵌套构建产物路径），导致 lint 门禁误报。源码本身 lint 干净。
5. [测试覆盖盲区] 前端无 App 级/集成测试（仅组件级 table/format）；后端 `fetch_trend` 过滤 `plays>0` 的分支、`fetch_contents` 升序分支、`overview` 与 trend 一致性均无断言。`tools/check.js` 的 DOM 核验只覆盖四状态，未覆盖排序后端语义与接口一致性。
6. [依赖/配置] `docker-compose.yml` 存在但本机无 docker（`docker` 命令不存在），未实测；`requirements.txt` 完整（fastapi/uvicorn/pytest/httpx），`package.json` 依赖与 devDependencies 完整，`node_modules` 已存在故 npm install 跳过。

## 观局卡核对（R1+ 必填）
- 观局卡路径：无。`docs/specs/` 目录不存在，`vault/projects/video-control/` 仅有 `知识-短视频中控台项目.md`（项目知识卡），无任务级观局卡（`<task-id>-guanju.md`）。
- 卡片是否齐全：否（缺失）。
- 错判据：未写（无观局卡）。
- 落子闸六道门结果：未执行（无观局卡，且本验证为只读复核，不进入执行）。
- 判断结论是否被绕过：否（验证者未执行代码，仅记录）。

## 交互状态矩阵（视觉/复刻任务必填）
| 状态 | 四宫格 | 双排格 | 单格 | 备注 |
| --- | --- | --- | --- | --- |
| 待机 | N/A | N/A | N/A | 非交互复刻任务 |
| 倒计时 | N/A | N/A | N/A | — |
| 播放 | N/A | N/A | N/A | — |
| 暂停/续播 | N/A | N/A | N/A | — |
| 循环重启 | N/A | N/A | N/A | — |
| 结束态 | N/A | N/A | N/A | — |
本任务为数据看板 Web 应用，非视觉/复刻交互任务，交互状态矩阵不适用；L3 四状态截图（default/platform/sort/empty）已作为视觉证据，见 docs/reviews/V-001-shot-*.png。

## 证据
- 后端：`pytest` 20 passed；`vitest` 12 passed；`tsc --noEmit` 通过；`vite build` 成功。
- L3：`tools/check.js` 输出"全部检查通过"，四状态截图 + 并排对照图各 4 张齐全（`V-001-shot-default/platform/sort/empty.png`、`V-001-side-*.png`）。
- 接口实测样例见上文"四接口实测响应样例"。
- 截图文件：`docs/reviews/V-001-shot-default.png` 等 8 张（见证据目录）。

## 阻断问题（若有，清零前不得合并）
- 阻断 1：后端 `fetch_contents` 的 `sort` 参数被忽略（`api.ts` 硬编码 `sort=plays`），后端升序分支为死代码，接口契约与实现不一致。修复方向：让 `api.ts` 透传 `sort`，或明确后端不承接排序并在文档标注。
- 阻断 2：`fetch_overview` 全表求和与 trend/contents 的 range 窗口口径不一致，概览卡数值与趋势图/明细表不同口径。修复方向：overview 增加 range 参数并对齐窗口，或文档明确"概览=全平台累计"口径。
- 观局卡缺失：任务为 R1+（新项目首个功能任务），按 `control/policies/guanju-decision.md` 应在派发/执行前生成观局卡，当前缺失。建议补齐观局卡后再合并。

## 备注
- 验证期间未修改任何源码（`git status` 干净，仅生成 `docs/reviews/*.png` 证据文件）。
- `tools/check.js` 在 Windows 下 `stopAll()` 用 `taskkill /T /F` 结束子进程，个别进程已退出时报 "process not found"，属清理噪声，不影响检查结论。
- 建议合并前处理 2 项阻断问题并补齐观局卡；非阻断项（鉴权/CORS、lint 误报、测试盲区）可在后续迭代处理。
