"""L2：mock 数据播种幂等（两次启动数据一致）+ 平台数据规模。"""

import hashlib
import sqlite3
from pathlib import Path

import pytest

from src.api import db


@pytest.fixture()
def fresh_db(tmp_path, monkeypatch):
    """每个测试用独立临时库，避免污染真实 .local/dashboard.db。"""
    db_path = tmp_path / "dashboard.db"
    monkeypatch.setattr(db, "DB_PATH", db_path)
    conn = sqlite3.connect(str(db_path))
    db.ensure_schema(conn)
    return conn


def _contents_hash(conn: sqlite3.Connection) -> str:
    rows = conn.execute("SELECT * FROM contents ORDER BY id").fetchall()
    payload = b"".join(str(tuple(r)).encode() for r in rows)
    return hashlib.md5(payload).hexdigest()


def test_seed_is_idempotent(fresh_db):
    """两次播种：数据完全一致，且第二次不重复插入。"""
    db.ensure_seeded(fresh_db)
    first = _contents_hash(fresh_db)
    assert db.ensure_seeded(fresh_db) is False  # 已播种，幂等返回 False
    second = _contents_hash(fresh_db)
    assert first == second
    count = fresh_db.execute("SELECT COUNT(*) FROM contents").fetchone()[0]
    assert count == 34  # 抖音 24 + 视频号 10 + 小红书 0


def test_platform_data_shape(fresh_db):
    db.ensure_seeded(fresh_db)
    for platform, expected in (("douyin", 24), ("channels", 10), ("xiaohongshu", 0)):
        n = fresh_db.execute(
            "SELECT COUNT(*) FROM contents WHERE platform=?", (platform,)
        ).fetchone()[0]
        assert n == expected, f"{platform} 应有 {expected} 条内容"


def test_seeded_across_two_connections(tmp_path, monkeypatch):
    """模拟两次启动：两个连接先后播种，内容一致（幂等）。"""
    db_path = tmp_path / "dashboard.db"
    monkeypatch.setattr(db, "DB_PATH", db_path)
    conn_a = sqlite3.connect(str(db_path))
    db.ensure_schema(conn_a)
    db.ensure_seeded(conn_a)
    conn_b = sqlite3.connect(str(db_path))
    db.ensure_schema(conn_b)
    db.ensure_seeded(conn_b)
    assert _contents_hash(conn_a) == _contents_hash(conn_b)
    conn_a.close()
    conn_b.close()
