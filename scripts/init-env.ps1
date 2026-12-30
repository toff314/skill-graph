# SkillGraph 一键环境初始化（Windows）
#   包含：系统依赖（pdftotext / Python / git）
#         Node 依赖（根 + plugins/boss/boss-cli）
#         Chrome（BOSS 登录用 · playwright chromium）
#         Rust + sgrep（技能相似检索，含 potion-code / potion-base 模型）
#         O*NET 离线基准数据、前端构建、db.json 初始化
#
# 用法： powershell -ExecutionPolicy Bypass -File scripts/init-env.ps1
#       或 npm run init:win；可选 -SkipSystem / -NoSgrep / -NoChrome / -WithNeo4j
param(
  [switch]$SkipSystem,
  [switch]$NoSgrep,
  [switch]$NoChrome,
  [switch]$WithNeo4j
)

$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Say($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Warn($msg) { Write-Host "⚠ $msg" -ForegroundColor Yellow }
function Have($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
# 把注册表里的最新 PATH（之前装好的工具）拼到当前 PATH 后面，不覆盖调用方已有的顺序
function Sync-Path {
  $env:Path = $env:Path + ";" + [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}
Sync-Path
function Install-Winget($id, $label) {
  if (-not (Have winget)) { Warn "没有 winget，请手动安装：$label"; return }
  Write-Host "winget install $id …"
  winget install --id $id -e --accept-source-agreements --accept-package-agreements --silent | Out-Host
  Sync-Path
}

# ---------- 1. 系统依赖 ----------
Say "1/7 系统依赖（pdftotext · Python · git）"
$need = @()
if (-not (Have pdftotext)) { $need += "Poppler（pdftotext）" }
if (-not (Have python) -and -not (Have py)) { $need += "Python 3" }
if (-not (Have git)) { $need += "git" }
if ($need.Count -eq 0) {
  Write-Host "已就绪"
} elseif ($SkipSystem) {
  Write-Host "已指定 -SkipSystem，跳过安装：$($need -join ' / ')（没装的话相关功能会报错）"
} else {
  Write-Host "缺少：$($need -join '、')"
  if (-not (Have pdftotext)) { Install-Winget "oschwartz10612.Poppler" "Poppler（pdftotext）" }
  if (-not (Have python) -and -not (Have py)) { Install-Winget "Python.Python.3.12" "Python 3.12" }
  if (-not (Have git)) { Install-Winget "Git.Git" "Git for Windows" }
}
if (Have pdftotext) { Write-Host "pdftotext：$((Get-Command pdftotext).Source)" } else { Warn "没找到 pdftotext（PDF 简历解析会失败；装完记得重启服务）" }
if (Have python) { Write-Host "python：$((Get-Command python).Source)" } elseif (Have py) { Write-Host "py：$((Get-Command py).Source)" } else { Warn "没找到 Python（DOCX 简历解析会失败）" }

# ---------- 2. Node 依赖 ----------
Say "2/7 Node.js + npm 依赖（npm install ×2）"
function Test-NodeOk {
  if (-not (Have node)) { return $false }
  $major = [int](((& node -v) -replace "^v", "").Split(".")[0])
  return $major -ge 20
}
if (-not (Test-NodeOk)) {
  if (-not $SkipSystem) { Install-Winget "OpenJS.NodeJS.LTS" "Node.js LTS" }
}
if (-not (Test-NodeOk)) {
  Write-Host "✗ 没找到 node / npm（需要 Node.js ≥ 20，建议 22/24；请手动安装后重跑）" -ForegroundColor Red
  exit 1
}
Write-Host "node $(node -v) · npm $(npm -v)"
npm install --no-audit --no-fund
if (Test-Path "plugins/boss/boss-cli/package.json") {
  Push-Location "plugins/boss/boss-cli"
  npm install --no-audit --no-fund
  Pop-Location
}

# ---------- 3. Chrome（BOSS 登录 / 网关校验用） ----------
Say "3/7 Chrome（BOSS 登录用）"
function Find-Chrome {
  $cands = @()
  if ($env:CHROME_PATH) { $cands += $env:CHROME_PATH }
  # playwright 浏览器缓存：Windows 在 %LOCALAPPDATA%\ms-playwright
  $roots = @((Join-Path $HOME ".cache\ms-playwright"))
  if ($env:LOCALAPPDATA) { $roots += (Join-Path $env:LOCALAPPDATA "ms-playwright") }
  foreach ($root in $roots) {
    if (-not (Test-Path $root)) { continue }
    Get-ChildItem $root -Directory -Filter "chromium-*" | Sort-Object Name -Descending | ForEach-Object {
      $cands += (Join-Path $_.FullName "chrome-win64\chrome.exe")
      $cands += (Join-Path $_.FullName "chrome-win\chrome.exe")
    }
  }
  $cands += @(
    "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
  )
  foreach ($c in $cands) { if ($c -and (Test-Path $c)) { return $c } }
  return $null
}
$chrome = Find-Chrome
if ($chrome) {
  Write-Host "已有 Chrome：$chrome"
} elseif ($NoChrome) {
  Write-Host "已指定 -NoChrome，跳过（可稍后设置 CHROME_PATH）"
} else {
  Write-Host "下载 playwright chromium …"
  npx --yes playwright install chromium
  $chrome = Find-Chrome
  if ($chrome) { Write-Host "Chrome：$chrome" } else { Warn "Chrome 没装上：可手动安装后设置 CHROME_PATH" }
}

# ---------- 4. Rust + sgrep（技能相似检索） ----------
Say "4/7 Rust + sgrep（创建技能时的相似检索；没有也能跑，会降级本地相似）"

# 模型文件放进 HuggingFace 缓存布局：blobs/<sha> + snapshots/<rev>/<file>
# 依次尝试 HF_ENDPOINT(hf-mirror) → ModelScope（hf-mirror 常 429）
$models = @(
  @{ repo = "minishlab/potion-code-16M-v2"; rev = "e9d2a44ca6a05ac6685f3b23709ea57eb7352d5b"; file = "tokenizer.json"; sha = "107bbdcbad4bff1d299b7a4c3a2fb17c52890688b7dd0e4c9deab79d3c4f3d45" },
  @{ repo = "minishlab/potion-code-16M-v2"; rev = "e9d2a44ca6a05ac6685f3b23709ea57eb7352d5b"; file = "model.safetensors"; sha = "75cf7a6c2171b230ad19b1e7d8e0b1aee86da5a02af8e7cacedd9921d227623c" },
  @{ repo = "minishlab/potion-base-8M"; rev = "bf8b056651a2c21b8d2565580b8569da283cab23"; file = "tokenizer.json"; sha = "e67e803f624fb4d67dea1c730d06e1067e1b14d830e2c2202569e3ef0f70bb50" },
  @{ repo = "minishlab/potion-base-8M"; rev = "bf8b056651a2c21b8d2565580b8569da283cab23"; file = "model.safetensors"; sha = "f65d0f325faadc1e121c319e2faa41170d3fa07d8c89abd48ca5358d9a223de2" }
)

function Ensure-SgrepModels {
  $hf = if ($env:HF_ENDPOINT) { $env:HF_ENDPOINT } else { "https://hf-mirror.com" }
  foreach ($m in $models) {
    $dir = Join-Path $HOME (".cache\huggingface\hub\models--" + ($m.repo -replace "/", "--"))
    $blob = Join-Path $dir "blobs\$($m.sha)"
    $snap = Join-Path $dir "snapshots\$($m.rev)"
    $dest = Join-Path $snap $m.file
    New-Item -ItemType Directory -Force -Path (Split-Path $blob), $snap, (Join-Path $dir "refs") | Out-Null
    $hash = if (Test-Path $blob) { (Get-FileHash $blob -Algorithm SHA256).Hash.ToLower() } else { "" }
    if ($hash -ne $m.sha) {
      $urls = @(
        "$hf/$($m.repo)/resolve/$($m.rev)/$($m.file)",
        "https://www.modelscope.cn/api/v1/models/$($m.repo)/repo?Revision=master&FilePath=$($m.file)"
      )
      $ok = $false
      foreach ($u in $urls) {
        try {
          Invoke-WebRequest -Uri $u -OutFile $blob -MaximumRedirection 5 -TimeoutSec 300
          if ((Get-FileHash $blob -Algorithm SHA256).Hash.ToLower() -eq $m.sha) { $ok = $true; break }
        } catch { }
      }
      if (-not $ok) {
        Remove-Item -Force -ErrorAction SilentlyContinue $blob
        Warn "  $($m.repo)/$($m.file) 下载失败（可稍后重跑脚本）"
        continue
      }
    }
    Set-Content -Path (Join-Path $dir "refs\main") -Value $m.rev -Force
    # Windows 建软链需要管理员/开发者模式，直接复制一份到 snapshot
    if (-not (Test-Path $dest)) { Copy-Item -Force $blob $dest }
    Write-Host "  ✔ $($m.repo)/$($m.file)"
  }
}

function Find-Sgrep {
  $cmd = Get-Command sgrep -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $p = Join-Path $HOME ".cargo\bin\sgrep.exe"
  if (Test-Path $p) { return $p }
  return $null
}

$sgrep = Find-Sgrep
if ($NoSgrep) {
  Write-Host "已指定 -NoSgrep，跳过"
} elseif ($sgrep) {
  Write-Host "已有 sgrep：$sgrep"
  Ensure-SgrepModels
} else {
  if (-not (Have cargo)) {
    if ($SkipSystem) {
      Warn "已指定 -SkipSystem，跳过安装 Rust"
    } else {
      Write-Host "安装 rustup（minimal）…"
      $rustup = Join-Path $env:TEMP "rustup-init.exe"
      try {
        Invoke-WebRequest -Uri "https://win.rustup.rs/x86_64" -OutFile $rustup -TimeoutSec 120
        & $rustup -y --profile minimal
      } catch {
        Warn "rustup 安装失败：$($_.Exception.Message)"
      }
      $env:Path = "$HOME\.cargo\bin;$env:Path"
    }
  }
  if (Have cargo) {
    Write-Host "cargo install sgrep（编译约 1–2 分钟）…"
    cargo install --git https://github.com/context-dot-dev/sgrep --locked
  }
  $sgrep = Find-Sgrep
  if ($sgrep) {
    Write-Host "sgrep：$sgrep"
    Ensure-SgrepModels
  } else {
    Warn "sgrep 没装上（不影响主流程，自动降级本地相似度）；可稍后重跑脚本"
  }
}

# ---------- 5. O*NET 离线基准数据 ----------
Say "5/7 O*NET 31.1 离线数据（约 35MB → server/data/onet）"
if (Test-Path "server/data/onet/occupation_data.csv") {
  Write-Host "已有（跳过）"
} else {
  node scripts/fetch-onet.mjs
  if ($LASTEXITCODE -ne 0) { Warn "O*NET 下载失败：可稍后重跑 npm run onet:fetch" }
}

# ---------- 6. 前端构建 ----------
Say "6/7 前端构建（vite build → dist/）"
npm run build
if ($LASTEXITCODE -ne 0) { Warn "前端构建失败，请检查上面输出" }

# ---------- 7. 数据文件 ----------
Say "7/7 数据文件（server/data/db.json）"
if (Test-Path "server/data/db.json") {
  Write-Host "已有 db.json（保留）"
} else {
  Write-Host "没有 db.json → 用租户种子初始化（npm run reset）"
  npm run reset
}

# ---------- 可选：Neo4j（docker，数据库） ----------
if ($WithNeo4j) {
  Say "可选：Neo4j（docker）"
  if (-not (Have docker)) {
    Warn "没找到 docker，跳过 Neo4j"
  } else {
    $names = docker ps -a --format "{{.Names}}"
    if ($names -contains "sg-neo4j") {
      Write-Host "已有容器 sg-neo4j：docker start sg-neo4j"
      docker start sg-neo4j | Out-Null
    } else {
      docker run -d --name sg-neo4j -p 7474:7474 -p 7687:7687 `
        -e NEO4J_AUTH=neo4j/skillgraph `
        -e NEO4J_server_memory_heap_max__size=512M `
        neo4j:5
      Write-Host "Neo4j 已启动：http://localhost:7474（neo4j / skillgraph，数据库 neo4j）"
      Write-Host "→ 系统 → 插件 → neo4j：uri=http://localhost:7474  user=neo4j  password=skillgraph  database=neo4j"
    }
  }
}

# ---------- 完成 ----------
Say "完成"
@'
后续：
  1. 启动：           npm start        →  http://localhost:19090   （默认管理员 admin / admin123）
                      注意：新装的 pdftotext / Python / Node 需要重启服务进程才会生效
  2. 模型配置：       admin 登录 → 系统 → 模型配置（LLM baseUrl / API Key / model）；也可用环境变量
                      ANTHROPIC_BASE_URL / ANTHROPIC_AUTH_TOKEN / ANTHROPIC_MODEL
  3. 插件与个人采集： 系统 → 插件 安装 / 配置；用户在「我的档案 → 采集配置」填自己的 token
  4. BOSS 极验打码（可选）：$env:TTSHITU_USER=...; $env:TTSHITU_PASS=...
  5. Neo4j（可选）：  系统 → 插件 → neo4j 填 uri / user / password / database（不装也能用）
  6. 浏览器没自动装： $env:CHROME_PATH="C:\...\chrome.exe"，或重跑本脚本
'@ | Write-Host
