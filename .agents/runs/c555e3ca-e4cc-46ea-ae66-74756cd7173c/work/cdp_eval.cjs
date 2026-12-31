// Minimal CDP client over raw WebSocket (Node 16, no deps).
// Usage: node cdp_eval.cjs <pageUrl> <exprFile> [waitMs]
const http = require("http");
const net = require("net");
const crypto = require("crypto");
const fs = require("fs");

const HOST = "127.0.0.1";
const PORT = 9223;

function httpJson(method, path) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: HOST, port: PORT, path, method, headers: { "Content-Length": 0 } }, (res) => {
      let b = "";
      res.on("data", (d) => (b += d));
      res.on("end", () => {
        try { resolve(JSON.parse(b)); } catch (e) { reject(new Error("bad json: " + b.slice(0, 200))); }
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function wsConnect(wsUrl) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const key = crypto.randomBytes(16).toString("base64");
    const sock = net.connect(Number(u.port), u.hostname, () => {
      sock.write(
        `GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
    });
    let buf = Buffer.alloc(0);
    let upgraded = false;
    const handlers = [];
    sock.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx < 0) return;
        const head = buf.slice(0, idx).toString();
        buf = buf.slice(idx + 4);
        if (!/101/.test(head)) return reject(new Error("ws upgrade failed: " + head.slice(0, 120)));
        upgraded = true;
        resolve(api);
      }
      // parse frames
      for (;;) {
        if (buf.length < 2) break;
        const fin = buf[0] & 0x80;
        const op = buf[0] & 0x0f;
        const masked = buf[1] & 0x80;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) { if (buf.length < 4) break; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) break; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        const maskLen = masked ? 4 : 0;
        if (buf.length < off + maskLen + len) break;
        let payload = buf.slice(off + maskLen, off + maskLen + len);
        if (masked) {
          const mask = buf.slice(off, off + 4);
          payload = Buffer.from(payload);
          for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
        }
        buf = buf.slice(off + maskLen + len);
        if (op === 1) handlers.forEach((h) => h(payload.toString("utf8")));
        if (op === 8) { sock.end(); }
        if (!fin) continue;
      }
    });
    sock.on("error", (e) => reject(e));
    let id = 0;
    const pending = new Map();
    const api = {
      send(method, params) {
        const m = ++id;
        const msg = JSON.stringify({ id: m, method, params: params || {} });
        const payload = Buffer.from(msg, "utf8");
        const mask = crypto.randomBytes(4);
        let header;
        if (payload.length < 126) header = Buffer.from([0x81, 0x80 | payload.length]);
        else if (payload.length < 65536) { header = Buffer.alloc(4); header[0] = 0x81; header[1] = 0x80 | 126; header.writeUInt16BE(payload.length, 2); }
        else { header = Buffer.alloc(10); header[0] = 0x81; header[1] = 0x80 | 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
        const masked = Buffer.from(payload);
        for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i % 4];
        sock.write(Buffer.concat([header, mask, masked]));
        return new Promise((res, rej) => {
          pending.set(m, { res, rej });
        });
      },
      onMessage(fn) { handlers.push(fn); },
      raw: sock,
    };
    handlers.push((txt) => {
      let j;
      try { j = JSON.parse(txt); } catch (e) { return; }
      if (j.id && pending.has(j.id)) {
        const p = pending.get(j.id);
        pending.delete(j.id);
        p.res(j);
      }
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const pageUrl = process.argv[2];
  const exprFile = process.argv[3];
  const waitMs = Number(process.argv[4] || 6000);
  const outFile = process.argv[5] || "";
  const target = await httpJson("PUT", "/json/new?url=about:blank");
  console.log("target:", target.id);
  const api = await wsConnect(target.webSocketDebuggerUrl);
  await api.send("Page.enable");
  await api.send("Runtime.enable");
  await api.send("Page.navigate", { url: pageUrl });
  await sleep(waitMs);
  const expr = fs.readFileSync(exprFile, "utf8");
  let r = await api.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, timeout: 45000 });
  if (r.result && r.result.exceptionDetails) {
    console.log("EXCEPTION:", JSON.stringify(r.result.exceptionDetails).slice(0, 600));
    await sleep(1500);
    r = await api.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, timeout: 45000 });
  }
  const val = r.result && r.result.result ? r.result.result.value : r;
  if (outFile) {
    fs.writeFileSync(outFile, typeof val === "string" ? val : JSON.stringify(val), "utf8");
    console.log("WROTE", outFile, (typeof val === "string" ? val.length : JSON.stringify(val).length));
  }
  console.log("RESULT:", (typeof val === "string" ? val : JSON.stringify(val)).slice(0, 600));
  await api.send("Page.close").catch(() => {});
  await httpJson("GET", "/json/close/" + target.id).catch(() => {});
  process.exit(0);
})().catch((e) => { console.log("FATAL", e.message); process.exit(1); });
