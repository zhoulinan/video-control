# V-001 数据看板切片规格（短视频运营自动化中控台 · 首个落地切片）

> 项目：V（video-control）· 风险等级：R1 · 观局卡：GJ-002（结论：进，小试范围 = 本切片）
> 对照拆解：docs/reviews/V-001-reference-teardown.md（区块 1/2/3/4 复刻，5/6 降级占位，7/8 不做）

## 基线与依赖（R1+ 必填）
- 基线分支与 commit：main @ e85469e（立项初始化提交）
- 依赖分支 / 前置工作：无（首任务）
- 基线发现缺功能时的处理：停手回报，不得自行改基线

## 目标与边界
- **要做什么**：交付可本地运行的多平台数据看板 Web 应用
  - 前端 React（Vite 脚手架）、后端 FastAPI、SQLite、Docker Compose 一键起
  - 首切片功能：平台 Tab（抖音/视频号/小红书三 Tab 切换）、4 张概览卡（播放/点赞/评论/涨粉）、播放量趋势折线图（7/30/90 天切换）、内容明细表（标题/发布时间/播放/点赞/评论，按播放排序）
  - 数据全部来自**服务端 mock 数据集**（规格固定的确定性数据，不得接真实采集）
  - 采集适配器只留**接口占位**：`src/collectors/` 提供 BaseCollector 抽象与三平台空实现（raise NotImplementedError），不落地采集逻辑
- **降级方案**：区块 5（跨账号对比）、区块 6（导出）仅留按钮/接口占位
- **明确不做**：真实平台采集、账号管理后台、Agent 编排、内容 production、多用户/权限、导出实现、跨账号对比

## 可勾选交互与状态清单（R1+ 必填）
- [ ] 平台 Tab 切换：三 Tab（抖音/视频号/小红书），切换后三区数据联动更新，无闪烁跳变
- [ ] 时间范围切换：7/30/90 天，切换后趋势图与明细表时间窗一致
- [ ] 明细表排序：按播放列排序，再次点击切换升降序，排序列高亮
- [ ] 空态：切换到无数据平台显示空态插画 + 文案，不渲染空表格
- [ ] 加载态：数据请求期间显示骨架/loading，表头不抖动
- [ ] 错误态：接口失败显示错误条 + 重试按钮，不白屏
- [ ] 数值格式化：万/亿缩写，hover 显示精确值
- [ ] 响应式：桌面优先，宽度 ≥1280px 无横向滚动；1024px 不破版

## 技术栈与结构（写死）
- 前端：React 18 + Vite + TypeScript（或 JS，以脚手架默认为准），状态管理用 hooks 即可，不引入重框架
- 后端：FastAPI，入口 `src/api/main.py`，数据访问层 `src/api/db.py`（SQLite，启动时播种确定性 mock 数据）
- 目录：`src/frontend/`（React）、`src/api/`（FastAPI）、`src/collectors/`（采集占位）、`tests/`（pytest + 前端 vitest 或等价）
- SQLite 文件落在 `.local/`（不进 Git）；Docker Compose 一键起前后端

## 分层验收命令
- **L1 静态门禁**：`npm run lint`（前端，若引入 eslint）+ `python -m pytest tests/ -q` 全绿 + `python -m compileall src -q` 无错
- **L2 逻辑与产物门禁**：pytest 覆盖——mock 数据播种幂等（两次启动数据一致）、平台 Tab 切换接口返回对应平台数据、时间范围参数影响趋势数据；前端组件测试覆盖排序/空态/格式化逻辑
- **L3 运行态门禁**：`docker compose up`（或本地 uvicorn + vite dev）后浏览器打开，`node tools/check.js` 扩展为真实检查脚本（启动 + 主页可达 + 三 Tab 可切换 + 截图存 `docs/reviews/V-001-shot-*.png`）全绿

## 证据要求
- 修改文件清单（交Orchestrator归档）
- L1/L2/L3 命令完整输出
- 运行态截图：默认态、平台切换态、排序态、空态（左参照区块描述，右当前截图，同一状态并排）
- 未完成项与残余差距（如有，降级项必须列出）

## 交接格式
按 `control/templates/worker-report.template.md` 输出。

## 授权范围
允许修改：
- `src/frontend/`、`src/api/`、`src/collectors/`（仅占位）、`tests/`、`tools/check.js`、`docker-compose.yml`、`requirements.txt`/`package.json` 依赖声明

禁止修改：
- `docs/`（除 evidence 截图）、`AGENTS.md`、`CLAUDE.md`、`orca.yaml`、基线 e85469e 及更早历史
- 不得实现真实采集逻辑；不得连接任何真实平台
