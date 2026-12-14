"""V-004 Agent 编排面板路由：/api/orchestrator（节点定义 / 手动触发 / 真实能力统计）。

设计要点：
- 节点状态单一事实源：NODES 注册表（真实/mock/占位 + 角标文案），前端图从
  GET /api/orchestrator/nodes 渲染，不在前端硬编码角色状态（防 mock 边界稀释）。
- 触发契约：POST /api/orchestrator/trigger 统一入口——
  * 真实节点（文案）：复用 briefs.generate_and_store（与 /api/briefs 同一代码路径，
    参数校验/引擎调用/错误映射一致），真实生成留痕入 briefs 表（node 列区分）。
  * mock/占位节点：返回 400 + 明确文案（不 500、不静默忽略、不流转）。
- 统计口径：与看板同 platform + range 窗口（db.date_window 同源），
  mock/占位节点触发返回 400 不入库，天然不计入真实能力统计。
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from src.api import briefs, db

router = APIRouter(prefix="/api/orchestrator", tags=["orchestrator"])

# ---------------------------------------------------------------- 节点注册表（单一事实源）

NODE_TOPIC = "topic"  # 选题 Agent：mock 数据输入（V-002 延期）
NODE_BRIEF = "brief"  # 文案 Agent：真实能力（调 /api/briefs 同源管线）
NODE_SPOKEN = "spoken"  # 口播 Agent：占位（P2 边界）
NODE_ANALYTICS = "analytics"  # 数据分析 Agent：占位（能力未定义）
NODE_TRAFFIC = "traffic"  # 引流 Agent：占位（能力未定义）

NODES: dict[str, dict[str, str]] = {
    NODE_TOPIC: {
        "id": NODE_TOPIC,
        "label": "选题 Agent",
        "kind": "mock",  # 空心节点 + 角标
        "badge": "数据 mock，V-002 延期",
        "hint": "选题数据输入为 mock：合规采集方案未落地（V-002 延期），无真实数据源。",
        "reject": "选题 Agent 数据输入为 mock（V-002 延期）：无真实采集数据，触发被拒绝，不流转",
    },
    NODE_BRIEF: {
        "id": NODE_BRIEF,
        "label": "文案 Agent",
        "kind": "real",  # 实心节点
        "badge": "真实能力",
        "hint": "真实能力：点击触发即调生成管线真实出稿并留痕（briefs 表）。",
        "reject": "",
    },
    NODE_SPOKEN: {
        "id": NODE_SPOKEN,
        "label": "口播 Agent",
        "kind": "placeholder",  # 空心节点 + 角标
        "badge": "P2 边界",
        "hint": "占位：数字人口播引擎为 P2 既定边界，本切片不实现。",
        "reject": "口播 Agent 为占位（P2 边界）：数字人引擎未接入，触发被拒绝，不流转",
    },
    NODE_ANALYTICS: {
        "id": NODE_ANALYTICS,
        "label": "数据分析 Agent",
        "kind": "placeholder",  # 空心节点 + 角标
        "badge": "能力未定义",
        "hint": "占位：数据分析能力形态未定义，本切片不实现任何能力。",
        "reject": "数据分析 Agent 能力未定义：占位不实现，触发被拒绝，不流转",
    },
    NODE_TRAFFIC: {
        "id": NODE_TRAFFIC,
        "label": "引流 Agent",
        "kind": "placeholder",  # 空心节点 + 角标
        "badge": "能力未定义",
        "hint": "占位：引流能力形态未定义，本切片不实现任何能力。",
        "reject": "引流 Agent 能力未定义：占位不实现，触发被拒绝，不流转",
    },
}

# 链路边：主链 选题→文案→口播；文案下游分叉 数据分析/引流（可视化骨架，非自动 DAG）
EDGES: list[tuple[str, str]] = [
    (NODE_TOPIC, NODE_BRIEF),
    (NODE_BRIEF, NODE_SPOKEN),
    (NODE_BRIEF, NODE_ANALYTICS),
    (NODE_BRIEF, NODE_TRAFFIC),
]


class TriggerRequest(BaseModel):
    """面板触发请求：node 必填；真实节点（文案）透传 topic/platform/style 生成参数。"""

    node: str = Field(description="topic | brief | spoken | analytics | traffic")
    topic: str = Field(default="", max_length=200, description="选题标题（真实节点必填）")
    platform: str = Field(default="", description="douyin | channels | xiaohongshu（真实节点必填）")
    style: str = Field(default="", max_length=100, description="风格：种草 / 干货 / 剧情 等")


@router.get("/nodes")
def list_nodes() -> dict:
    """五角色节点定义：真实=实心、mock/占位=空心+角标（前端渲染唯一数据源）。"""
    return {
        "nodes": [NODES[nid] for nid in (NODE_TOPIC, NODE_BRIEF, NODE_SPOKEN, NODE_ANALYTICS, NODE_TRAFFIC)],
        "edges": [{"from": src, "to": dst} for src, dst in EDGES],
    }


@router.post("/trigger", status_code=201)
def trigger(payload: TriggerRequest) -> dict:
    """手动触发一次节点流转：
    - 文案（真实）：参数透传 → briefs.generate_and_store（与 /api/briefs 同路径）→ 真实生成留痕；
    - mock/占位：400 + 明确文案（不流转、不入库、不 500）。
    """
    node = payload.node
    if node == NODE_BRIEF:
        # 真实节点：参数透传 → briefs.generate_and_store（与 /api/briefs 同路径）→ 真实生成留痕
        return briefs.generate_and_store(payload.topic, payload.platform, payload.style)
    info = NODES.get(node)
    if info is not None:
        # mock/占位节点：明确拒绝（400），不静默忽略、不 500、不流转
        raise HTTPException(status_code=400, detail=info["reject"])
    raise HTTPException(status_code=400, detail=f"未知节点: {node}")


@router.get("/stats")
def stats(
    platform: str = Query(..., description="douyin | channels | xiaohongshu"),
    range: int = Query(7, description="7 | 30 | 90，与看板 overview 同时间窗口口径"),
) -> dict:
    """面板链路流转统计：仅真实节点（文案）生成计数，与看板同 platform+range 窗口
    （db.date_window 同源，不概览全量 vs 趋势窗口分裂）；mock/占位触发返回 400 不入库，
    不计入真实能力统计（mock_counted=false 明示）。"""
    if platform not in db.PLATFORMS:
        raise HTTPException(status_code=400, detail=f"未知平台: {platform}")
    if range not in db.RANGES:
        raise HTTPException(status_code=400, detail=f"时间范围必须是 {db.RANGES} 之一")
    conn = db.get_conn()
    start, end = db.date_window(range)
    row = conn.execute(
        "SELECT COUNT(*) AS n FROM briefs "
        "WHERE node = 'brief' AND platform = ? AND date(created_at) BETWEEN ? AND ?",
        (platform, start.isoformat(), end.isoformat()),
    ).fetchone()
    return {
        "platform": platform,
        "label": db.PLATFORM_LABELS[platform],
        "range": range,
        "generated": int(row["n"]),
        "window_start": start.isoformat(),
        "window_end": end.isoformat(),
        "mock_counted": False,
        "note": "mock/占位节点触发返回 400 不入库，不计入真实能力统计",
    }
