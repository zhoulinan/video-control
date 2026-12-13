"""L2：采集适配器接口占位验证（区块 7 排除项：不得实现真实采集）。"""

import pytest

from src.collectors import COLLECTORS
from src.collectors.base import BaseCollector


@pytest.mark.parametrize("platform", ["douyin", "channels", "xiaohongshu"])
def test_collectors_are_placeholders(platform):
    collector = COLLECTORS[platform]
    assert isinstance(collector, BaseCollector)
    with pytest.raises(NotImplementedError):
        collector.collect()


def test_base_collector_is_abstract():
    with pytest.raises(TypeError):
        BaseCollector()  # type: ignore[abstract]
