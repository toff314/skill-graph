# git — Git 提交统计 · collector · script · 通用

统计本机某个 Git 仓库近一段时间的提交（按月 / 按类型 / 按目录）。

## 用法

```bash
node collect_git.mjs --repo <本地仓库路径> --since 2026-01-01 --out "$OUT/git.json"
# 可选：--author <email>（缺省取 git config user.email）
```

## 产物 `git.json`

```json
{"source": "git", "repo": "…", "author": "…@…", "since": "2026-01-01", "total": 890,
 "byMonth": {"2026-12": 30}, "byType": {"feat": 200}, "topDirs": [["app/services", 120]], "collectedAt": "…"}
```

- 不依赖任何凭据；只读本地 git。
