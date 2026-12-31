import io

p = r'D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\outputs\03-数据与截图索引.md'
s = open(p, encoding='utf-8').read()

a = '## 二、截图索引（`outputs/screenshots/`）'
i = s.index(a)
j = s.index('\n', i)
insert = '\n\n> 说明：全部 22 张截图均已做脱敏处理——页面文本中的人名、用户名、公司名、内部 URL / IP / 邮箱统一替换为 █，简历画像整块模糊（blur 5px）；系统结构、KPI、技能树与表格列保持可读。'
if '全部 22 张截图均已做脱敏处理' not in s:
    s = s[:j] + insert + s[j:]

s = s.replace('我的档案 → 技能档案（员工视角 袁兀）', '我的档案 → 技能档案（员工视角·本人）')
open(p, 'w', encoding='utf-8').write(s)
print('ok')
