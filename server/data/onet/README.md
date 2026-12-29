# O*NET Database 31.1（离线）

- 来源：https://www.onetcenter.org/database.html （O*NET 31.1 Database，CSV）
- 许可：CC BY 4.0（https://www.onetcenter.org/license_db.html）—— 使用时需署名：O*NET® Database, U.S. Department of Labor, Employment and Training Administration
- 重新下载：`npm run onet:fetch`（或 `node scripts/fetch-onet.mjs`）

| 文件 | 内容 |
|---|---|
| `occupation_data.csv` | 职业（O*NET-SOC Code / Title / Description），约 1000 个 |
| `essential_skills.csv` | 基本技能（Importance / Level） |
| `transferable_skills.csv` | 可迁移技能（Importance / Level） |
| `knowledge.csv` | 知识（Importance / Level） |
| `software_skills.csv` | 软件/技术技能（Hot Technology / In Demand） |
| `task_statements.csv` | 任务描述 |
| `career_interest_types.csv` | 职业兴趣（RIASEC：Realistic / Investigative / Artistic / Social / Enterprising / Conventional） |
| `work_activities.csv` | 工作活动（备用，暂未读入） |
