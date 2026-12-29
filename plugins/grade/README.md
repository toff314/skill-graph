# grade · 职位评级标准（任职资格）

- `kind: reference`（只读基准，不采集个人数据）
- `data: grade-standards.json`：示例公司《示例职级标准》摘录
  - `gradeBands`：A/B/C ↔ P4/P3/P2 ↔ T9/T7/T1–T5 ↔ 能力等级 L4/L3/L2
  - `gradeStandards.security`：安全序列方向 / 标准岗位 / 能力项（C/B/A）/ 贡献项
  - `gradeStandards.pm`、`product`、`roleSeriesMap`
- 安装：系统 → 插件 → 安装「职位评级标准」→ 数据加载到 `store.data.meta.gradeStandards / gradeBands / gradeNote`
- 页面：「职位与技能 → 任职资格标准」；`gradeExpect`（职级 → 期望等级）也用这里的数据
