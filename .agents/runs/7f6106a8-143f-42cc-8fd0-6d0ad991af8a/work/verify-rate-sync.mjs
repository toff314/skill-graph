const base = "http://127.0.0.1:19090";
const req = (m, url, body, token) => fetch(base + url, { method: m, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => ({})) }));
const login = await req("POST", "/api/auth/login", { username: "admin", password: "admin123" });
if (!login.json.ok) { console.log("login failed", login.status, JSON.stringify(login.json)); process.exit(1); }
const token = login.json.data.token;
const bad = await req("POST", "/api/people/p4/skills/SK01/rate", { leader: 11 }, token);
console.log("leader=11 ->", bad.status, JSON.stringify(bad.json.error || bad.json));
const boot = await fetch(base + "/api/bootstrap", { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
const p4 = (boot.data.people || []).find((p) => p.id === "p4");
const e = p4 && p4.skills && p4.skills.SK01;
console.log("bootstrap p4 SK01 ->", JSON.stringify({ level: e.level, score: e.score, process: e.process, self: e.self, leader: e.leader, status: e.status }));
