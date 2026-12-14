"""数据访问层：SQLite + 确定性 mock 播种。

设计要点：
- DB 文件落在项目根 `.local/`（不进 Git，见 .gitignore）。
- mock 数据完全由确定性公式生成（无 random 全局状态、无时间依赖以外的随机源），
  两次启动播种结果一致（幂等播种，测试 tests/test_seed.py 验证）。
- 平台数据规模：抖音 90 天全量 / 视频号 30 天部分 / 小红书空（演示空态）。
"""

from __future__ import annotations

import sqlite3
import threading
import zlib
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parents[2] / ".local" / "dashboard.db"

PLATFORMS: tuple[str, ...] = ("douyin", "channels", "xiaohongshu")
PLATFORM_LABELS: dict[str, str] = {
    "douyin": "抖音",
    "channels": "视频号",
    "xiaohongshu": "小红书",
}
RANGES: tuple[int, ...] = (7, 30, 90)

# 各平台基准值（确定性 mock 的骨架）
_PLATFORM_BASE: dict[str, dict[str, float]] = {
    "douyin": {"plays": 185_000.0, "like_rate": 0.062, "comment_rate": 0.018, "followers": 128_400},
    "channels": {"plays": 64_000.0, "like_rate": 0.051, "comment_rate": 0.012, "followers": 45_200},
    "xiaohongshu": {"plays": 0.0, "like_rate": 0.0, "comment_rate": 0.0, "followers": 0},
}

_local = threading.local()


def _connect() -> sqlite3.Connection:
    """返回线程局部连接（FastAPI 多线程安全）。"""
    conn = getattr(_local, "conn", None)
    if conn is None:
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        _local.conn = conn
    return conn


def get_conn() -> sqlite3.Connection:
    """对外暴露连接，并确保表结构与 seed 就绪。"""
    conn = _connect()
    ensure_schema(conn)
    ensure_seeded(conn)
    return conn


# ---------------------------------------------------------------- 确定性伪随机

def _lcg(seed: int) -> int:
    """线性同余确定性伪随机（不依赖 random 模块，跨进程稳定）。"""
    x = (seed & 0x7FFFFFFF) or 1
    x = (x * 1103515245 + 12345) & 0x7FFFFFFF
    return x


def _rand01(seed: int) -> float:
    return _lcg(seed) / 0x7FFFFFFF


# ---------------------------------------------------------------- 表结构

_SCHEMA = """
CREATE TABLE IF NOT EXISTS seed_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contents (
    id          INTEGER PRIMARY KEY,
    platform    TEXT NOT NULL,
    title       TEXT NOT NULL,
    published_at TEXT NOT NULL,
    plays       INTEGER NOT NULL,
    likes       INTEGER NOT NULL,
    comments    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contents_platform ON contents(platform);
CREATE INDEX IF NOT EXISTS idx_contents_published ON contents(published_at);
CREATE TABLE IF NOT EXISTS briefs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    topic       TEXT NOT NULL,
    platform    TEXT NOT NULL,
    style       TEXT NOT NULL DEFAULT '',
    engine      TEXT NOT NULL,
    content     TEXT NOT NULL,
    created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_briefs_created ON briefs(created_at);
"""


def ensure_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(_SCHEMA)
    # V-004 迁移：briefs 表加 node 列（按节点类型区分留痕，加列而非另起平行表；
    # 存量 V-003 行默认 'brief'，语义与 V-003 一致——V-003 只有文案一个真实节点）。
    cols = {r[1] for r in conn.execute("PRAGMA table_info(briefs)")}
    if "node" not in cols:
        conn.execute("ALTER TABLE briefs ADD COLUMN node TEXT NOT NULL DEFAULT 'brief'")
    conn.commit()


# ---------------------------------------------------------------- 确定性播种

_DOUYIN_TITLES = [
    "城市夜跑 vlog｜江边十公里", "周末市集探店合集", "十分钟学会家常红烧肉",
    "雨天咖啡馆的一人食", "新手机开箱与一周体验", "通勤路上的随手拍",
    "凌晨四点的批发市场", "小户型收纳改造全记录", "海边日出延时摄影",
    "和爸妈的一顿晚饭", "老巷子里的修表匠人", "一个人逛美术馆",
    "冬夜火锅局筹备日记", "阳台小菜园收获季", "徒步武功山两日线",
    "深夜电台：聊聊近况", "旧物改造：木托盘变边几", "早餐店排队一小时值得吗",
    "骑行环湖 60 公里", "给十年后的自己录段话", "台风来临前的一小时",
    "巷子深处的糖水铺", "凌晨机场的最后一班", "年终总结：这一年我拍了什么",
]
_CHANNELS_TITLES = [
    "视频号创作者大会精华版", "本地生活探店：老字号面馆", "职场新人避坑指南",
    "周末亲子手工课", "城市漫步路线推荐", "健康饮食一周搭配",
    "摄影入门三脚架怎么选", "读书会本期共读笔记", "方言小剧场爆笑日常",
    "社区团购开箱实测",
]


# 各平台发布日偏移（天数前）：抖音最近 7 天每天一条 + 8~28 天隔天一条 + 35~60 天每 5 天一条；
# 视频号最近 10 天每天一条；小红书无内容（演示空态）。
_DOUYIN_OFFSETS = [0, 1, 2, 3, 4, 5, 6] + list(range(8, 29, 2)) + list(range(35, 61, 5))
_CHANNELS_OFFSETS = list(range(0, 10))


def _build_contents(platform: str) -> list[dict[str, Any]]:
    """按确定性公式生成内容行。published_at 相对今天偏移；
    id 按平台分段（平台序号 * 10000 + 序号），避免跨平台主键冲突。
    播种幂等由 seed_meta 标记保证不重复插入。"""
    base = _PLATFORM_BASE[platform]
    if platform == "douyin":
        titles, offsets = _DOUYIN_TITLES, _DOUYIN_OFFSETS
    elif platform == "channels":
        titles, offsets = _CHANNELS_TITLES, _CHANNELS_OFFSETS
    else:
        return []  # 小红书：空平台，演示空态

    today = date.today()
    pid = PLATFORMS.index(platform) * 10000
    rows: list[dict[str, Any]] = []
    for i, day_offset in enumerate(offsets):
        published = today - timedelta(days=day_offset + 1)
        seed = zlib.crc32(f"{platform}:{i}".encode("utf-8"))
        wave = 0.55 + 0.9 * _rand01(seed)  # 播放基数波动
        plays = int(base["plays"] * wave * (1 + 0.35 * _rand01(seed + 7)))
        likes = int(plays * base["like_rate"] * (0.7 + 0.6 * _rand01(seed + 11)))
        comments = int(likes * base["comment_rate"] * (0.8 + 0.5 * _rand01(seed + 13)))
        rows.append(
            {
                "id": pid + i + 1,
                "platform": platform,
                "title": titles[i % len(titles)],
                "published_at": published.isoformat(),
                "plays": plays,
                "likes": likes,
                "comments": comments,
            }
        )
    return rows


def ensure_seeded(conn: sqlite3.Connection) -> bool:
    """幂等播种：已播种则直接返回 False，否则插入确定性数据并打标记。"""
    row = conn.execute("SELECT value FROM seed_meta WHERE key='seeded_version'").fetchone()
    if row is not None:
        return False
    for platform in PLATFORMS:
        for item in _build_contents(platform):
            conn.execute(
                "INSERT OR IGNORE INTO contents "
                "(id, platform, title, published_at, plays, likes, comments) "
                "VALUES (:id, :platform, :title, :published_at, :plays, :likes, :comments)",
                item,
            )
    conn.execute(
        "INSERT OR REPLACE INTO seed_meta (key, value) VALUES ('seeded_version', '1')"
    )
    conn.commit()
    return True


# ---------------------------------------------------------------- 查询

def _validate_platform(platform: str) -> str:
    if platform not in PLATFORMS:
        raise ValueError(f"未知平台: {platform}")
    return platform


def _validate_range(rng: int) -> int:
    if rng not in RANGES:
        raise ValueError(f"时间范围必须是 {RANGES} 之一")
    return rng


def list_platforms() -> list[dict[str, str]]:
    return [{"id": p, "label": PLATFORM_LABELS[p]} for p in PLATFORMS]


def date_window(rng: int) -> tuple[date, date]:
    today = date.today()
    return today - timedelta(days=rng - 1), today


def fetch_overview(platform: str, rng: int) -> dict[str, Any]:
    """概览四卡：与 trend/contents 同 range 时间窗口口径（date_window），
    确保概览卡与趋势图/明细表同屏数据一致。
    followers 为账号级累计值，不随时间窗口变化。"""
    _validate_platform(platform)
    _validate_range(rng)
    conn = get_conn()
    start, end = date_window(rng)
    row = conn.execute(
        "SELECT COALESCE(SUM(plays),0) AS plays, COALESCE(SUM(likes),0) AS likes, "
        "COALESCE(SUM(comments),0) AS comments FROM contents "
        "WHERE platform=? AND published_at BETWEEN ? AND ?",
        (platform, start.isoformat(), end.isoformat()),
    ).fetchone()
    followers = int(_PLATFORM_BASE[platform]["followers"])
    return {
        "platform": platform,
        "label": PLATFORM_LABELS[platform],
        "range": rng,
        "plays": int(row["plays"]),
        "likes": int(row["likes"]),
        "comments": int(row["comments"]),
        "followers": followers,
    }


def fetch_trend(platform: str, rng: int) -> dict[str, Any]:
    _validate_platform(platform)
    _validate_range(rng)
    conn = get_conn()
    start, end = date_window(rng)
    rows = conn.execute(
        "SELECT substr(published_at,1,10) AS d, SUM(plays) AS plays "
        "FROM contents WHERE platform=? AND published_at BETWEEN ? AND ? "
        "GROUP BY d ORDER BY d",
        (platform, start.isoformat(), end.isoformat()),
    ).fetchall()
    points = [
        {"date": r["d"], "plays": int(r["plays"] or 0)}
        for r in rows
        if int(r["plays"] or 0) > 0
    ]
    return {
        "platform": platform,
        "range": rng,
        "points": points,
        "total": sum(p["plays"] for p in points),
    }


def fetch_contents(platform: str, rng: int, sort: str = "plays") -> dict[str, Any]:
    _validate_platform(platform)
    _validate_range(rng)
    if sort not in ("plays", "plays_asc"):
        raise ValueError("sort 仅支持 plays / plays_asc")
    conn = get_conn()
    start, end = date_window(rng)
    order = "ASC" if sort == "plays_asc" else "DESC"
    rows = conn.execute(
        "SELECT title, published_at, plays, likes, comments FROM contents "
        "WHERE platform=? AND published_at BETWEEN ? AND ? "
        f"ORDER BY plays {order}",
        (platform, start.isoformat(), end.isoformat()),
    ).fetchall()
    items = [
        {
            "title": r["title"],
            "published_at": r["published_at"],
            "plays": int(r["plays"]),
            "likes": int(r["likes"]),
            "comments": int(r["comments"]),
        }
        for r in rows
    ]
    return {
        "platform": platform,
        "range": rng,
        "sort": sort,
        "items": items,
    }


# ---------------------------------------------------------------- briefs（V-003 内容工作台）

def _now() -> str:
    return datetime.now().isoformat(sep=" ", timespec="seconds")


def _row_to_brief(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "topic": row["topic"],
        "platform": row["platform"],
        "style": row["style"],
        "engine": row["engine"],
        "content": row["content"],
        "created_at": row["created_at"],
        "node": row["node"],
    }


def insert_brief(
    topic: str,
    platform: str,
    style: str,
    engine: str,
    content: str,
    node: str = "brief",
) -> dict[str, Any]:
    """生成留痕：选题/平台/风格/引擎/内容/时间入库（V-004 起按节点类型区分，
    默认 'brief' 兼容 V-003 存量行；不另起平行表）。"""
    conn = get_conn()
    cur = conn.execute(
        "INSERT INTO briefs (topic, platform, style, engine, content, created_at, node) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (topic, platform, style, engine, content, _now(), node),
    )
    conn.commit()
    brief = get_brief(cur.lastrowid)
    assert brief is not None  # 刚插入，必存在
    return brief


def get_brief(brief_id: int) -> dict[str, Any] | None:
    conn = get_conn()
    row = conn.execute("SELECT * FROM briefs WHERE id = ?", (brief_id,)).fetchone()
    return _row_to_brief(row) if row is not None else None


def list_briefs() -> list[dict[str, Any]]:
    """存量稿列表：时间倒序（created_at 降序，同秒按 id 降序）。"""
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM briefs ORDER BY created_at DESC, id DESC"
    ).fetchall()
    return [_row_to_brief(r) for r in rows]


def update_brief_content(brief_id: int, content: str) -> dict[str, Any] | None:
    """稿面编辑：仅更新 content，其余留痕字段不动。"""
    conn = get_conn()
    cur = conn.execute(
        "UPDATE briefs SET content = ? WHERE id = ?", (content, brief_id)
    )
    conn.commit()
    if cur.rowcount == 0:
        return None
    brief = get_brief(brief_id)
    assert brief is not None
    return brief
