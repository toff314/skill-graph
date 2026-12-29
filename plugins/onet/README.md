# onet — O*NET 31.1 离线基准数据 · reference · 通用

O*NET 官方数据库 31.1（免费 · CC BY 4.0）：职业 / 技能 / 知识 / 技术技能 / 任务 / RIASEC 兴趣。
不需要 API Key。

## 数据

- 位置：`server/data/onet/*.csv`（见 `server/data/onet/README.md`）
- 获取：`npm run onet:fetch`（`scripts/fetch-onet.mjs`，来源 onetcenter.org，约 35MB）

## 读取模块

`server/onet.js`：

| 函数 | 用途 |
|---|---|
| `onetSearch(keyword)` | 按关键词搜职业（O*NET-SOC Code + Title） |
| `onetOccupation(soc)` | 职业详情：技能 / 知识 / 技术技能 / 任务 / 兴趣 |
| `onetInterestCode(soc)` | 官方 RIASEC 兴趣码（前三字母） |
| `onetMatchElements(soc, terms)` | 在 Skills / Knowledge / Technology 里按关键词找要素 |
| `onetRef(soc, parts)` | 生成技能词典 `refs` 里的 O*NET 引用条目 |
| `onetStats()` | 数据量统计 |

## 用途

- 技能词典：给每个技能补 O*NET `refs`（SOC + Skills / Knowledge / Technology / Tasks）做交叉校验
- 岗位 ↔ O*NET SOC 映射；RIASEC 职业兴趣测评的官方兴趣码
