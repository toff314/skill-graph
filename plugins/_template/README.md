# my-plugin — 模板插件

一句话说明：这个插件从哪取什么数据、产出什么。

## 插件清单（plugin.json）

- `id`: `my-plugin`（必须 = 目录名）
- `kind`: `collector`（可选 `collector` / `jd` / `reference`）
- `tenants`: `["*"]` 或 `["你的租户"]`
- `entry`: `script` / `agent` / 无

## 用法

```bash
mkdir -p /tmp/out
node collect.mjs --out /tmp/out/my-plugin.json
```

- 产物：`my-plugin.json`，结构见 `plugins/README.md` §5
- 依赖：本机已配置的 xxx（不向对话索取凭据）

## 安装到租户

在 `server/data/tenants/<tenant>/plugins.json` 的 `installed` 里加上 `"my-plugin"`，重启服务，页面「插件」可见。
