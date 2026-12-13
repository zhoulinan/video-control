"""L2：接口逻辑门禁——平台切换、时间范围、排序、错误参数。"""

import pytest
from fastapi.testclient import TestClient

from src.api.main import app

client = TestClient(app)


def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_platforms_lists_three_platforms():
    res = client.get("/api/platforms")
    assert res.status_code == 200
    ids = [p["id"] for p in res.json()["platforms"]]
    assert ids == ["douyin", "channels", "xiaohongshu"]


@pytest.mark.parametrize("platform", ["douyin", "channels", "xiaohongshu"])
def test_overview_per_platform(platform):
    res = client.get(f"/api/overview?platform={platform}")
    assert res.status_code == 200
    body = res.json()
    assert body["platform"] == platform
    assert set(body) >= {"plays", "likes", "comments", "followers"}


def test_trend_range_changes_data():
    """时间范围参数影响趋势数据：抖音 7/30/90 点数递增。"""
    counts = []
    for rng in (7, 30, 90):
        res = client.get(f"/api/trend?platform=douyin&range={rng}")
        assert res.status_code == 200
        counts.append(len(res.json()["points"]))
    assert counts == sorted(counts)
    assert counts[0] >= 5 and counts[-1] == 24


def test_trend_channels_within_data_window():
    res = client.get("/api/trend?platform=channels&range=90")
    assert res.status_code == 200
    assert 0 < len(res.json()["points"]) <= 10


def test_contents_sorted_by_plays_desc():
    res = client.get("/api/contents?platform=douyin&range=90&sort=plays")
    assert res.status_code == 200
    items = res.json()["items"]
    plays = [i["plays"] for i in items]
    assert plays == sorted(plays, reverse=True)
    assert len(items) == 24


def test_contents_sorted_by_plays_asc():
    res = client.get("/api/contents?platform=douyin&range=90&sort=plays_asc")
    items = res.json()["items"]
    plays = [i["plays"] for i in items]
    assert plays == sorted(plays)


def test_contents_range_filters_window():
    """时间范围同时影响明细表时间窗：7 天窗口条数少于 90 天。"""
    narrow = client.get("/api/contents?platform=douyin&range=7").json()["items"]
    wide = client.get("/api/contents?platform=douyin&range=90").json()["items"]
    assert 0 < len(narrow) < len(wide)


def test_invalid_platform_rejected():
    res = client.get("/api/overview?platform=bogus")
    assert res.status_code == 400
    assert "未知平台" in res.json()["detail"]


def test_invalid_range_rejected():
    """range 非法值：trend 与 overview 均返回 400。"""
    for path in ("/api/trend", "/api/overview"):
        res = client.get(f"{path}?platform=douyin&range=15")
        assert res.status_code == 400


def test_overview_matches_trend_window():
    """阻断 2 回归：overview 与 trend/contents 同 range 窗口口径，数值一致。"""
    for rng in (7, 30, 90):
        ov = client.get(f"/api/overview?platform=douyin&range={rng}").json()
        tr = client.get(f"/api/trend?platform=douyin&range={rng}").json()
        co = client.get(f"/api/contents?platform=douyin&range={rng}").json()
        assert ov["range"] == rng
        assert ov["plays"] == tr["total"] == sum(i["plays"] for i in co["items"])


def test_overview_range_changes_window():
    """overview 随 range 变化（窗口求和而非全表）：7 < 30 < 90。"""
    plays = [
        client.get(f"/api/overview?platform=douyin&range={rng}").json()["plays"]
        for rng in (7, 30, 90)
    ]
    assert plays == sorted(plays)
    assert plays[0] < plays[-1]


def test_xiaohongshu_is_empty():
    """小红书为空平台：概览归零、明细表为空（前端据此渲染空态）。"""
    ov = client.get("/api/overview?platform=xiaohongshu").json()
    assert ov["plays"] == 0 and ov["followers"] == 0
    co = client.get("/api/contents?platform=xiaohongshu&range=7").json()
    assert co["items"] == []
