"""V-003 内容工作台路由：/api/briefs（GET 列表 / POST 生成 / PUT 编辑）。

生成走 src/services/writer.py（引擎与 UI 分离）；存储走 db.briefs。
错误映射：参数 400；引擎不可用/缺密钥 503（明确文案）；调用失败/未达口径 502。
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from src.api import db
from src.services import writer

router = APIRouter(prefix="/api/briefs", tags=["briefs"])


class BriefCreate(BaseModel):
    topic: str = Field(min_length=1, max_length=200, description="选题标题")
    platform: str = Field(description="douyin | channels | xiaohongshu")
    style: str = Field(default="", max_length=100, description="风格：种草 / 干货 / 剧情 等")


class BriefUpdate(BaseModel):
    content: str = Field(min_length=1, description="编辑后的稿面")


def generate_and_store(topic: str, platform: str, style: str) -> dict[str, Any]:
    """生成 + 留痕主流程（V-003 /api/briefs 与 V-004 编排面板真实节点共用，
    保证两条入口的参数校验/引擎调用/错误映射完全一致）。"""
    topic = topic.strip()
    if platform not in db.PLATFORMS:
        raise HTTPException(status_code=400, detail=f"未知平台: {platform}")
    if not topic:
        raise HTTPException(status_code=400, detail="选题标题不能为空")
    try:
        result = writer.generate_brief(topic, platform, style.strip())
    except writer.EngineUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (writer.EngineFailureError, writer.QualityError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return db.insert_brief(
        topic=topic,
        platform=platform,
        style=style.strip(),
        engine=result["engine"],
        content=result["content"],
    )


@router.get("")
def list_briefs() -> dict:
    items = db.list_briefs()
    return {"items": items, "total": len(items)}


@router.post("", status_code=201)
def create_brief(payload: BriefCreate) -> dict:
    return generate_and_store(payload.topic, payload.platform, payload.style)


@router.put("/{brief_id}")
def update_brief(brief_id: int, payload: BriefUpdate) -> dict:
    if db.get_brief(brief_id) is None:
        raise HTTPException(status_code=404, detail="稿件不存在")
    updated = db.update_brief_content(brief_id, payload.content)
    if updated is None:
        raise HTTPException(status_code=404, detail="稿件不存在")
    return updated
