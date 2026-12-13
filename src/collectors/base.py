"""采集适配器接口占位（V-001 不落地真实采集）。

本模块只定义抽象基类 BaseCollector 与三平台空实现：
- 真实采集属于独立后续任务（区块 7 排除项）。
- 任何调用 collect() 的代码都会收到 NotImplementedError。
"""

from abc import ABC, abstractmethod
from typing import Any


class BaseCollector(ABC):
    """采集适配器抽象：子类必须实现 collect()。"""

    platform: str = ""

    @abstractmethod
    def collect(self, since_days: int = 30) -> list[dict[str, Any]]:
        """采集自 since_days 天以来的内容数据。V-001 占位：未实现。"""
        raise NotImplementedError("采集适配器为接口占位，V-001 不落地真实采集")


class DouyinCollector(BaseCollector):
    platform = "douyin"

    def collect(self, since_days: int = 30) -> list[dict[str, Any]]:
        raise NotImplementedError("抖音采集未实现（V-001 占位）")


class ChannelsCollector(BaseCollector):
    platform = "channels"

    def collect(self, since_days: int = 30) -> list[dict[str, Any]]:
        raise NotImplementedError("视频号采集未实现（V-001 占位）")


class XiaohongshuCollector(BaseCollector):
    platform = "xiaohongshu"

    def collect(self, since_days: int = 30) -> list[dict[str, Any]]:
        raise NotImplementedError("小红书采集未实现（V-001 占位）")


COLLECTORS: dict[str, BaseCollector] = {
    "douyin": DouyinCollector(),
    "channels": ChannelsCollector(),
    "xiaohongshu": XiaohongshuCollector(),
}
