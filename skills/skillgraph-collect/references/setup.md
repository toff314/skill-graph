# 环境准备（新员工 / 新机器）

`skillgraph-collect` 要能“一句话采集”需要**四样东西**：宿主 Agent + skill、MCP（工时系统 / wiki）、jixiao CLI、两个文件（简历 PDF、本地 git 仓库）。
**没有哪一样是致命阻塞**——缺哪路就跳过哪路，`build_personal` 会在 `sources` 里标出来。

先跑自检：

```bash
node scripts/doctor.mjs
```

## 0. 一张总表

| 依赖 | 必需？ | 怎么准备 | 没有会怎样 |
|---|---|---|---|
| 宿主 Agent + 本 skill | ✅ 必需 | skill 在 `~/.qagent/skills/skillgraph-collect/` | 没有 skill 就只能自己跑脚本 |
| 工时 MCP | 建议 | 宿主 MCP 配置加 `tengyun`（见 §1） | 没有 `tengyun.json` → 工时/项目证据缺一路 |
| wiki MCP | 可选 | 宿主已配 `wiki-mcp`（见 §1） | 没有 `wiki.json` → 知识库文章缺一路 |
| jixiao CLI | 建议 | 装 `jixiao`、写 `~/.config/jixiao/auth`（见 §2） | 没有 `jixiao.json` → 绩效指标缺一路 |
| 简历 PDF | 可选 | 放在本机任意路径，`me.json` 里填 `resume` | **不会报错**：`sources.resume` 缺省，其他路照常 |
| 本地 git 仓库 | ✅（想采 Git 就必需） | `me.json` 的 `repo` 指向仓库 | 不填/不存在 → 跳过 Git，脚本不崩 |
| `~/.skillgraph/me.json` | ✅ 必需 | `scripts/init.mjs` 或复制 `references/me.example.json` | 没填 → 不知道姓名/邮箱/repo/角色 |

## 1. MCP 怎么接

MCP 由**宿主 Agent**（Fabric / QAgent 等）的 MCP 配置里声明，skill/脚本不直接连 MCP。

### 工时 MCP（`tengyun`）

在宿主的 MCP 配置里加入（<PERSONAL_MCP_TOKEN> 换成你自己的工时系统个人 MCP token，**不要提交到仓库/对话**）：

```json
{
  "tengyun": {
    "type": "streamableHttp",
    "url": "https://mcp.example.com/tengyun/<YOUR_PERSONAL_MCP_TOKEN>"
  }
}
```

接入后 Agent 能看到的工具（本 skill 要用的）：
`get_work_log_query`、`get_tasks_recently_used`、`get_project_list_v2`。

用一句话验证：**“查一下我最近 30 天的工时”** → 能返回数据即可。

### Wiki MCP（`wiki-mcp`）

宿主的 wiki-mcp MCP（Confluence 工具）。验证：让 Agent 用 `confluence_search` 查
`creator = currentUser() AND type = page` → 能返回你自己写的页面即可。

> 两个 MCP 都拿不到时的兜底：手动导出 JSON 放到采集目录（格式见 §4）。

## 2. jixiao CLI 怎么用

- 位置：`~/jixiao-cli/jixiao`（Linux）/ `jixiao.exe`（Windows）；可设 `JIXIAO_BIN=/path/to/jixiao`。
- **鉴权**（C Cookie 不如用 authorization 头）：
  1. 浏览器登录 `perf.example.com` → 开发者工具 Network → 任一 `/api/performance/...` 请求 → **Copy as cURL**
  2. 从命令里取 `authorization:` 的值（一大串 base64），写到本机文件（不要贴对话）：

```bash
mkdir -p ~/.config/jixiao
printf '%s' '<authorization 值>' > ~/.config/jixiao/auth
chmod 600 ~/.config/jixiao/auth
```

  3. 或 Windows 装了零信任后：直接用 `jixiao.exe`（CLI 读同一个 `.auth` / `JIXIAO_AUTHORIZATION`）。
- **环境限制**：ZeroTrust 登录态只在 **Windows / 公司网**生效；Linux 直连会 401。
- 常用命令：

```bash
jixiao periods --scope all                     # 最新考核期 id（如 83）
jixiao profile --period 83                     # 看姓名/部门/上级，验证登录态
jixiao all --period 83 --out jixiao.json       # 导出我的指标/上级指标/团队
```

- 没有 CLI/401 怎么办：用已有 HAR 快照或导出文件当 `jixiao.json`，或**跳过该路**。

## 3. 文件

- **简历 PDF**：`me.json` 的 `resume` 填路径（脚本用 `pdftotext` 抽关键词）。**没有简历 = 可选**：`parse_resume.py` 不跑，`build_personal` 里 `sources.resume` 缺省，其余四路照常。
- **git 仓库**：`me.json` 的 `repo` 填路径（统计 `git log`，`email` 用于 author 过滤）。

## 4. 没有某一路时怎么兜底（统一格式）

| 文件 | 格式 | 兜底 |
|---|---|---|
| `tengyun.json` | `{"worklogs":[{"hours":2.5,"projectName":"…"}],"tasks":[],"projects":[]}` | 手工/导出 JSON |
| `jixiao.json` | `jixiao all` 的导出 / HAR 快照 | `jixiao all --out` |
| `wiki.json` | `{"pages":[{"title":"…","url":"…"}]}` | 手工导出 |
| `resume.json` | `{"chars":0,"keywords":[]}` | 不填也行 |

## 5. 最小可用组合

- 只有 git：`me.json`（name/email/role/repo）+ 说一句话 → 仅 `git` 一路，能跑通
- git + 简历：两路
- 全套：git + résumé + tengyun MCP + jixiao CLI + wiki MCP → 五路

## 6. 自检

```bash
node scripts/doctor.mjs
# ✅ node v24 / git / pdftotext
# ✅ me.json（name/email/role/repo）
# ✅ repo 是 git 仓库
# ⚠️ resume 未填（可选，不影响其他路）
# ⚠️ jixiao CLI 未找到（跳过绩效）
# ℹ️ MCP 由宿主配置：能调用 tengyun / wiki 工具即可
```
