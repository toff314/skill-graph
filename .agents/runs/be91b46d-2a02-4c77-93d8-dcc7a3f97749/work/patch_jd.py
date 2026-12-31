# -*- coding: utf-8 -*-
import io, re

base = r'D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs'
p = base + r'\04-论文-数字人力资源管理优化方案.md'
s = io.open(p, encoding='utf-8').read()

# ---------- 1) 删除附录里的 图 A-5（JD 洞察）行，正文新增 5.5.1 时引用 ----------
a5_line = '![图 A-5 JD 洞察：29 条 JD 列表与公司对标入口](screenshots/15-jobs-jd.png)\n\n'
assert a5_line in s
s = s.replace(a5_line, '')

# ---------- 2) 图号重排：正文 8..15 -> 9..16；附录 A-6..A-10 -> A-5..A-9 ----------
s = s.replace('图 8–11', '图 9–12')  # 唯一一处范围写法，先单独处理

MAP = {8: 9, 9: 10, 10: 11, 11: 12, 12: 13, 13: 14, 14: 15, 15: 16}
AMAP = {6: 5, 7: 6, 8: 7, 9: 8, 10: 9}


def repl(m):
    a = m.group(1)
    n = int(m.group(2))
    if a:
        return '图 A-%d' % AMAP.get(n, n)
    return '图 %d' % MAP.get(n, n)


s = re.sub(r'图\s*(A-)?(\d+)', repl, s)

# ---------- 3) 插入 5.5.1 ----------
sec551 = '''### 5.5.1 JD 洞察与公司对标

**JD 洞察**用外部招聘市场来校准岗位技能矩阵（图 8）。`boss` 插件（BOSS 直聘）支持按关键词搜索职位、按公司名搜索公司并拉取该公司 JD（扫码或短信验证码登录），当前已导入 29 条 JD、覆盖 20 家公司（更新时间 2026-12-10）；列表展示职位、公司、城市、薪资、经验/学历与技能标签。"分析 JD"先用 LLM 逐条拆出技能（失败时降级规则），再汇总出技能频次 Top 与"岗位 → 技能要求（建议）"：某技能在该岗位 JD 中的出现比例 ≥60% 建议 L3、≥30% 建议 L2、其余 L1；结果可"一键合入词典 / 岗位矩阵"（已有技能与岗位按名称 / 别名 / 相似度复用，不重复新增）。一次对 29 条 JD 的分析输出 39 个技能频次与 4 类岗位建议（LLM 模式约 136 秒）。

**公司对标**回答"与同行相比，我们的岗位要求差在哪"。`POST /api/jd/benchmark` 选一家已有 JD 的公司，对该公司 JD 做同样的技能拆解，再与我方 `roleReqs` 岗位技能矩阵逐项比较：我方没有的记 add（新增）、对方要求更高的记 raise（提升）、已覆盖的 keep 不列出；结果表按岗位列出"我方 vs 对方"的等级与建议，可"一键合入岗位技能矩阵"（`roleReqs = max(我方, 对方)`）。这样岗位技能矩阵既能被内部证据支撑，也能被外部市场校准，避免"闭门造车"。

![图 8 JD 洞察：29 条 JD 列表与公司对标入口](screenshots/15-jobs-jd.png)

'''
anchor = '### 5.6 绩效闭环四阶段与天赋树'
assert anchor in s
s = s.replace(anchor, sec551 + anchor, 1)

# ---------- 4) 表 4 补 F11；表 5 P1 行带上 F11 ----------
f10 = '| F10 | 权限、审计与组织 | RBAC 5 角色、数据可见性分级、审计日志、184 节点组织树 | P1 |'
assert f10 in s
s = s.replace(f10, f10 + '\n| F11 | JD 洞察与公司对标 | BOSS 直聘拉取职位 / 公司 JD；LLM 拆技能→技能频次、岗位建议；公司对标（公司 JD 要求 vs 我方岗位矩阵）→ add / raise 差异→一键合入 | P3、P6 |')

row_p1 = '| P1 | F4 岗位矩阵、F5 排兵布阵 | 每个岗位有要求与达标率；项目有 Boss 血量 / 战力 / 战斗比 / 结项发经验 |'
assert row_p1 in s
s = s.replace(row_p1, '| P1 | F4 岗位矩阵、F5 排兵布阵、F11 JD 洞察与公司对标 | 每个岗位有要求与达标率；项目有 Boss 血量 / 战力 / 战斗比 / 结项发经验；JD 可拉取 / 分析，公司对标产出差异并可一键合入 |')

# ---------- 5) 数字与时间口径 ----------
assert '| 审计 | 105 条 |' in s
s = s.replace('| 审计 | 105 条 |', '| 审计 | 106 条 |')
assert '系统→审计日志（105 条）' in s
s = s.replace('系统→审计日志（105 条）', '系统→审计日志（106 条）')
assert '2026-12-30 19:16' in s
s = s.replace('2026-12-30 19:16', '2026-12-31 09:42')
assert '（19:16）' in s
s = s.replace('（19:16）', '（09:42）')
assert '在 2026-12-30 的快照' in s
s = s.replace('在 2026-12-30 的快照', '在 2026-12-31 的快照')
assert '**表 13　SkillGraph 当前运行数据（2026-12-30 快照）**' in s
s = s.replace('**表 13　SkillGraph 当前运行数据（2026-12-30 快照）**', '**表 13　SkillGraph 当前运行数据（2026-12-31 快照）**')

io.open(p, 'w', encoding='utf-8').write(s)
print('04 ok')

# ---------- 03 索引 ----------
p3 = base + r'\03-数据与截图索引.md'
s3 = io.open(p3, encoding='utf-8').read()
c3 = [
    ('## 一、数据集概览（2026-12-30 快照）', '## 一、数据集概览（2026-12-31 快照）'),
    ('| 审计日志 | 105 条 |', '| 审计日志 | 106 条 |'),
    ('| 22 | `22-system-audit.png` | 系统 → 审计日志 | 审计记录（105 条） | 图 A-10 |',
     '| 22 | `22-system-audit.png` | 系统 → 审计日志 | 审计记录（106 条） | 图 A-9 |'),
    ('| 01 | `01-overview.png` | 概览 |', '| 01 | `01-overview.png` | 概览 |'),
]
for a, b in c3:
    if a != b:
        assert a in s3, a[:50]
        s3 = s3.replace(a, b)
# 图号列重排（按行处理“图 XX”列的值）
row_map = {
    '01-overview.png': '图 16',
    '04-team-heatmap.png': '图 A-5',
    '06-team-strategy.png': '图 13',
    '07-team-plan.png': '图 15',
    '10-performance-goal.png': '图 9',
    '11-performance-process.png': '图 10',
    '12-performance-review.png': '图 11',
    '13-performance-retro.png': '图 12',
    '15-jobs-jd.png': '图 8',
    '19-system-llm.png': '图 A-6',
    '20-system-users.png': '图 A-7',
    '21-system-org.png': '图 A-8',
    '22-system-audit.png': '图 A-9',
}
lines = s3.split('\n')
for i, ln in enumerate(lines):
    for fn, newf in row_map.items():
        if '`' + fn + '`' in ln and ln.rstrip().endswith('|'):
            parts = ln.rsplit('|', 2)
            # parts: [..., ' ' , ' 图 XX ', ''] hmm handle
            lines[i] = re.sub(r'图\s*(?:A-)?\d+\s*\|\s*$', newf + ' |', ln)
            break
s3 = '\n'.join(lines)
# figures 表
s3 = s3.replace('| `fig03-team-strength.png` | 团队战力排行（组织树聚合） | 图 13 |',
                '| `fig03-team-strength.png` | 团队战力排行（组织树聚合） | 图 14 |')
# 脱敏说明补一句
old_mask_note = '> 说明：全部 22 张截图均已做脱敏处理——页面文本中的人名、用户名、公司名、内部 URL / IP / 邮箱统一替换为 █，简历画像整块模糊（blur 5px）；系统结构、KPI、技能树与表格列保持可读。'
new_mask_note = '> 说明：全部 22 张截图均已做脱敏处理——页面文本中的人名、用户名、公司名、内部 URL / IP / 邮箱统一替换为 █，头像中的姓名首字、个人职级（P/T）、模型 baseUrl 输入框、Wiki pageId、公司缩写（QAX）与内部域名片段一并打码，简历画像整块模糊（blur 5px）；系统结构、KPI、技能树与表格列保持可读。'
assert old_mask_note in s3
s3 = s3.replace(old_mask_note, new_mask_note)
io.open(p3, 'w', encoding='utf-8').write(s3)
print('03 ok')

# ---------- 01 贡献 ----------
p1 = base + r'\01-系统贡献与创新点.md'
s1 = io.open(p1, encoding='utf-8').read()
s1 = s1.replace('审计：105 条', '审计：106 条').replace('105 条审计', '106 条审计')
io.open(p1, 'w', encoding='utf-8').write(s1)
print('01 ok')

# ---------- README ----------
pr = base + r'\README-交付说明.md'
sr = io.open(pr, encoding='utf-8').read()
sr = sr.replace('**图**：正文 15 张（架构图 + 数据图 + 系统截图），附录 A 10 张（A-1 ~ A-10）',
                '**图**：正文 16 张（架构图 + 数据图 + 系统截图），附录 A 9 张（A-1 ~ A-9）')
sr = sr.replace('105 条审计', '106 条审计')
sr = sr.replace('2026-12-30 的演示数据快照', '2026-12-31 的演示数据快照')
sr = sr.replace('附录图 A-9 组织架构另做像素化打码', '附录图 A-8 组织架构另做像素化打码')
sr = sr.replace('全部 22 张截图已脱敏：文字节点中的人名/用户名/公司名/内部 URL·IP·邮箱替换为 █，简历画像整块模糊（blur 5px）',
                '全部 22 张截图已脱敏：文字节点中的人名/用户名/公司名/内部 URL·IP·邮箱替换为 █；头像姓名首字、个人职级、模型 baseUrl 输入框、Wiki pageId、公司缩写 QAX 与内部域名片段一并打码；简历画像整块模糊（blur 5px）')
io.open(pr, 'w', encoding='utf-8').write(sr)
print('README ok')
