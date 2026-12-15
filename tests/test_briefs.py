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


# ---------------------------------------------------------------- 中文数字来源校验

@pytest.mark.parametrize(
    ("token", "expect"),
    [
        # 万/亿量级整数（验证报告抽验案例的规范中文写法：352570）
        ("三十五万二千五百七十", 352_570),
        ("一百零四万五千六百九十一", 1_045_691),
        ("二十万", 200_000),
        ("一亿", 100_000_000),
        ("三点五亿", 350_000_000),
        # 小数写法（「点」+ 万/亿量级）
        ("一点二万", 12_000),
        ("零点五", 0.5),
        ("三点", 3),  # 「三点」按整数段处理（小数字，不触发来源校验）
        # 计数/序号类小数字
        ("十", 10),
        ("十五", 15),
        ("三", 3),
        ("两", 2),
    ],
)
def test_parse_chinese_number_valid(token, expect):
    assert writer.parse_chinese_number(token) == expect


def test_parse_chinese_number_report_literal():
    """验证报告原样引用的引擎输出「三十五万两千五百七」按数学口径解析为
    352507（非 352570；352570 的规范中文写法为「三十五万二千五百七十」）。"""
    assert writer.parse_chinese_number("三十五万两千五百七") == 352_507


@pytest.mark.parametrize(
    "token",
    [
        "三万五",  # 口语歧义：35000 还是 30005，无法判定
        "万一",    # 惯用语/歧义结构，无法判定为具体数值
        "万",      # 纯单位词无具体数值
        "千万",    # 纯单位词（惯用语），无具体数值
        "三点二点五",  # 「点」后混入无法判定的内容
    ],
)
def test_parse_chinese_number_undeterminable(token):
    """无法判定的中文数字返回 None：调用方按保守口径拦截。"""
    assert writer.parse_chinese_number(token) is None


def test_extract_stat_numbers_includes_chinese():
    """中文数字进入 token 提取；纯单位词（「3万」的「万」碎片、「千万」惯用语）不作为 token。"""
    assert writer.extract_stat_numbers("播放 3万和三十五万") == ["3万", "三十五万"]
    assert writer.extract_stat_numbers("点赞破千万") == []
    assert writer.extract_stat_numbers("三步走完前两步") == ["三", "两"]


def test_validate_no_fabricated_stats_chinese_valid():
    """中文数字值在看板实时值中：放行（阿拉伯数字行为不变）。"""
    allowed = {352_570, 12_000}
    content = "近七天播放三十五万二千五百七十，点赞一点二万"
    assert writer.validate_no_fabricated_stats(content, allowed) == []


def test_validate_no_fabricated_stats_chinese_fabricated():
    """虚构中文数字：拒（不在看板实时值中）。"""
    allowed = {352_570}
    problems = writer.validate_no_fabricated_stats("播放九十九万", allowed)
    assert problems and "九十九万" in problems[0]
    assert "不在看板实时数据中" in problems[0]


def test_validate_no_fabricated_stats_chinese_undeterminable():
    """无法判定的中文数字（口语歧义「三万五」）：保守拦截，不放行。"""
    allowed = {352_570, 35_000}
    problems = writer.validate_no_fabricated_stats("播放三万五", allowed)
    assert problems and "三万五" in problems[0]
    assert "无法判定" in problems[0]


def _fixed_dashboard(monkeypatch, plays=352_570):
    """固定看板上下文（中文数字校验端到端用，值对齐验证报告抽验案例）。"""
    ctx = {
        "platform": "douyin",
        "label": "抖音",
        "plays": plays,
        "likes": 17_677,
        "comments": 222,
        "followers": 45_200,
        "top_titles": ["头部一", "头部二", "头部三"],
        "top_plays": [106_458, 91_075, 87_417],
    }
    monkeypatch.setattr(writer, "dashboard_context", lambda platform: ctx)
    return ctx


def test_post_chinese_stat_matches_dashboard_returns_201(fresh_db, fake_engine, monkeypatch):
    """端到端：引擎把看板实时值写成中文数字（三十五万二千五百七十）→ 生成通过。"""
    _fixed_dashboard(monkeypatch)
    fake_engine.content = (
        "刷到就是缘分！\n"
        "近七天播放三十五万二千五百七十，评论区全在问同款。\n"
        "第一步挑时间，第二步挑路线，第三步挑装备。\n"
        "觉得有用就点赞收藏，关注我下期继续拆。"
    )
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 201
    assert "三十五万二千五百七十" in res.json()["content"]


def test_post_chinese_fabricated_stat_returns_502(fresh_db, fake_engine, monkeypatch):
    """端到端：虚构中文数字（九十九万）→ 502，不静默入库。"""
    _fixed_dashboard(monkeypatch)
    fake_engine.content = (
        "刷到就是缘分！\n"
        "近七天播放九十九万，点赞率翻倍，评论区全在问同款。\n"
        "第一步挑时间，第二步挑路线，第三步挑装备。\n"
        "觉得有用就点赞收藏，关注我下期继续拆。"
    )
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 502
    assert "九十九万" in res.json()["detail"]
    assert "不在看板实时数据中" in res.json()["detail"]
    assert db.list_briefs() == []


def test_post_chinese_undeterminable_stat_returns_502(fresh_db, fake_engine, monkeypatch):
    """端到端：无法判定的中文数字（三万五，口语歧义）→ 保守拦截 502。"""
    _fixed_dashboard(monkeypatch)
    fake_engine.content = (
        "刷到就是缘分！\n"
        "近七天播放三万五，评论区全在问同款。\n"
        "第一步挑时间，第二步挑路线，第三步挑装备。\n"
        "觉得有用就点赞收藏，关注我下期继续拆。"
    )
    res = client.post(
        "/api/briefs",
        json={"topic": "城市夜跑 vlog", "platform": "douyin"},
    )
    assert res.status_code == 502
    assert "三万五" in res.json()["detail"]
    assert "无法判定" in res.json()["detail"]
    assert db.list_briefs() == []
