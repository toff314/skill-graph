#!/usr/bin/env bash
# SkillGraph 一键环境初始化（Linux / macOS；Windows 用 scripts/init-env.ps1）
#   包含：系统依赖（python3 / pdftotext / Xvfb / ripgrep / curl / git）
#         Node 依赖（根 + plugins/boss/boss-cli）
#         Chrome（BOSS 登录用 · playwright chromium）
#         Rust + sgrep（技能相似检索，含 potion-code / potion-base 模型）
#         O*NET 离线基准数据、前端构建、db.json 初始化
#
# 用法： bash scripts/init-env.sh [--skip-system] [--no-sgrep] [--no-chrome] [--with-neo4j]
#       或 npm run init
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SKIP_SYSTEM=0
NO_SGREP=0
NO_CHROME=0
WITH_NEO4J=0
for a in "$@"; do
  case "$a" in
    --skip-system) SKIP_SYSTEM=1 ;;
    --no-sgrep) NO_SGREP=1 ;;
    --no-chrome) NO_CHROME=1 ;;
    --with-neo4j) WITH_NEO4J=1 ;;
    -h|--help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) echo "未知参数：$a（--help 看用法）" >&2; exit 2 ;;
  esac
done

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
have() { command -v "$1" >/dev/null 2>&1; }
SUDO=""; if [ "$(id -u)" != "0" ] && have sudo; then SUDO="sudo"; fi

# ---------- 1. 系统依赖 ----------
say "1/7 系统依赖（python3 · pdftotext · Xvfb · ripgrep · curl · git）"
need_pkgs=()
have python3 || need_pkgs+=(python3)
have pdftotext || need_pkgs+=(poppler-utils)
have Xvfb || need_pkgs+=(xvfb)
have rg || need_pkgs+=(ripgrep)
have curl || need_pkgs+=(curl)
have git || need_pkgs+=(git)
if [ "${#need_pkgs[@]}" -gt 0 ]; then
  echo "缺少：${need_pkgs[*]}"
  if [ "$SKIP_SYSTEM" = 1 ]; then
    echo "已指定 --skip-system，跳过 apt 安装（没装的话后面相关功能会报错）"
  elif have apt-get; then
    $SUDO apt-get update -y
    DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y --no-install-recommends "${need_pkgs[@]}"
  elif have yum; then
    $SUDO yum install -y "${need_pkgs[@]}"
  else
    echo "没有 apt-get / yum，请手动安装：${need_pkgs[*]}" >&2
  fi
else
  echo "已就绪"
fi

# ---------- 2. Node 依赖 ----------
say "2/7 Node.js + npm 依赖（语言：Node.js；npm install ×2）"
if ! have node || ! have npm; then
  if [ "$SKIP_SYSTEM" = 0 ] && have apt-get; then
    echo "安装 Node.js 22 LTS（NodeSource）…"
    curl -fsSL https://deb.nodesource.com/setup_22.x | $SUDO -E bash -
    $SUDO apt-get install -y nodejs
  fi
fi
if ! have node || ! have npm; then
  echo "✗ 没找到 node / npm（需要 Node.js ≥ 20，建议 22/24；请手动安装后重跑）" >&2
  exit 1
fi
echo "node $(node -v) · npm $(npm -v)"
npm install --no-audit --no-fund
if [ -d plugins/boss/boss-cli ]; then
  (cd plugins/boss/boss-cli && npm install --no-audit --no-fund)
fi

# ---------- 3. Chrome（BOSS 登录 / 网关校验用） ----------
say "3/7 Chrome（BOSS 登录用）"
chrome_find() {
  local c
  c="${CHROME_PATH:-}"
  [ -n "$c" ] && [ -x "$c" ] && { echo "$c"; return 0; }
  c="$(ls -d "$HOME"/.cache/ms-playwright/chromium-*/chrome-linux64/chrome 2>/dev/null | sort | tail -1 || true)"
  [ -n "$c" ] && [ -x "$c" ] && { echo "$c"; return 0; }
  for c in /usr/bin/google-chrome /usr/bin/chromium /usr/bin/chromium-browser; do
    [ -x "$c" ] && { echo "$c"; return 0; }
  done
  return 1
}
if CHROME="$(chrome_find)"; then
  echo "已有 Chrome：$CHROME"
elif [ "$NO_CHROME" = 1 ]; then
  echo "已指定 --no-chrome，跳过（可稍后 export CHROME_PATH=/path/to/chrome）"
else
  echo "下载 playwright chromium …"
  npx --yes playwright install chromium || true
  if CHROME="$(chrome_find)"; then echo "Chrome：$CHROME"; else echo "⚠ Chrome 没装上：可手动安装后 export CHROME_PATH=/path/to/chrome"; fi
fi

# ---------- 4. Rust + sgrep（技能相似检索） ----------
export PATH="$HOME/.cargo/bin:$PATH"

sha_of() { sha256sum "$1" | cut -d' ' -f1; }

# 把一个模型文件放进 HuggingFace 缓存布局：blobs/<sha> + snapshots/<rev>/<file> 软链
# 依次尝试 HF_ENDPOINT(hf-mirror) → ModelScope（hf-mirror 常 429）
hf_put() { # repo rev file sha
  local repo="$1" rev="$2" file="$3" sha="$4"
  local dir="$HOME/.cache/huggingface/hub/models--${repo//\//--}"
  local blob="$dir/blobs/$sha"
  local snap="$dir/snapshots/$rev"
  mkdir -p "$dir/blobs" "$snap"
  if [ -f "$blob" ] && [ "$(sha_of "$blob")" = "$sha" ]; then
    ln -sfn "../../blobs/$sha" "$snap/$file"
    return 0
  fi
  local hf="${HF_ENDPOINT:-https://hf-mirror.com}"
  local urls=(
    "$hf/$repo/resolve/$rev/$file"
    "https://www.modelscope.cn/api/v1/models/$repo/repo?Revision=master&FilePath=$file"
  )
  local u tmp="$blob.tmp"
  for u in "${urls[@]}"; do
    if curl -fsSL --retry 2 -m 300 -o "$tmp" "$u" 2>/dev/null && [ "$(sha_of "$tmp")" = "$sha" ]; then
      mv "$tmp" "$blob"
      ln -sfn "../../blobs/$sha" "$snap/$file"
      echo "  ✔ $repo/$file"
      return 0
    fi
  done
  rm -f "$tmp"
  echo "  ! $repo/$file 下载失败（可稍后重跑脚本，或手动下载放到 $blob）"
  return 1
}

ensure_sgrep_models() {
  # 代码模型（sgrep --model code，默认用于代码 / 技能名检索）
  hf_put "minishlab/potion-code-16M-v2" "e9d2a44ca6a05ac6685f3b23709ea57eb7352d5b" "tokenizer.json" "107bbdcbad4bff1d299b7a4c3a2fb17c52890688b7dd0e4c9deab79d3c4f3d45" || true
  hf_put "minishlab/potion-code-16M-v2" "e9d2a44ca6a05ac6685f3b23709ea57eb7352d5b" "model.safetensors" "75cf7a6c2171b230ad19b1e7d8e0b1aee86da5a02af8e7cacedd9921d227623c" || true
  # 文本模型（sgrep --model text / auto 的纯文本场景）
  hf_put "minishlab/potion-base-8M" "bf8b056651a2c21b8d2565580b8569da283cab23" "tokenizer.json" "e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50" || true
  hf_put "minishlab/potion-base-8M" "bf8b056651a2c21b8d2565580b8569da283cab23" "model.safetensors" "f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2" || true
}

say "4/7 Rust + sgrep（创建技能时的相似检索；没有也能跑，会降级本地相似）"
if [ "$NO_SGREP" = 1 ]; then
  echo "已指定 --no-sgrep，跳过"
elif have sgrep; then
  echo "已有 sgrep：$(command -v sgrep)"
  ensure_sgrep_models
else
  if ! have cargo; then
    echo "安装 rustup（minimal）…"
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
    export PATH="$HOME/.cargo/bin:$PATH"
  fi
  if have cargo; then
    echo "cargo install sgrep（编译约 1–2 分钟）…"
    cargo install --git https://github.com/context-dot-dev/sgrep --locked || true
  fi
  if have sgrep; then
    echo "sgrep：$(command -v sgrep) $(sgrep --version 2>/dev/null | head -1)"
    ensure_sgrep_models
  else
    echo "⚠ sgrep 没装上（不影响主流程，自动降级本地相似度）；可稍后重跑脚本"
  fi
fi

# ---------- 5. O*NET 离线基准数据 ----------
say "5/7 O*NET 31.1 离线数据（约 35MB → server/data/onet）"
if [ -f server/data/onet/occupation_data.csv ]; then
  echo "已有（跳过）"
else
  node scripts/fetch-onet.mjs || echo "⚠ O*NET 下载失败：可稍后重跑 npm run onet:fetch"
fi

# ---------- 6. 前端构建 ----------
say "6/7 前端构建（vite build → dist/）"
npm run build

# ---------- 7. 数据文件 ----------
say "7/7 数据文件（server/data/db.json）"
if [ -f server/data/db.json ]; then
  echo "已有 db.json（保留）"
else
  echo "没有 db.json → 用租户种子初始化（npm run reset）"
  npm run reset || true
fi

# ---------- 可选：Neo4j（docker，数据库） ----------
if [ "$WITH_NEO4J" = 1 ]; then
  say "可选：Neo4j（docker）"
  if ! have docker; then
    echo "⚠ 没找到 docker，跳过 Neo4j"
  elif [ "$(docker ps -a --format '{{.Names}}' | grep -x sg-neo4j || true)" = "sg-neo4j" ]; then
    echo "已有容器 sg-neo4j：docker start sg-neo4j"
    docker start sg-neo4j >/dev/null || true
  else
    docker run -d --name sg-neo4j -p 7474:7474 -p 7687:7687 \
      -e NEO4J_AUTH=neo4j/skillgraph \
      -e NEO4J_server_memory_heap_max__size=512M \
      neo4j:5
    echo "Neo4j 已启动：http://localhost:7474（neo4j / skillgraph，数据库 neo4j）"
    echo "→ 系统 → 插件 → neo4j：uri=http://localhost:7474  user=neo4j  password=skillgraph  database=neo4j"
  fi
fi

# ---------- 完成 ----------
say "完成 ✅"
cat <<'EOF'
后续：
  1. 启动：           npm start        →  http://localhost:19090   （默认管理员 admin / admin123）
  2. 模型配置：       admin 登录 → 系统 → 模型配置（LLM baseUrl / API Key / model）；也可用环境变量
                      ANTHROPIC_BASE_URL / ANTHROPIC_AUTH_TOKEN / ANTHROPIC_MODEL
  3. 插件与个人采集： 系统 → 插件 安装 / 配置；用户在「我的档案 → 采集配置」填自己的 token
  4. BOSS 极验打码（可选）：export TTSHITU_USER=... TTSHITU_PASS=...
  5. Neo4j（可选）：  系统 → 插件 → neo4j 填 uri / user / password / database（不装也能用）
  6. 浏览器没自动装： export CHROME_PATH=/path/to/chrome，或重跑 bash scripts/init-env.sh
EOF
