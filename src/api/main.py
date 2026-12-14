"""FastAPI 入口：V-001 数据看板切片后端。

路由：
- GET /api/health          健康检查
- GET /api/platforms      平台列表
- GET /api/overview       概览四卡（platform + range，与 trend/contents 同窗口口径）
- GET /api/trend          播放量趋势（platform + range=7/30/90）
- GET /api/contents       内容明细（platform + range + sort）
- GET /api/briefs       存量稿件列表（时间倒序）
- POST /api/briefs       生成口播稿（选题卡：topic + platform + style）
- PUT /api/briefs/{id}   稿面编辑

数据全部来自 db.py 的确定性 mock 播种；采集适配器在 src/collectors/ 仅占位。
"""

from __future__ import annotations

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from src.api import db
from src.api.briefs import router as briefs_router
from src.api.orchestrator import router as orchestrator_router

app = FastAPI(title="video-control dashboard", version="0.1.0")

app.include_router(briefs_router)
app.include_router(orchestrator_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/platforms")
def platforms() -> dict[str, list[dict[str, str]]]:
    return {"platforms": db.list_platforms()}


@app.get("/api/overview")
def overview(
    platform: str = Query(..., description="douyin | channels | xiaohongshu"),
    range: int = Query(7, description="7 | 30 | 90，与 trend/contents 同时间窗口"),
) -> dict:
    try:
        return db.fetch_overview(platform, range)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/trend")
def trend(
    platform: str = Query(...),
    range: int = Query(7, description="7 | 30 | 90"),
) -> dict:
    try:
        return db.fetch_trend(platform, range)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/contents")
def contents(
    platform: str = Query(...),
    range: int = Query(7),
    sort: str = Query("plays", description="plays | plays_asc"),
) -> dict:
    try:
        return db.fetch_contents(platform, range, sort)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
