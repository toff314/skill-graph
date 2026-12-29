import { skillOf, CAT_COLOR } from "./helpers.js";

export function buildGraph(D, mode, personId) {
  const map = new Map();
  const links = [];
  const add = (id, label, type, extra) => {
    if (!map.has(id)) map.set(id, Object.assign({ id, label, type }, extra || {}));
    return id;
  };
  const addSkill = (sid) => {
    const sk = skillOf(D, sid);
    add("s:" + sid, sk.name, "skill", { cat: sk.cat, sid });
    return "s:" + sid;
  };
  const link = (a, b) => links.push({ a, b });

  if (mode === "mine") {
    const p = D.people.find((x) => x.id === personId) || D.people[0];
    add("p:" + p.id, p.name, "person", { pid: p.id });
    Object.keys(p.skills || {}).forEach((sid) => {
      addSkill(sid);
      link("p:" + p.id, "s:" + sid);
    });
    (p.projects || []).forEach((pid) => {
      const pr = D.projects.find((x) => x.id === pid);
      if (!pr) return;
      add("j:" + pid, pr.name, "project", { pid });
      link("p:" + p.id, "j:" + pid);
      (pr.need || []).forEach((n) => {
        if (p.skills && p.skills[n.skill]) {
          addSkill(n.skill);
          link("j:" + pid, "s:" + n.skill);
        }
      });
    });
  } else {
    D.people.forEach((p) => {
      add("p:" + p.id, p.name, "person", { pid: p.id });
      Object.keys(p.skills || {}).forEach((sid) => {
        addSkill(sid);
        link("p:" + p.id, "s:" + sid);
      });
    });
    D.projects.forEach((pr) => {
      add("j:" + pr.id, pr.name, "project", { pid: pr.id });
      (pr.need || []).forEach((n) => {
        addSkill(n.skill);
        link("j:" + pr.id, "s:" + n.skill);
      });
    });
  }
  return { nodes: [...map.values()], links };
}

export function layoutGraph(g, W = 980, H = 560) {
  const nodes = g.nodes;
  const byId = {};
  nodes.forEach((n) => (byId[n.id] = n));
  let seed = 20261228;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  nodes.forEach((n, i) => {
    const a = (i / nodes.length) * Math.PI * 2;
    n.x = W / 2 + Math.cos(a) * W * 0.3 * (0.6 + 0.4 * rnd());
    n.y = H / 2 + Math.sin(a) * H * 0.3 * (0.6 + 0.4 * rnd());
  });
  for (let it = 0; it < 240; it++) {
    const k = 1 - (it / 240) * 0.85;
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          dx = rnd() - 0.5;
          dy = rnd() - 0.5;
          d2 = 1;
        }
        const d = Math.sqrt(d2);
        const f = 12000 / d2;
        a.x += (dx / d) * f * 0.01 * k;
        a.y += (dy / d) * f * 0.01 * k;
        b.x -= (dx / d) * f * 0.01 * k;
        b.y -= (dy / d) * f * 0.01 * k;
      }
    for (const l of g.links) {
      const a = byId[l.a], b = byId[l.b];
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - 105) * 0.004 * k;
      a.x += (dx / d) * f;
      a.y += (dy / d) * f;
      b.x -= (dx / d) * f;
      b.y -= (dy / d) * f;
    }
    for (const n of nodes) {
      n.x += (W / 2 - n.x) * 0.0025 * k;
      n.y += (H / 2 - n.y) * 0.0025 * k;
    }
  }
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  nodes.forEach((n) => {
    minx = Math.min(minx, n.x);
    maxx = Math.max(maxx, n.x);
    miny = Math.min(miny, n.y);
    maxy = Math.max(maxy, n.y);
  });
  const pad = 44;
  const s = Math.min((W - pad * 2) / (maxx - minx || 1), (H - pad * 2) / (maxy - miny || 1));
  nodes.forEach((n) => {
    n.x = pad + (n.x - minx) * s;
    n.y = pad + (n.y - miny) * s;
  });
  return g;
}

export function nodeStyle(n, mode) {
  if (n.type === "person") return { r: mode === "mine" ? 20 : 13, fill: "#4f46e5" };
  if (n.type === "project") return { r: mode === "mine" ? 14 : 10, fill: "#f59e0b" };
  return { r: mode === "mine" ? 9 : 6, fill: CAT_COLOR[n.cat] || "#10b981" };
}
