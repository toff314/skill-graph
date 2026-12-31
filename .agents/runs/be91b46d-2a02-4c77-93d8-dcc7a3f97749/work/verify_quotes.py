import re, json, os
w = r"D:\work\skill-graph\.agents\runs\be91b46d-2a02-4c77-93d8-dcc7a3f97749\work\course"
files = {
 "01":"专题1 数字化时代人力资源管理思维(3).txt","02":"专题2 人力资源三支柱(5).txt","03":"专题3 职位分析与职位评价(1).txt",
 "04":"专题4 基于职位的薪酬管理(3).txt","05":"专题5 目标导向的绩效管理(2).txt","06":"专题6 人才画像开发(4).txt",
 "07":"专题7 数字技术赋能招聘(4).txt","08":"专题8 面向未来的数字化人才开发(5).txt","09":"专题9 数字化人力分析(5).txt","10":"专题10 人力资源SaaS系统(5).txt",
}
def parse_table(sec):
    out=[]
    for line in sec.splitlines():
        if not line.startswith("|"): continue
        cells=[c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells)>=3 and cells[0].isdigit():
            out.append({"page": cells[1], "text": cells[2]})
    return out
def parse_list(sec):
    out=[]
    for line in sec.splitlines():
        line=line.strip()
        m = re.match(r"^\d+\.\s*(.*)$", line)
        if not m: continue
        s = m.group(1)
        # patterns: p1：「...」 / 「...」——P1 / 「...」（P1） / 「...」(P1)
        pm = re.search(r"[pP](\d+)", s)
        tm = re.search(r"「(.*?)」", s)
        if pm and tm:
            out.append({"page": pm.group(1), "text": tm.group(1)})
    return out
allq={}
for k, fn in files.items():
    s=open(os.path.join(w,"summary-%s.md"%k),encoding="utf-8").read()
    src=open(os.path.join(w,fn),encoding="utf-8").read()
    m=re.search(r"##[^\n]*逐字[^\n]*\n(.*?)(?=\n##\s)", s, re.S)
    sec=m.group(1) if m else ""
    qs=parse_table(sec)
    if not qs: qs=parse_list(sec)
    okn=0
    for q in qs:
        t=q["text"]
        ok = t in src
        if not ok:
            ok = re.sub(r"\s+","",t) in re.sub(r"\s+","",src)
        q["ok"]=ok; okn+=ok
    allq[k]=qs
    print(k, len(qs), "ok", okn, "BAD:", [q["text"][:60] for q in qs if not q["ok"]][:5])
json.dump(allq, open(os.path.join(w,"quotes.json"),"w",encoding="utf-8"), ensure_ascii=False, indent=1)
