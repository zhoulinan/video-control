"""V-003 生成层：文案生成引擎（可换结构）与质量验收口径。

结构约定：
- BriefEngine 协议 + 注册表：换引擎（如 Ollama/模板）只需按协议注册，不动 UI 与路由。
- 当前仅接入路径 A（外部模型 API，claude 通道）；其余路径不在本切片范围。
- 密钥：只从环境变量读取（MAAS_API_KEY 等），代码与仓库零密钥、零硬编码。
- 引用数据：生成上下文来自 V-001 实时接口（db.fetch_overview / fetch_contents），
  验收函数对稿面中的大数字做来源校验，杜绝数据虚构。

异常映射（src/api/briefs.py 消费）：
- EngineUnavailableError → 503（引擎不可用/缺密钥：前端明确文案，不白屏）
- EngineFailureError    → 502（调用失败）
- QualityError          → 502（生成结果未达验收口径）
"""

from __future__ import annotations

import os
import re
from typing import Any, Protocol

import httpx

from src.api import db

# 引擎配置（部署时在 .env 注入；.env 已 gitignore，绝不入库）
ENV_API_KEY = "MAAS_API_KEY"
ENV_API_BASE = "MAAS_API_BASE"
ENV_MODEL = "MAAS_MODEL"

ENGINE_CLAUDE = "claude-api"

# 质量验收口径（docs/specs/V-003-content-workshop.md 定死）
HOOK_MAX_CHARS = 15
BODY_MAX_SENTENCES_PER_PARAGRAPH = 3
SPOKEN_MIN_CHARS = 60
SPOKEN_MAX_CHARS = 120
CTA_KEYWORDS = ("关注", "点赞", "评论", "收藏", "转发", "下单", "来评论区", "记得关注")
# 小于该值的数字视为计数/序号（步数、段数等），不做来源校验
SMALL_NUMBER_THRESHOLD = 100
# 口径不过时的定向修复重试上限（生成层质量兜底）
MAX_GEN_ATTEMPTS = 5

_SENTENCE_SPLIT_RE = re.compile(r"[。！？；!?;]+")
# 字数统计口径：去除空白与标点后计数（汉字/字母/数字）
_COUNT_STRIP_RE = re.compile(r"[\s，。！？；、,.!?;:\"“”‘’…·]+")
_STAT_RE = re.compile(r"\d+(?:\.\d+)?万?")
_WAN_RE = re.compile(r"万$")
# 中文数字 token（含「点」小数与万/亿量级单位）；纯单位词（无数字）另行过滤
_CN_NUM_RE = re.compile(r"[零〇一二两三四五六七八九十百千万亿点]+")
_CN_DIGIT_MAP = {"零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4,
                 "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
_CN_SMALL_UNIT_MAP = {"十": 10, "百": 100, "千": 1000}
_CN_BIG_UNIT_MAP = {"万": 10_000, "亿": 100_000_000}


class EngineError(Exception):
    """生成层统一异常基类。"""


class EngineUnavailableError(EngineError):
    """引擎不可用（缺密钥/未配置/网络不可达）：前端显示明确文案而非白屏。"""


class EngineFailureError(EngineError):
    """引擎调用失败（HTTP 错误、响应异常）。"""


class QualityError(EngineError):
    """生成结果未达质量验收口径。"""


class BriefEngine(Protocol):
    """生成引擎协议：换引擎按此实现并注册，路由层零改动。"""

    name: str

    def generate(
        self,
        topic: str,
        platform: str,
        style: str,
        context: dict[str, Any],
    ) -> str:
        """按选题/平台/风格与看板上下文生成口播稿，返回纯文本。"""


# ---------------------------------------------------------------- 文本口径工具

def split_paragraphs(content: str) -> list[str]:
    """按空行/换行分段，去掉首尾空白段。"""
    return [p.strip() for p in (content or "").split("\n") if p.strip()]


def split_sentences(paragraph: str) -> list[str]:
    """段内按句末标点切句。"""
    parts = _SENTENCE_SPLIT_RE.split(paragraph)
    return [p for p in (s.strip() for s in parts) if p]


def count_chars(content: str) -> int:
    """字数：去除空白与标点后的字符数（口播稿 60–120 字口径）。"""
    return len(_COUNT_STRIP_RE.sub("", content or ""))


def extract_stat_numbers(text: str) -> list[str]:
    """提取稿面中的数字 token：阿拉伯数字（含「万」量级，如 32万）
    + 中文数字（万/亿量级，如「三十五万二千五百七十」）。
    纯大单位词（无数字字符，如「3万」的「万」碎片、「千万」惯用语、
    「破万」）不携带具体数值，不作为 token 返回；裸「十/百/千」按单位值
    解析（与阿拉伯数字同口径）。"""
    tokens = [m for m in _STAT_RE.findall(text or "")]
    tokens.extend(
        m for m in _CN_NUM_RE.findall(text or "")
        if any(ch in _CN_DIGIT_MAP for ch in m) or m in _CN_SMALL_UNIT_MAP
    )
    return tokens


def parse_chinese_number(token: str) -> float | None:
    """中文数字 → 数值（万/亿量级，如「三十五万二千五百七十」→ 352570，
    「三点五亿」→ 350000000）。结构无法判定（含口语歧义如「三万五」、
    「点」后混入非数字单位等）返回 None，调用方按保守口径拦截。"""
    token = (token or "").strip()
    if not token or not any(ch in _CN_DIGIT_MAP for ch in token):
        # 裸单位词：「十/百/千」按单位值解析（与阿拉伯数字同口径）；
        # 「万/亿」单独出现无数值信息（如「破万」），无法判定
        if token in _CN_SMALL_UNIT_MAP:
            return float(_CN_SMALL_UNIT_MAP[token])
        return None

    def _parse_int(part: str) -> float:
        """无量纲单位的整数段解析：三百五十一 → 351。"""
        section = 0
        current = 0
        for ch in part:
            if ch in _CN_DIGIT_MAP:
                current = _CN_DIGIT_MAP[ch]
            elif ch in _CN_SMALL_UNIT_MAP:
                if current == 0:
                    current = 1  # 「十」单独出现按 1 十
                section += current * _CN_SMALL_UNIT_MAP[ch]
                current = 0
        return float(section + current)

    if "点" in token:
        # 小数写法：整数段.小数段[万/亿]（如「一点二万」→ 12000）
        int_part, _, frac_part = token.partition("点")
        frac_digits: list[str] = []
        rest = frac_part
        while rest and rest[0] in _CN_DIGIT_MAP:
            frac_digits.append(rest[0])
            rest = rest[1:]
        if any(ch not in _CN_BIG_UNIT_MAP for ch in rest):
            return None  # 「点」后混入无法判定的内容
        multiplier = 1.0
        for ch in rest:
            multiplier *= _CN_BIG_UNIT_MAP[ch]
        frac = float(f"0.{''.join(str(_CN_DIGIT_MAP[d]) for d in frac_digits)}") if frac_digits else 0.0
        return (_parse_int(int_part) + frac) * multiplier

    total = 0
    section = 0
    current = 0
    for i, ch in enumerate(token):
        if ch in _CN_DIGIT_MAP:
            current = _CN_DIGIT_MAP[ch]
        elif ch in _CN_SMALL_UNIT_MAP:
            if current == 0:
                current = 1
            section += current * _CN_SMALL_UNIT_MAP[ch]
            current = 0
        else:  # 万 / 亿
            # 万/亿后直接跟裸数字（如「三万五」）按口语歧义处理：无法判定
            nxt = token[i + 1] if i + 1 < len(token) else ""
            if nxt in _CN_DIGIT_MAP and (
                i + 2 >= len(token) or token[i + 2] not in _CN_SMALL_UNIT_MAP
            ):
                return None
            section = (section + current) * _CN_BIG_UNIT_MAP[ch]
            total += section
            section = 0
            current = 0
    return float(total + section + current)


def _stat_value(token: str) -> float | None:
    """数字 token 转数值：32万 → 320000；中文数字「三十五万」→ 350000；
    无法判定 → None（调用方保守拦截）。"""
    if token[:1].isdigit():
        if _WAN_RE.search(token):
            return float(token[:-1]) * 10_000
        return float(token)
    return parse_chinese_number(token)


def validate_brief_quality(
    content: str,
    *,
    hook_max: int = HOOK_MAX_CHARS,
    body_max_sentences: int = BODY_MAX_SENTENCES_PER_PARAGRAPH,
    spoken_min: int = SPOKEN_MIN_CHARS,
    spoken_max: int = SPOKEN_MAX_CHARS,
) -> list[str]:
    """质量验收口径校验：钩子（首句≤hook_max 字）+ 正文（段≤body_max_sentences 句）
    + 结尾 CTA + 口播稿字数区间。返回问题列表（空列表 = 通过）。"""
    problems: list[str] = []
    paragraphs = split_paragraphs(content)
    if not paragraphs:
        return ["稿面为空"]

    hook = split_sentences(paragraphs[0])[0] if split_sentences(paragraphs[0]) else paragraphs[0]
    hook_len = count_chars(hook)
    if hook_len > hook_max:
        problems.append(f"钩子超长：首句 {hook_len} 字（上限 {hook_max} 字）")

    for i, para in enumerate(paragraphs, start=1):
        sentences = split_sentences(para)
        if len(sentences) > body_max_sentences:
            problems.append(f"第 {i} 段 {len(sentences)} 句（上限 {body_max_sentences} 句/段）")

    last = paragraphs[-1]
    if not any(kw in last for kw in CTA_KEYWORDS):
        problems.append("结尾缺少 CTA（关注/点赞/评论/收藏/转发/下单等）")

    total = count_chars(content)
    if not spoken_min <= total <= spoken_max:
        problems.append(f"口播稿 {total} 字（要求 {spoken_min}–{spoken_max} 字）")
    return problems


def validate_no_fabricated_stats(content: str, allowed_numbers: set[float]) -> list[str]:
    """数据来源校验：稿面中的大数字（阿拉伯/中文写法）必须来自看板实时值
    或选题/风格文本，防止生成层编造数据。小数字（计数/序号）放行；
    中文数字无法判定时按保守口径拦截（宁可拦，不可放行）。"""
    problems: list[str] = []
    for token in extract_stat_numbers(content):
        value = _stat_value(token)
        if value is None:
            problems.append(f"数字「{token}」无法判定是否来自看板实时数据（保守拦截，疑似虚构）")
            continue
        if value >= SMALL_NUMBER_THRESHOLD and value not in allowed_numbers:
            problems.append(f"数字「{token}」不在看板实时数据中（疑似虚构）")
    return problems


# ---------------------------------------------------------------- 看板上下文（V-001 实时值）

def dashboard_context(platform: str) -> dict[str, Any]:
    """生成上下文：平台概览 + 近 90 天头部内容，全部来自 V-001 实时接口。"""
    overview = db.fetch_overview(platform, 7)
    contents = db.fetch_contents(platform, 90, "plays")["items"][:3]
    return {
        "platform": platform,
        "label": overview["label"],
        "plays": overview["plays"],
        "likes": overview["likes"],
        "comments": overview["comments"],
        "followers": overview["followers"],
        "top_titles": [c["title"] for c in contents],
        "top_plays": [c["plays"] for c in contents],
    }


def reference_numbers(platform: str, topic: str = "", style: str = "") -> set[float]:
    """允许出现在稿面中的数字集合：看板实时值 + 选题/风格文本自带数字。"""
    context = dashboard_context(platform)
    allowed: set[float] = {
        context["plays"],
        context["likes"],
        context["comments"],
        context["followers"],
        *context["top_plays"],
    }
    for text in (topic, style):
        allowed.update(v for v in (_stat_value(t) for t in extract_stat_numbers(text)) if v is not None)
    return allowed


# ---------------------------------------------------------------- 引擎实现与注册

def build_system_prompt(platform_label: str) -> str:
    return (
        "你是短视频口播稿撰写专家。只输出口播稿正文，不要解释、不要标题、不要分节符号。\n"
        "【硬约束，缺一即不合格】\n"
        f"- 首句为钩子，必须不超过 {HOOK_MAX_CHARS} 字（首句独立成行，不与正文混写）；\n"
        f"- 正文分段，每段不超过 {BODY_MAX_SENTENCES_PER_PARAGRAPH} 句，段与段之间空一行；\n"
        "- 最后一段必须包含结尾 CTA（关注/点赞/评论/收藏/转发/下单等），且该段不超 3 句；\n"
        f"- 总字数必须落在 {SPOKEN_MIN_CHARS}–{SPOKEN_MAX_CHARS} 字（≈30–60 秒口播）：低于 {SPOKEN_MIN_CHARS} 或高于 {SPOKEN_MAX_CHARS} 均不合格，宁可贴近 {SPOKEN_MIN_CHARS} 也不要超 {SPOKEN_MAX_CHARS}；\n"
        "- 全文数字只允许使用用户消息里给出的看板实时数据；禁止编造、不要写任何未给出的数字、不要写百分比/倍数等衍生数字；\n"
        "- 语速紧凑、口语化，不要铺垫和解释，直入主题。\n"
        f"- 平台：{platform_label}。"
    )


def build_user_prompt(topic: str, platform_label: str, style: str, context: dict[str, Any]) -> str:
    stats = (
        f"近 7 天播放 {context['plays']}、点赞 {context['likes']}、"
        f"评论 {context['comments']}、粉丝 {context['followers']}"
    )
    tops = "；".join(f"《{t}》播放 {p}" for t, p in zip(context["top_titles"], context["top_plays"])) or "无"
    return (
        f"选题：{topic}\n"
        f"平台：{platform_label}\n"
        f"风格：{style or '未指定，按平台调性自定'}\n"
        f"看板实时数据（{context['label']}）：{stats}；近 90 天头部内容：{tops}\n"
        "请基于以上真实数据撰写口播稿。\n"
        "【允许引用的数字仅限】：" + "、".join(
            [str(context["plays"]), str(context["likes"]), str(context["comments"]),
             str(context["followers"])] + [str(p) for p in context["top_plays"]]
        ) + "。\n"
        "除此之外全文不得出现任何数字；如需提及数据，只能原样引用上述数字，不得改写、不得推导。"
    )


class ClaudeApiEngine:
    """路径 A：外部模型 API（claude 通道）。密钥与端点全部走环境变量。"""

    name = ENGINE_CLAUDE

    def generate(self, topic: str, platform: str, style: str, context: dict[str, Any]) -> str:
        key = os.getenv(ENV_API_KEY, "").strip()
        base = os.getenv(ENV_API_BASE, "").strip().rstrip("/")
        if not key or not base:
            raise EngineUnavailableError(
                "生成引擎未配置：请在 .env 设置 MAAS_API_KEY 与 MAAS_API_BASE（密钥勿入库）"
            )
        model = os.getenv(ENV_MODEL, "").strip() or "claude-sonnet-4"
        system = build_system_prompt(context["label"])
        user = build_user_prompt(topic, context["label"], style, context)
        if context.get("remediation"):
            user += "\n" + context["remediation"]
        payload = {
            "model": model,
            "max_tokens": 500,
            "temperature": 0.4 if context.get("remediation") else 0.8,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        }
        try:
            resp = httpx.post(
                f"{base}/chat/completions",
                json=payload,
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                timeout=30.0,
            )
        except (httpx.HTTPError, OSError) as exc:
            raise EngineUnavailableError(f"生成服务暂不可用：引擎网络不可达（{exc}）") from exc
        if resp.status_code in (502, 503, 504):
            # 上游不可用（含代理拦截）：按「引擎不可用」降级，不当作调用失败
            raise EngineUnavailableError(f"生成服务暂不可用：引擎返回 HTTP {resp.status_code}")
        if resp.status_code >= 400:
            raise EngineFailureError(f"引擎返回 HTTP {resp.status_code}")
        try:
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError) as exc:
            raise EngineFailureError("引擎响应结构异常") from exc
        if not isinstance(content, str) or not content.strip():
            raise EngineFailureError("引擎返回空稿")
        return content.strip()


_ENGINES: dict[str, BriefEngine] = {}


def register_engine(engine: BriefEngine) -> None:
    """注册引擎（测试可注入假引擎；换实现按同一协议注册即可）。"""
    _ENGINES[engine.name] = engine


def get_engine(name: str = ENGINE_CLAUDE) -> BriefEngine:
    engine = _ENGINES.get(name)
    if engine is None:
        raise EngineUnavailableError(f"引擎不可用：未注册引擎 {name}")
    return engine


def available_engines() -> list[str]:
    return sorted(_ENGINES)


register_engine(ClaudeApiEngine())


# ---------------------------------------------------------------- 生成入口

def generate_brief(
    topic: str,
    platform: str,
    style: str = "",
    engine: BriefEngine | None = None,
) -> dict[str, Any]:
    """生成口播稿：先取 V-001 实时上下文 → 引擎出稿 → 验收口径校验。

    口径不过时按问题定向修复重试（最多 MAX_GEN_ATTEMPTS 次），仍不过抛 QualityError。
    修复 prompt 强约束：字数区间、钩子长度、段句数、CTA、数字来源。
    """
    engine = engine or get_engine()
    context = dashboard_context(platform)
    allowed = reference_numbers(platform, topic, style)
    last_problems: list[str] = []
    for _attempt in range(1, MAX_GEN_ATTEMPTS + 1):
        content = engine.generate(topic, platform, style, context)
        problems = validate_brief_quality(content)
        problems += validate_no_fabricated_stats(content, allowed)
        if not problems:
            return {"content": content, "engine": engine.name, "platform": platform}
        last_problems = problems
        context["remediation"] = build_remediation_prompt(problems)
    raise QualityError("；".join(last_problems))


def build_remediation_prompt(problems: list[str]) -> str:
    """按验收问题生成定向修复 prompt：只针对未达标项收紧约束。"""
    lines = [
        "上一版未达标，请严格按以下要求重写（其余硬约束保持不变）：",
        "未达标项：" + "；".join(problems),
    ]
    joined = "；".join(problems)
    if "钩子" in joined:
        lines.append(f"- 首句钩子必须不超过 {HOOK_MAX_CHARS} 字，独立成行。")
    if "句" in joined:
        lines.append(f"- 正文每段不超过 {BODY_MAX_SENTENCES_PER_PARAGRAPH} 句，段间空一行。")
    if "CTA" in joined:
        lines.append("- 最后一段必须包含结尾 CTA（关注/点赞/评论/收藏/转发/下单等）。")
    if "口播稿" in joined or "字" in joined:
        if "口播稿" in joined and "字" in joined and ("不足" in joined or "低于" in joined or "过短" in joined):
            lines.append(f"- 上一版过短，必须补足到至少 {SPOKEN_MIN_CHARS} 字：增加具体场景、步骤、细节或互动引导，但不要堆砌。")
        else:
            lines.append(f"- 总字数严格控制在 {SPOKEN_MIN_CHARS}–{SPOKEN_MAX_CHARS} 字，宁可贴近 {SPOKEN_MIN_CHARS}。")
    if "虚构" in joined or "看板" in joined:
        lines.append("- 全文数字只允许引用看板实时数据，禁止编造任何数字。")
    lines.append("- 只输出正文，不要解释。")
    return "\n".join(lines)
