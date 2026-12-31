s = open('shots_mask3.py', encoding='utf-8').read()
i = s.index('pages = [')
j = s.index(']\n', i) + 2
new_pages = """pages = [
    ('/jobs?tab=dictionary', '16-jobs-dictionary.png', None),
    ('/jobs?tab=onet', '23-jobs-onet-baseline.png', 'onet-ops'),
]
"""
s = s[:i] + new_pages + s[j:]
k = s.index('ctx2 = b.new_context')
s = s[:k] + '    b.close()\nprint("errors:", len(errors), errors[:3])\n'
open('reshoot_dict.py', 'w', encoding='utf-8').write(s)
print('ok')
