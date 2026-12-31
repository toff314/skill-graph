/**
 * 一次性脏数据清理：把 db.json 里「拼接/超长」的脏技能名拆成单个短技能，再用技能合并（dedupeSkills / merge）收口。
 * 用法（先停服务）：node clean-dirty-skills.mjs [--dry]
 * 步骤：拆分 → 新建/复用技能 → 迁移人员技能 / 岗位矩阵 / 项目需求 / 成长历史引用 → 删除旧技能 → dedupeSkills 同义词合并 → 重算分数。
 */
import fs from "node:fs";
import { splitSkillName, skillNameError, findSkillByName, dedupeSkills } from "file:///D:/work/skill-graph/server/standards.js";
import { recalcPerson } from "file:///D:/work/skill-graph/server/xp.js";

const DB = "D:/work/skill-graph/server/data/db.json";
const DRY = process.argv.includes("--dry");
const d = JSON.parse(fs.readFileSync(DB, "utf8"));

// 旧名被 slice(0,40) 截断过（「.../Neuvector/P」「.../TCP」「.../Compose」），按简历原文证据补回完整工具名
const OVERRIDES = {
  "云原生安全框架（Trivy/Custdion/Falco/Nuevector/P": ["云原生安全框架", "Trivy", "Custdion", "Falco", "Nuevector", "PrismaCloud", "kube-bench"],
  "Nginx与网络诊断（postman/tcpdump/wireshark/TCP": ["Nginx", "网络诊断", "postman", "tcpdump", "wireshark", "TCP/IP"],
  "CI/CD与自动化工具（Jenkins/Ansible/Helm/Compose": ["CI/CD", "Jenkins", "Ansible", "Helm", "Composer", "Makefile", "rpm"],
};

function nextSkillId() {
  let n = (d.skills || []).length + 1;
  while ((d.skills || []).some((s) => s.id === `SK${String(n).padStart(2, "0")}`)) n++;
  return `SK${String(n).padStart(2, "0")}`;
}

function dedupeEv(list) {
  const seen = new Set();
  const out = [];
  for (const e of list || []) {
    const k = `${e && e.t}|${e && e.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}

/** 同 standards.js 的 mergeSkillEntry：等级/分数取 max，证据合并去重 */
function mergeEntry(a, b) {
  if (!a) return b;
  return {
    ...a,
    level: Math.max(Number(a.level) || 0, Number(b.level) || 0),
    score: Math.max(Number(a.score) || 0, Number(b.score) || 0),
    self: Math.max(Number(a.self) || 0, Number(b.self) || 0),
    leader: Math.max(Number(a.leader) || 0, Number(b.leader) || 0),
    resumeLevel: Math.max(Number(a.resumeLevel) || 0, Number(b.resumeLevel) || 0),
    collectLevel: Math.max(Number(a.collectLevel) || 0, Number(b.collectLevel) || 0),
    ev: dedupeEv([...(a.ev || []), ...(b.ev || [])]),
  };
}

const log = [];
const dirty = (d.skills || []).filter((s) => skillNameError(s.name));
log.push(`脏技能 ${dirty.length} 个：${dirty.map((s) => `${s.id} ${s.name}`).join(" | ")}`);

for (const O of dirty) {
  const parts = OVERRIDES[O.name] || splitSkillName(O.name).filter((p) => p.length >= 2);
  if (!parts.length) {
    log.push(`跳过（拆不出短技能名）：${O.id} ${O.name}`);
    continue;
  }
  const targets = [];
  for (const part of parts) {
    let T = findSkillByName(d.skills, part);
    if (T && T.id === O.id) T = null; // 旧技能自己的 alias 不算命中
    if (!T) {
      T = {
        id: nextSkillId(),
        name: part,
        cat: O.cat,
        def: `${part}（从简历提取，待 COE 补充定义与 L1–L5）`,
        src: [...(O.src || [])],
        verified: false,
      };
      d.skills.push(T);
    }
    targets.push(T);
  }

  // 人员技能：旧技能的等级/证据复制到每个拆出的技能（同名合并取 max）
  for (const p of d.people || []) {
    const old = p.skills && p.skills[O.id];
    if (!old) continue;
    for (const T of targets) {
      const clone = { ...old, ev: (old.ev || []).map((e) => ({ ...e })) };
      p.skills[T.id] = mergeEntry(p.skills[T.id], clone);
    }
    delete p.skills[O.id];
    if (Array.isArray(p.scoreHistory)) {
      const hits = p.scoreHistory.filter((h) => h.skillId === O.id);
      for (const h of hits) for (const T of targets) p.scoreHistory.push({ ...h, skillId: T.id });
      p.scoreHistory = p.scoreHistory.filter((h) => h.skillId !== O.id);
    }
  }

  // 岗位技能矩阵
  for (const rid of Object.keys(d.roleReqs || {})) {
    const map = new Map((d.roleReqs[rid] || []).map(([sid, min]) => [sid, min]));
    const min = map.get(O.id);
    if (min === undefined) continue;
    map.delete(O.id);
    for (const T of targets) map.set(T.id, Math.max(Number(map.get(T.id)) || 0, Number(min) || 1));
    d.roleReqs[rid] = [...map.entries()];
  }

  // 项目技能需求：原需求拆给每个拆出的技能（已存在则取 max 合并）
  for (const pr of d.projects || []) {
    if (!Array.isArray(pr.need)) continue;
    if (!pr.need.some((n) => n.skill === O.id)) continue;
    const next = [];
    for (const n of pr.need) {
      if (n.skill !== O.id) {
        next.push(n);
        continue;
      }
      for (const T of targets) {
        const ex = next.find((x) => x.skill === T.id);
        if (ex) {
          ex.min = Math.max(Number(ex.min) || 1, Number(n.min) || 1);
          ex.count = Math.max(Number(ex.count) || 1, Number(n.count) || 1);
        } else next.push({ skill: T.id, min: n.min, count: n.count });
      }
    }
    pr.need = next;
  }

  // 其他引用
  for (const e of d.xpEvents || []) if (e.skillId === O.id) e.skillId = targets[0].id;

  d.skills = d.skills.filter((s) => s.id !== O.id);
  log.push(`${O.id} ${O.name} → ${targets.map((t) => `${t.id} ${t.name}`).join(" / ")}`);
}

// 技能合并：同义词组（K8s→Kubernetes、Docker→容器、Go↔Golang）+ 别名冲突合并
const merged = dedupeSkills(d);
if (merged.length) log.push(`同义词合并：${merged.map(([a, b]) => `${a} → ${b}`).join("，")}`);

// 候选技能名同样拆分（否则无法通过名称校验入库）
if (Array.isArray(d.skillCandidates)) {
  const next = [];
  let n = 0;
  for (const c of d.skillCandidates) {
    const parts = splitSkillName(c.name);
    if (parts.length === 1 && !skillNameError(c.name)) {
      next.push(c);
      continue;
    }
    for (const name of parts) {
      if (next.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
      n++;
      next.push({ ...c, id: `${c.id}s${n}`, name });
    }
    log.push(`候选 ${c.id} ${c.name} → ${parts.join(" / ")}`);
  }
  d.skillCandidates = next;
}

// 技能分数按合并后的证据重算
for (const p of d.people || []) recalcPerson(p);

d.audits = d.audits || [];
d.audits.unshift({
  id: `A${Date.now().toString(36)}mig`,
  at: new Date().toISOString(),
  actor: "系统",
  action: "skills.split",
  target: "",
  detail: log.join("; ").slice(0, 280),
});

console.log(log.join("\n"));
console.log(`技能数：${d.skills.length}；最终名称：${d.skills.map((s) => s.name).join("、")}`);

if (DRY) {
  console.log("（--dry：未写回）");
} else {
  fs.writeFileSync(DB, JSON.stringify(d, null, 2));
  console.log("已写回", DB);
}
