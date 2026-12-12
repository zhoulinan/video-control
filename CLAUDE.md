# Video-Control 项目协作规则

## 项目身份
- 项目 ID：V
- 项目名：video-control
- 主仓：C:\workspace\projects\video-control
- Worktree 根：C:\workspace\worktrees\video-control
- 目标：短视频运营自动化中控台（内容生产 + 数据看板 + 多 Agent 编排，发布除外；需求调研见 docs/需求拆解与调研报告.md）

## 目录职责
- docs/specs：任务规格
- docs/reviews：验证报告与复盘
- docs/decisions：项目决策
- src：源码
- tests：测试
- tools：项目检查脚本
- .shared：跨 Worktree 共享，不进 Git
- .local：本机状态，不共享

## 必跑命令
- 检查：echo "check video-control"（占位，首任务落地后替换为真实检查）

## 红线
- main 只接收合并。
- 一个任务一个 Worktree。
- 执行者不得担任验证者。
- 密钥不得写入仓库。
- 不做自动发布：各平台无稳定开放 API，发布走人工/半自动。
