const base = "http://127.0.0.1:19090";
const post = (url, body, token, method = "POST") =>
  fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, json: await r.json() }));
const login = await post("/api/auth/login", { username: "admin", password: "admin123" });
if (!login.json.ok) { console.log("login failed", login.status, JSON.stringify(login.json)); process.exit(1); }
const token = login.json.data.token;
const put = await post("/api/plugins/git/config", { values: { baseUrl: "https://git-biz.qianxin-inc.cn" } }, token, "PUT");
console.log("save config ->", put.status, JSON.stringify(put.json));
const list = await fetch(base + "/api/plugins", { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
const git = (list.data || []).find((p) => p.id === "git");
console.log("git installed:", git && git.installed, "| values:", JSON.stringify(git && git.values));
