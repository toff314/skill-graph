# -*- coding: utf-8 -*-
import io

base = r'D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs'

p = base + r'\03-数据与截图索引.md'
s = io.open(p, encoding='utf-8').read()
reps = [
    ('| 10 | `10-performance-goal.png` | 绩效闭环 → 目标制定 | 上级指标 6 条 → 我的指标 5 条（权重条） | 图 9 |',
     '| 10 | `10-performance-goal.png` | 绩效闭环 → 目标制定 | 上级指标 6 条 → 我的指标 5 条（权重条；指标标题 / 内容 / 权重已模糊） | 图 9 |'),
    ('| 11 | `11-performance-process.png` | 绩效闭环 → 过程管理 | 9 条过程记录时间线、486h、10 条证据、6 条 AI 技能证据（待确认/已确认/已驳回） | 图 10 |',
     '| 11 | `11-performance-process.png` | 绩效闭环 → 过程管理 | 9 条过程记录时间线、486h、10 条证据、6 条 AI 技能证据（待确认/已确认/已驳回；时间线文本 / 证据 / 技能文本已模糊） | 图 10 |'),
    ('| 12 | `12-performance-review.png` | 绩效闭环 → 考核 | 自评 4.6 / 上级评 4.5 / 360° 3 人 / 结果 A / 逐指标评分 | 图 11 |',
     '| 12 | `12-performance-review.png` | 绩效闭环 → 考核 | 自评 4.6 / 上级评 4.5 / 360° 3 人 / 结果 A / 逐指标评分（自评要点 / 上级评语 / 指标明细已模糊） | 图 11 |'),
    ('| 13 | `13-performance-retro.png` | 绩效闭环 → 反馈与改进 | 面谈记录、差距分析、下期目标、3 条领导反馈与改进建议、反馈表单（成员→天赋树目标联动） | 图 12 |',
     '| 13 | `13-performance-retro.png` | 绩效闭环 → 反馈与改进 | 面谈记录、差距分析、下期目标、3 条领导反馈与改进建议、反馈表单（成员→天赋树目标联动；各段文本已模糊） | 图 12 |'),
    ('简历画像整块模糊（blur 5px）；系统结构、KPI、技能树与表格列保持可读。',
     '简历画像整块模糊（blur 5px）；绩效闭环 4 张截图（图 9–12）的指标内容、时间线 / 证据、评语 / 逐指标明细、面谈与反馈正文均加 blur(5px)，保留计数、状态徽章与 KPI 数字；系统结构、KPI、技能树与表格列保持可读。'),
]
for a, b in reps:
    assert a in s, a[:60]
    s = s.replace(a, b)
io.open(p, 'w', encoding='utf-8').write(s)
print('03 ok')

p = base + r'\README-交付说明.md'
s = io.open(p, encoding='utf-8').read()
a = '简历画像整块模糊（blur 5px）；'
assert a in s
s = s.replace(a, '简历画像整块模糊（blur 5px）、绩效闭环 4 张截图（图 9–12）的指标 / 时间线 / 评语 / 面谈与反馈正文 blur(5px)（保留计数与 KPI 数字）；', 1)
io.open(p, 'w', encoding='utf-8').write(s)
print('README ok')
