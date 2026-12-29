# skill-graph

BOSS直聘 数据采集 & 浏览器反反调试 工具集（2026-12）。

## 目录

| 目录 | 说明 |
|---|---|
| [`boss-cli/`](./boss-cli/) | BOSS直聘 信息获取 CLI：登录态管理、推荐职位、搜索、职位详情、筛选条件、热词；支持 `--json`（原始结构）/ `--template`（给上游系统的归一化 JSON 模板）；自动处理 `code=37` 网关校验 |
| [`chrome-extensions/keep-debug/`](./chrome-extensions/keep-debug/) | Chrome 扩展（MV3，全站生效）：还原被站点劫持的 F12 / Ctrl+Shift+I 等快捷键，阻止 DevTools 被检测后关闭/回退/清空页面，过滤 console 探针，伪装窗口尺寸，中和 `debugger` 死循环 |
| [`har-capture/`](./har-capture/) | 用 CDP（puppeteer）抓 HAR 的小工具：不依赖 DevTools 界面（站点拦 F12 也没用），自动注入 keep-debug，支持体积限制 / URL 过滤（对 SSE 大响应友好） |

## 快速开始

```powershell
# 1) 登录（会弹一个 Chrome 窗口，扫码/验证码登录后自动保存 session 到 ~/.boss-cli/session.json）
cd boss-cli
node boss-cli.js login

# 2) 取数据
node boss-cli.js jobs                              # 推荐职位
node boss-cli.js search 安全架构师 --city 101010100  # 搜索
node boss-cli.js detail <securityId> --lid <lid>    # 详情
node boss-cli.js search 安全架构师 --template       # 归一化模板 JSON
```

```powershell
# 抓 HAR（不依赖 DevTools）
node har-capture/har-capture.js --url https://www.zhipin.com/ --seconds 30 --max-body 256
```

Chrome 扩展安装：`chrome://extensions` → 开发者模式 → 「加载已解压的扩展程序」→ 选 `chrome-extensions/keep-debug/`。

## 说明

- 依赖 Node（boss-cli 需要 `puppeteer-core`：`npm i`）；浏览器用本机 Chrome。
- `boss-cli/lib/keep-debug.js` 是 chrome 扩展脚本的副本（headless 登录时注入用），改扩展脚本后记得同步。
- 数据模板说明见 [`boss-cli/schema/README.md`](./boss-cli/schema/README.md)、`boss-cli/schema/boss-jobs.schema.json`。
- 仅供学习 / 内部研究使用，请遵守目标网站的条款与相关法律法规。
