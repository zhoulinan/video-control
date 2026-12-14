"""V-004 L2：编排面板节点定义、手动触发契约（真实生成/mock 400/占位 400）、统计口径、留痕迁移。"""

import pytest
from fastapi.testclient import TestClient

from src.api import briefs, db
from src.services import writer
from src.api.main import app

client = TestClient(app)

GOOD_BRIEF = (
    "刷到就是缘分！\n"
    "今天三分钟讲透小户型收纳的三个关键动作，照做空间立省一半。\n"
    "第一步断舍离，第二步垂直收纳，第三步统一容器。\n"
    "觉得有用就点赞收藏，关注我下期继续拆。"
)


class FakeEngine:
    """测试注入的假引擎：按协议产出固定稿面，不依赖外部 API。"""

    def __init__(self, content: str, name: str = writer.ENGINE_CLAUDE):
        self.content = content
        self.name = name

    def generate(self, topic, platform, style, context):
        return self.content


@pytest.fixture()
def fresh_db(tmp_path, monkeypatch):
    """每个测试独立临时库，避免污染真实 .local/dashboard.db。"""
    db_path = tmp_path / "dashboard.db"
    monkeypatch.setattr(db, "DB_PATH", db_path)
    db._local.conn = None  # 重置线程局部连接，避免复用上测试的旧库
    return db.get_conn()


@pytest.fixture()
def fake_engine():
    original = writer._ENGINES.get(writer.ENGINE_CLAUDE)
    engine = FakeEngine(GOOD_BRIEF)
    writer.register_engine(engine)
    yield engine
    if original is not None:
        writer._ENGINES[writer.ENGINE_CLAUDE] = original  # 还原真实引擎注册
    else:
        writer._ENGINES.pop(writer.ENGINE_CLAUDE, None)


@pytest.fixture()
def no_key(monkeypatch):
    """确保环境无密钥：缺密钥态必须给明确提示而非 500。"""
    monkeypatch.delenv(writer.ENV_API_KEY, raising=False)
    monkeypatch.delenv(writer.ENV_API_BASE, raising=False)


# ---------------------------------------------------------------- 节点定义（单一事实源）

def test_nodes_endpoint_returns_five_roles_with_kind(fresh_db):
    """五角色节点定义：文案=真实，其余=mock/占位，角标文案齐全。"""
    res = client.get("/api/orchestrator/nodes")
    assert res.status_code == 200
    body = res.json()
    assert len(body["nodes"]) == 5
    by_id = {n["id"]: n for n in body["nodes"]}
    assert by_id["brief"]["kind"] == "real"
    assert by_id["topic"]["kind"] == "mock"
    assert by_id["topic"]["badge"] == "数据 mock，V-002 延期"
    for nid in ("spoken", "analytics", "traffic"):
        assert by_id[nid]["kind"] == "placeholder"
    assert by_id["spoken"]["badge"] == "P2 边界"
    assert by_id["analytics"]["badge"] == "能力未定义"
    assert by_id["traffic"]["badge"] == "能力未定义"
    # 链路骨架边存在（非空自动 DAG，仅可视化）
    assert {tuple(e) for e in [(x["from"], x["to"]) for x in body["edges"]]} >= {
        ("topic", "brief"),
        ("brief", "spoken"),
    }


def test_briefs_node_column_additive_migration(fresh_db):
    """V-004 迁移：briefs 表加 node 列；存量行默认 'brief'（兼容 V-003，不另起平行表）。"""
    conn = fresh_db
    cols = [r["name"] for r in conn.execute("PRAGMA table_info(briefs)")]
    assert "node" in cols
    conn.execute(
        "INSERT INTO briefs (topic, platform, style, engine, content, created_at) "
        "VALUES ('旧稿', 'douyin', '', 'claude-api', 'x', '2026-01-01 00:00:00')"
    )
    conn.commit()
    row = conn.execute("SELECT node FROM briefs WHERE topic='旧稿'").fetchone()
    assert row["node"] == "brief"


# ---------------------------------------------------------------- 手动触发契约

def test_trigger_brief_real_generation_persists_trace(fresh_db, fake_engine):
    """真实节点：点击触发 → 真实生成留痕（node=brief），与 /api/briefs 同源管线。"""
    res = client.post(
        "/api/orchestrator/trigger",
        json={"node": "brief", "topic": "小户型收纳改造", "platform": "douyin", "style": "干货"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["topic"] == "小户型收纳改造"
    assert body["platform"] == "douyin"
    assert body["style"] == "干货"
    assert body["engine"] == writer.ENGINE_CLAUDE
    assert body["content"] == GOOD_BRIEF
    assert body["node"] == "brief"

    row = db.get_brief(body["id"])
    assert row is not None and row["node"] == "brief"

    # 与 /api/briefs 共用留痕表：编排面板生成的稿同样出现在存量稿列表
    listed = client.get("/api/briefs").json()["items"]
    assert any(b["id"] == body["id"] for b in listed)


def test_trigger_brief_same_pipeline_as_briefs_endpoint(fresh_db, fake_engine):
    """参数透传契约：面板触发与 /api/briefs 走同一函数，参数枚举一致（非硬编码死代码）。"""
    import inspect

    from src.api import orchestrator

    assert "generate_and_store" in inspect.getsource(briefs)
    assert "generate_and_store" in inspect.getsource(orchestrator)  # 真实流转调通 /api/briefs 同源管线

    # 两条入口产出一致：同一选题/平台/风格生成结果相同
    r1 = client.post("/api/briefs", json={"topic": "城市夜跑 vlog", "platform": "douyin", "style": "剧情"})
    r2 = client.post(
        "/api/orchestrator/trigger",
        json={"node": "brief", "topic": "城市夜跑 vlog", "platform": "douyin", "style": "剧情"},
    )
    assert r1.status_code == r2.status_code == 201
    assert r1.json()["content"] == r2.json()["content"]


def test_trigger_brief_without_key_returns_503_hint(fresh_db, no_key):
    """真实节点缺密钥：503 明确文案（密钥环境变量注入，零入库），不 500。"""
    res = client.post(
        "/api/orchestrator/trigger",
        json={"node": "brief", "topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 503
    assert "MAAS_API_KEY" in res.json()["detail"]


def test_trigger_brief_missing_topic_rejected(fresh_db, fake_engine):
    """真实节点缺选题参数：明确 400/422，不静默补默认值。"""
    res = client.post(
        "/api/orchestrator/trigger",
        json={"node": "brief", "topic": "", "platform": "douyin"},
    )
    assert res.status_code in (400, 422)
    assert db.list_briefs() == []  # 未入库


def test_trigger_brief_invalid_platform_rejected(fresh_db, fake_engine):
    """真实节点未知平台：400 明确文案。"""
    res = client.post(
        "/api/orchestrator/trigger",
        json={"node": "brief", "topic": "x", "platform": "bogus"},
    )
    assert res.status_code == 400
    assert "未知平台" in res.json()["detail"]


def test_trigger_mock_node_returns_400_not_500(fresh_db, fake_engine):
    """选题 Agent（mock）：触发返回 400 + 明确文案，不 500、不静默忽略、不流转。"""
    res = client.post("/api/orchestrator/trigger", json={"node": "topic"})
    assert res.status_code == 400
    detail = res.json()["detail"]
    assert "mock" in detail
    assert "V-002" in detail
    assert db.list_briefs() == []  # 不入库、不流转


@pytest.mark.parametrize(
    "node,keyword",
    [
        ("spoken", "P2"),
        ("analytics", "能力未定义"),
        ("traffic", "能力未定义"),
    ],
)
def test_trigger_placeholder_nodes_return_400(fresh_db, fake_engine, node, keyword):
    """占位节点（口播/数据分析/引流）：触发返回 400 + 明确文案，不 500、不实现能力。"""
    res = client.post("/api/orchestrator/trigger", json={"node": node})
    assert res.status_code == 400
    assert keyword in res.json()["detail"]
    assert db.list_briefs() == []


def test_trigger_unknown_node_rejected(fresh_db):
    """未知节点：400 明确文案。"""
    res = client.post("/api/orchestrator/trigger", json={"node": "nonexistent"})
    assert res.status_code == 400
    assert "未知节点" in res.json()["detail"]


# ---------------------------------------------------------------- 统计口径

def test_stats_counts_real_generations_in_dashboard_window(fresh_db, fake_engine):
    """统计口径：真实生成计数与看板同 platform+range 窗口（date_window 同源）。"""
    client.post(
        "/api/orchestrator/trigger",
        json={"node": "brief", "topic": "稿一", "platform": "douyin"},
    )
    res = client.get("/api/orchestrator/stats?platform=douyin&range=7")
    assert res.status_code == 200
    body = res.json()
    assert body["generated"] == 1
    assert body["platform"] == "douyin"
    assert body["label"] == "抖音"
    assert body["mock_counted"] is False  # mock 触发不计入真实能力统计
    assert "mock" in body["note"]

    other = client.get("/api/orchestrator/stats?platform=channels&range=7").json()
    assert other["generated"] == 0


def test_stats_invalid_params_rejected(fresh_db):
    """统计参数与看板同枚举：非法 platform/range 返回 400。"""
    assert client.get("/api/orchestrator/stats?platform=bogus").status_code == 400
    assert client.get("/api/orchestrator/stats?platform=douyin&range=5").status_code == 400


def test_stats_window_matches_dashboard(fresh_db, fake_engine):
    """窗口一致性：stats 窗口与看板 overview 同 range 同源（同屏同窗口不分裂）。"""
    from datetime import date

    stats = client.get("/api/orchestrator/stats?platform=douyin&range=30").json()
    start, end = db.date_window(30)
    assert stats["window_start"] == start.isoformat()
    assert stats["window_end"] == end.isoformat()
    assert end == date.today()
