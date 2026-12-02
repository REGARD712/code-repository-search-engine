"""RAG 问答评测脚本。

读取与 questions.jsonl 同目录的样本，逐条调用 /api/ask，统计：
- Recall@5：召回仓库覆盖人工标注相关项的比例
- 引用准确率：答案中每个 [n] 指向的仓库是否在人工标注集合内
- 拒答正确率：无答案样本是否被拒答
- P50 / P95 端到端延迟

用法：
    pip install requests
    python evaluate.py [questions.jsonl]
"""

from __future__ import annotations

import json
import os
import re
import statistics
import sys
import time
from pathlib import Path

import requests

API = os.getenv("ASK_API", "http://localhost/api/ask")
TIMEOUT_SECONDS = 60


def run(path: Path) -> None:
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    recalls: list[float] = []
    cite_accuracies: list[float] = []
    refuse_ok: list[bool] = []
    latencies: list[float] = []

    for row in rows:
        started_at = time.time()
        response = requests.post(API, json={"question": row["q"]}, timeout=TIMEOUT_SECONDS)
        response.raise_for_status()
        payload = response.json()
        latencies.append((time.time() - started_at) * 1000)

        relevant = set(row.get("relevant") or [])
        if not relevant:
            refuse_ok.append(not payload["answered"])
            print(f"[拒答] {row['q']} -> answered={payload['answered']}")
            continue

        sources = payload.get("sources") or []
        got = {source["repoId"] for source in sources}
        recall = len(got & relevant) / len(relevant)
        recalls.append(recall)

        cited = {int(number) for number in re.findall(r"\[(\d+)\]", payload.get("answer") or "")}
        if cited:
            hit = sum(
                1
                for number in cited
                if 1 <= number <= len(sources) and sources[number - 1]["repoId"] in relevant
            )
            cite_accuracies.append(hit / len(cited))

        print(f"[问答] {row['q']} -> recall@5={recall:.3f}，引用={sorted(cited)}")

    print()
    print(f"样本数        {len(rows)}")
    print(f"Recall@5      {mean(recalls):.3f}")
    print(f"引用准确率    {mean(cite_accuracies):.3f}")
    print(f"拒答正确      {sum(refuse_ok)}/{len(refuse_ok)}")
    print(f"P50 延迟      {statistics.median(latencies):.0f} ms")
    print(f"P95 延迟      {percentile(latencies, 0.95):.0f} ms")


def mean(values: list[float]) -> float:
    return statistics.mean(values) if values else 0.0


def percentile(values: list[float], ratio: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    index = min(len(ordered) - 1, int(len(ordered) * ratio))
    return ordered[index]


if __name__ == "__main__":
    default_path = Path(__file__).with_name("questions.jsonl")
    run(Path(sys.argv[1]) if len(sys.argv) > 1 else default_path)
