# BOSS直聘数据 JSON 模板（给上游系统）

文件：
- `boss-jobs.template.json` —— 一份填好真实样例的模板实例
- `boss-jobs.schema.json` —— JSON Schema（draft-07），上游可直接拿去校验

## 顶层结构

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| schemaVersion | string | 是 | 固定 `"1.0"`，模板升级时变 |
| source | string | 是 | 固定 `"boss.zhipin.com"` |
| capturedAt | string(date-time) | 是 | 抓取时间，ISO8601 带时区 |
| query.type | string | 是 | `search`（关键词搜索）/ `recommend`（推荐） |
| query.keyword | string\|null | 否 | 搜索关键词（recommend 为 null） |
| query.cityCode | string\|null | 否 | BOSS 城市码，如北京 `101010100` |
| query.cityName | string\|null | 否 | 城市名 |
| query.page / pageSize | int | 否 | 分页信息 |
| hasMore | boolean | 否 | 是否还有下一页（BOSS search 接口只给这个，没有总数） |
| jobs | array | 是 | 职位数组，元素见下 |

## job 对象（已归一化，字段名固定）

| 模板字段 | 类型 | 来源（BOSS 原始字段） | 说明 |
|---|---|---|---|
| jobId | string | `encryptJobId` | **去重主键** |
| securityId | string | `securityId` | 调 detail 接口用；很长、有时效，过期需重新搜索获取 |
| lid | string | `lid` | 调 detail 接口用，与本次查询绑定 |
| title | string | `jobName` | 职位名 |
| salary.raw | string | `salaryDesc` | 原始串，如 `70-100K·15薪` |
| salary.minK / maxK | number\|null | 解析 `salaryDesc` | 月薪上下限（千元）；`面议` 时为 null |
| salary.months | int\|null | 解析 `salaryDesc` | 如 `·15薪` → 15 |
| location.cityName / district / businessDistrict | string | `cityName` / `areaDistrict` / `businessDistrict` | 城市/区/商圈 |
| location.cityCode | string\|null | 查询条件 | 列表项里 `city` 字段恒为 0，用 query.cityCode 回填 |
| experience | string\|null | `jobExperience` | 如 `3-5年`、`经验不限` |
| degree | string\|null | `jobDegree` | 如 `本科` |
| skills | string[] | `skills` | 原始是逗号分隔字符串，转数组 |
| jobLabels | string[] | `jobLabels` | 如 `["3-5年","本科"]` |
| benefits | string[] | `welfareList` | 福利标签 |
| description | string\|null | detail 的 `jobInfo.postDescription` | **只有 detail 才有** |
| address / longitude / latitude |  | detail 的 `jobInfo.address/longitude/latitude` | 只有 detail 才有 |
| company.id | string | `encryptBrandId` | |
| company.name | string | `brandName` | |
| company.industry | string | `brandIndustry` | |
| company.scale | string | `brandScaleName` | |
| company.stage | string | `brandStageName` | 融资阶段 |
| company.logo | string | `brandLogo` | |
| recruiter.id | string | `encryptBossId` | |
| recruiter.name / title | string | `bossName` / `bossTitle` | |
| recruiter.online | boolean | `bossOnline` | |
| recruiter.avatar | string | `bossAvatar` | |
| extra | object | 其余原始字段 | `iconWord`、`expectId`、`jobType`、`proxyJob`、`goldHunter`、`bossCert`、`isShield`、`atsDirectPost` … |
| url | string | 拼 | `https://www.zhipin.com/job_detail/{encryptJobId}.html` |
| source | string | 接口类型 | `search` / `recommend` |
| fetchedAt | string | 抓取时间 | |

## 薪资解析参考

```js
// "70-100K·15薪" → minK 70, maxK 100, months 15
const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)K(?:·(\d+)薪)?$/.exec(salaryRaw);
// "150-200元/天" → period: "day"；"20-30K" 无月数 → months null；"面议" → minK/maxK/months 全 null
```

## 注意

- 列表接口（`search` / `recommend`）**没有** `description`、`address`、经纬度；要这些就再调 `detail`（`/wapi/zpgeek/job/detail.json?securityId=&lid=`）。
- `securityId` / `lid` 有时效（隔天多半失效），别长期存着当详情用，每次搜索重新拿。
- 去重用 `jobId`（`encryptJobId`）；`securityId` 每次搜索可能变化。
- 没登录态 `search`/`detail` 会返回 `code 37`（网关校验），`jobs` 会 `code 7`；现在是 `boss-cli` 自动处理。
- 这个模板是**归一化输出**；`boss-cli --json` 目前输出的是 BOSS 原始接口结构。如果需要 `boss-cli` 直接按这个模板吐出（比如 `boss-cli search xxx --template`），跟我说一声，加个转换函数就行。
