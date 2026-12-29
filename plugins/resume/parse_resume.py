#!/usr/bin/env python3
"""简历 PDF → 文本统计 + 关键词命中（不保存原文全文到 summary，仅数量与关键词）。"""
import re
import subprocess
import sys


def arg(name, default=None):
    if name in sys.argv:
        i = sys.argv.index(name)
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return default


KEYWORDS = [
    "Go", "Golang", "PHP", "Rust", "Python", "Vue", "React", "Java", "C++",
    "Kubernetes", "K8s", "Docker", "OpenStack", "Helm", "Operator", "Custodian",
    "MySQL", "PostgreSQL", "Redis", "ElasticSearch", "ClickHouse",
    "gRPC", "微服务", "架构", "云安全", "云原生", "容器", "安全", "大模型", "AI",
    "CI/CD", "Jenkins", "Ansible", "单元测试", "专利", "论文", "导师", "技术分享",
]


def main():
    if len(sys.argv) < 2 or sys.argv[1].startswith("--"):
        print("用法: parse_resume.py <resume.pdf> [--out resume.json]", file=sys.stderr)
        sys.exit(2)
    pdf = sys.argv[1]
    out = arg("--out")
    text = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout
    if not text.strip():
        print(f"pdftotext 未提取到文本：{pdf}", file=sys.stderr)
        sys.exit(1)
    words = set()
    low = text.lower()
    for k in KEYWORDS:
        if k.lower() in low:
            words.add(k)
    # 命中词按在文本中出现次序排列
    found = sorted(words, key=lambda k: low.find(k.lower()))
    result = {
        "source": "resume",
        "file": pdf,
        "chars": len(text),
        "keywords": found,
        "collectedAt": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
    }
    import json
    s = json.dumps(result, ensure_ascii=False, indent=2)
    if out:
        open(out, "w", encoding="utf-8").write(s)
    else:
        print(s)


if __name__ == "__main__":
    main()
