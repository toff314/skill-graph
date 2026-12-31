import { openQaxPage } from "file:///D:/work/skill-graph/server/qaxbrowser.js";

// 管理员登录拿 token
const r = await fetch("http://127.0.0.1:19090/api/auth/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username: "admin", password: "admin123" }),
});
const login = await r.json();
const token = login.data.token;

const page = await openQaxPage("http://127.0.0.1:19090/login");
try {
  await page.evaluate(`localStorage.setItem("sg.token", ${JSON.stringify(token)}); location.href = "/team?tab=strategy"; "ok"`);
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  for (let i = 0; i < 20; i++) {
    await sleep(700);
    const n = await page.evaluate(`document.querySelectorAll("svg.graph-svg .gnode").length`);
    if (n > 0) break;
  }
  const info = await page.evaluate(`JSON.stringify({
    url: location.pathname,
    h1: document.querySelector("h1") && document.querySelector("h1").innerText,
    nodes: document.querySelectorAll("svg.graph-svg .gnode").length,
    links: document.querySelectorAll("svg.graph-svg .glink").length,
    cardText: Array.from(document.querySelectorAll(".card")).map(c => (c.querySelector("h3")||{}).innerText || "").filter(Boolean).join(" | ").slice(0, 400),
    syncLine: (Array.from(document.querySelectorAll(".card p.small.muted")).map(p => p.innerText).find(t => t.includes("Neo4j")) || "").slice(0, 200),
  })`);
  console.log(info);
} finally {
  page.close();
}

