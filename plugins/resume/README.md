# resume — 简历解析 · collector · script · 通用

PDF 简历 → 文本统计 + 关键词命中（不保存原文全文）。

## 用法

```bash
python3 parse_resume.py <resume.pdf> --out "$OUT/resume.json"
```

## 产物 `resume.json`

```json
{"source": "resume", "file": "resume.pdf", "chars": 5687, "keywords": ["Go", "Kubernetes", "…"], "collectedAt": "…"}
```

依赖：`pdftotext`（poppler-utils）+ Python 3。
