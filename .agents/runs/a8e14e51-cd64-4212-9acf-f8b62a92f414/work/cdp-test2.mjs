import fs from "node:fs";

const db = JSON.parse(fs.readFileSync("D:/work/skill-graph/server/data/db.json", "utf8"));
const p1 = db.people.find((p) => p.id === "p1");
const token = p1.creds.jixiaoToken;
const APPID = "889ca1b6-803a-4140-b5ab-ebf927f37a5f";

const base = "http://127.0.0.1:9334";
const target = await fetch(`${base}/json/new?https://jixiao.qianxin-inc.cn/`, { method: "PUT" }).then((r) => r.json());
console.log("target:", target.type, target.url, target.webSocketDebuggerUrl ? "ws ok" : "no ws");

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = (e) => rej(new Error("ws error")); });
let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
function send(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await send("Runtime.enable");
// 等页面加载
for (let i = 0; i < 20; i++) {
  const r = await send("Runtime.evaluate", { expression: "document.readyState + ' | ' + location.href + ' | ' + document.title", returnByValue: true });
  const v = r.result && r.result.result && r.result.result.value;
  console.log("state:", v);
  if (v && v.startsWith("complete")) break;
  await new Promise((r) => setTimeout(r, 1000));
}

const expr = `(async () => {
  const h = { authorization: ${JSON.stringify(token)}, appid: ${JSON.stringify(APPID)} };
  const u = "https://jixiao.qianxin-inc.cn/api/performance/person/my-review-periods?status=MakingIndicators,Ongoing";
  try {
    const r = await fetch(u, { headers: h });
    const t = await r.text();
    return JSON.stringify({ status: r.status, body: t.slice(0, 300) });
  } catch (e) {
    return JSON.stringify({ error: String(e && e.message || e) });
  }
})()`;
const out = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
console.log("eval result:", JSON.stringify(out.result && out.result.result && out.result.result.value || out.result).slice(0, 800));
ws.close();

