"""V-003 L2：briefs 生成留痕、失败降级、质量验收口径、数据来源校验。"""

import pytest
from fastapi.testclient import TestClient

from src.api import db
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


# ---------------------------------------------------------------- 生成留痕

def test_post_generates_and_persists_trace(fresh_db, fake_engine):
    """主流程：POST 生成 → 201 → briefs 表留痕（选题/平台/风格/引擎/时间）。"""
    res = client.post(
        "/api/briefs",
        json={"topic": "小户型收纳改造", "platform": "douyin", "style": "干货"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["topic"] == "小户型收纳改造"
    assert body["platform"] == "douyin"
    assert body["style"] == "干货"
    assert body["engine"] == writer.ENGINE_CLAUDE
    assert body["content"] == GOOD_BRIEF
    assert body["created_at"] != ""

    row = db.get_brief(body["id"])
    assert row is not None
    assert row["topic"] == body["topic"]
    assert row["engine"] == body["engine"]

    listed = client.get("/api/briefs").json()["items"]
    assert any(b["id"] == body["id"] for b in listed)


def test_generate_trace_uses_dashboard_realtime_data(fresh_db, fake_engine):
    """引用数据链路：生成上下文来自 V-001 实时接口（非硬编码）。"""
    context = writer.dashboard_context("douyin")
    overview = db.fetch_overview("douyin", 7)
    assert context["plays"] == overview["plays"] > 0
    assert context["label"] == "抖音"
    assert len(context["top_titles"]) == 3

    allowed = writer.reference_numbers("douyin")
    assert overview["plays"] in allowed
    assert overview["followers"] in allowed


# ---------------------------------------------------------------- 失败降级

def test_post_without_key_returns_503_hint(fresh_db, no_key):
    """缺密钥态：点击生成给「请配置密钥」提示而非 500。"""
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 503
    detail = res.json()["detail"]
    assert "MAAS_API_KEY" in detail
    assert "密钥" in detail


def test_post_engine_unreachable_returns_503(fresh_db, monkeypatch):
    """引擎配置了密钥但端点不可达：503 明确文案，不 500。"""
    monkeypatch.setenv(writer.ENV_API_KEY, "test-key")
    monkeypatch.setenv(writer.ENV_API_BASE, "http://127.0.0.1:1")
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 503
    assert "暂不可用" in res.json()["detail"]


def test_post_quality_failure_returns_502(fresh_db, fake_engine):
    """口径不过（钩子超长）：502 + 具体原因，不静默入库。"""
    fake_engine.content = (
        "这条视频将为你完整呈现城市夜跑的全部细节与收获。\n"
        "江边十公里，夜风很舒服。\n"
        "觉得有用就点赞收藏，关注我下期继续拆。"
    )
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 502
    assert "钩子" in res.json()["detail"]
    assert db.list_briefs() == []


def test_post_fabricated_stat_returns_502(fresh_db, fake_engine):
    """数据虚构（引用不在看板实时值中的数字）：502。"""
    fake_engine.content = (
        "刷到就是缘分！\n"
        "近七天播放破888万，点赞率翻倍，评论区全在问同款。\n"
        "第一步挑时间，第二步挑路线，第三步挑装备。\n"
        "觉得有用就点赞收藏，关注我下期继续拆。"
    )
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 502
    assert "不在看板实时数据中" in res.json()["detail"]


# ---------------------------------------------------------------- 稿面编辑

def test_put_edits_content_only(fresh_db, fake_engine):
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    brief_id = res.json()["id"]
    edited = client.put(f"/api/briefs/{brief_id}", json={"content": "编辑后的口播稿，记得关注。"})
    assert edited.status_code == 200
    body = edited.json()
    assert body["content"] == "编辑后的口播稿，记得关注。"
    assert body["topic"] == "城市夜跑 vlog"  # 留痕字段不动
    assert body["engine"] == writer.ENGINE_CLAUDE

    listed = client.get("/api/briefs").json()["items"]
    assert listed[0]["content"] == "编辑后的口播稿，记得关注。"


def test_put_missing_brief_returns_404(fresh_db):
    res = client.put("/api/briefs/99999", json={"content": "x"})
    assert res.status_code == 404


def test_list_sorted_by_created_desc(fresh_db, fake_engine):
    client.post("/api/briefs", json={"topic": "旧稿", "platform": "douyin"})
    real_now = db._now
    db._now = lambda: "2030-01-02 08:00:00"
    try:
        client.post("/api/briefs", json={"topic": "新稿", "platform": "douyin"})
    finally:
        db._now = real_now
    items = client.get("/api/briefs").json()["items"]
    assert [i["topic"] for i in items] == ["新稿", "旧稿"]


def test_invalid_platform_rejected(fresh_db, fake_engine):
    res = client.post("/api/briefs", json={"topic": "x", "platform": "bogus"})
    assert res.status_code == 400
    assert "未知平台" in res.json()["detail"]


# ---------------------------------------------------------------- 口径校验函数

@pytest.mark.parametrize(
    ("content", "expect"),
    [
        (GOOD_BRIEF, []),
        (
            "这条视频将为你完整呈现城市夜跑的全部细节与收获。\n"
            "江边十公里路线拆解，配速与补给建议都在里面，跑前必看。\n"
            "觉得有用就点赞收藏，关注我下期继续拆。",
            ["钩子超长"],
        ),
        (
            "刷到就是缘分！\n"
            "一。二。三。四。这段节奏太碎，先把三步记住再动手，别急着拍。\n"
            "配速、补给、装备清单都整理好了，照着跑就行。\n"
            "觉得有用就点赞收藏转发，关注我，下期继续拆真实路线。",
            ["3 句"],
        ),
        (
            "刷到就是缘分！\n"
            "今天用三分钟讲透小户型收纳的三个关键动作，照做空间立省一半，"
            "每一条都是实操过的经验。\n"
            "明天同一时间继续拆第二个改造案例。",
            ["CTA"],
        ),
        ("刷到就是缘分！记得关注。", ["口播稿"]),
        (
            "刷到就是缘分！\n"
            + "\n".join(["今天讲透小户型收纳的关键动作，照做空间立省一半。"] * 6)
            + "\n记得关注。",
            ["口播稿"],
        ),
    ],
)
def test_validate_brief_quality(content, expect):
    problems = writer.validate_brief_quality(content)
    if expect == []:
        assert problems == []
        return
    assert len(problems) == 1
    for kw in expect:
        assert kw in problems[0]


def test_validate_no_fabricated_stats():
    allowed = {320_000, 12_000}
    assert writer.validate_no_fabricated_stats("播放 32万，点赞 1.2万", allowed) == []
    problems = writer.validate_no_fabricated_stats("播放 99万", allowed)
    assert problems and "99万" in problems[0]
    # 小数字（计数/序号）放行
    assert writer.validate_no_fabricated_stats("三步走完前两步", allowed) == []
