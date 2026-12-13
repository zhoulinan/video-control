# V-001 数据看板重验证报告（修复轮复验）

## 结论
- 通过（2 项阻断已清零；可提议合并 main，待 owner 决定）

## 复核范围
- 任务编号：V-001（数据看板）
- Worktree 路径与分支：C:\workspace\worktrees\video-control，分支 executor/executor-2-t1
- 基线提交 → HEAD：e85469e（立项初始化）→ 4c5b16a（L3）→ fe49c11（修复两阻断）→ 9398c86（观局卡 docs/specs/V-001-guanju.md）
- 验证者：codex（独立重验证 worker），与执行者 pi 不同；只验证不改码、未合并。
- 复验对象：上一轮 codex 验证（docs/reviews/V-001-verify.md）发现的 2 项阻断 + 观局卡缺失。

## 阻断 1 复核（sort 透传后端）
- 修复内容：api.ts.fetchContents 增加 sort 参数并透传（plays | plays_asc），App.tsx 将 url.sortDir（desc/asc）映射为后端枚举 plays/plays_asc，并已加入主数据 useEffect 依赖数组（[url.platform, url.range, url.sortDir, retryKey]）。
- 后端活代码确认：db.fetch_contents 的 ORDER BY plays ASC 分支现可达；非法 sort（bad）返回 400。
- 实测单调性（HTTP 200，抖音 range=90，24 条）：
  - sort=plays → plays 序列单调不增（first=321376, last=123826），mono=True
  - sort=plays_asc → plays 序列单调不减（first=123826, last=321376），mono=True
- 前端切换排序触发重取：URL ?platform=douyin&range=7&sort=plays_asc 时明细表按播放升序渲染（L3 截图 V-001-shot-sort.png 首行 15.12万，末行 31.6万），旧"后端死代码"问题消除。
- 结论：阻断 1 已修复，无残留。

## 阻断 2 复核（overview 同 range 窗口口径）
- 修复内容：fetch_overview(platform, rng) 按 date_window(rng) 与 trend/contents 同窗口求和；followers 保持账号级累计（不随 range 变化）；响应返回 range 字段。
- 实测一致性（HTTP 200，抖音，三档 range）：
  | range | overview.plays | trend.total | contents 求和 | 一致 |
  | 7 | 1361685 | 1361685 | 1361685 | OK |
  | 30 | 3862452 | 3862452 | 3862452 | OK |
  | 90 | 5217203 | 5217203 | 5217203 | OK |
- range 变化同步：overview.plays 随 7→30→90 递增（pytest test_overview_range_changes_window 断言覆盖）。
- 非法 range：trend?range=15、overview?range=15 均返回 400（"时间范围必须是 (7, 30, 90) 之一"）。
- followers 口径：followers=128400 在三档 range 恒定，未与窗口求和混淆。
- 结论：阻断 2 已修复，无残留。

## 观局卡核对
- 观局卡路径：docs/specs/V-001-guanju.md（提交 9398c86 补齐）。
- 必填字段核对（对照 control/templates/guanju-card.template.md）：
  - 错判据：已写——重验证仍报"sort 被忽略/后端升序死代码"或"overview 与 trend/contents 窗口口径不一致"即判断错误，修复后一轮内看。OK
  - 落子闸六道门退回环：六门全过（1 四因齐 / 2 无偏差 / 3 验过尸 / 4 期望值为正 / 5 有根 / 6 失先有兑价），无退回环。OK
  - 四归类每类改什么/不改什么：质料变了→不改方法与止损；形式错了→改结构（api.ts 透传 sort、overview 加 range 同窗口）、不改目的；动力没触发→改触发机制（观局卡与规格/派发同步产出）、不改判断；目的漂移→不改目的与动作。OK
  - 已排除清单增量：排序纯前端（契约分裂）、概览全量口径（同屏不一致）、删后端升序分支（弱化门禁）三条已排除并写明理由。OK
- 结论：观局卡齐全，流程缺口已补。

## 三层门禁复跑结果
- L1 静态门禁：tsc --noEmit 通过；vite build 成功；vitest 12 passed（sort 3 / format 5 / table 4）。
- L2 逻辑与产物门禁：pytest 22 passed（含新增回归 test_overview_matches_trend_window、test_overview_range_changes_window）。
- L3 运行态门禁：tools/check.js 全部通过——后端 uvicorn:8901、前端 vite preview:8902 可达；三平台 overview/trend/contents 可达；四状态截图 + 并排对照图齐全（V-001-shot-*.png / V-001-side-*.png 各 4 张），DOM 核验与控制台零 Error。
- 基线一致性：此前全绿基线（pytest 20→22、vitest 12、tsc、L3）未被破坏。

## 负面找茬复查（修复引入的新问题）
1. [口径] overview 同窗口求和 vs followers 累计：实测 followers 三档 range 恒定 128400，未与窗口求和混淆，OverviewCards 四卡口径一致。OK
2. [枚举一致性] 前端 SortDir='desc'|'asc' → 后端 plays|plays_asc 映射：App.tsx 双向一致（写入 plays_asc/plays，读取 plays_asc→asc）；后端非法 sort=bad 返回 400。OK
3. [默认值] overview 不带 range 时默认 7（与 trend/contents 默认一致），无口径漂移。OK
4. [回归] L3 截图证据随新口径刷新（overview 数值由全量 5217203 → 7 天 1361685），tools/check.js 复跑全绿。OK
- 未发现修复引入的新阻断；原验证报告中的非阻断项（鉴权/CORS、lint 误报、App 级测试盲区）仍在，不阻塞合并。

## 证据
- 后端：pytest 22 passed；接口实测单调性/窗口一致性/400 样例见上文。
- 前端：vitest 12 passed；tsc --noEmit 通过。
- L3：tools/check.js 输出"全部检查通过"；截图 docs/reviews/V-001-shot-default/platform/sort/empty.png 与并排图 V-001-side-*.png。
- 观局卡：docs/specs/V-001-guanju.md。

## 阻断问题
- 无（2 项阻断已清零）。

## 备注
- 验证期间未修改任何源码；报告写入 docs/reviews/V-001-reverify.md（新增）。
- tools/check.js 在 Windows 下 stopAll() 用 taskkill /T /F，个别已退出进程报清理噪声，不影响结论。
- 建议：owner 可决定是否合并 V-001 到 main；观局卡"与派发同步产出"可转规则候选。
