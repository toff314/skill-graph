/**
 * 极简 MCP（streamable HTTP）客户端：
 *   POST initialize → （拿 mcp-session-id）→ notifications/initialized → tools/call
 * 支持 application/json 与 text/event-stream（SSE）两种响应。
 */

async function post(url, body, { sessionId, timeoutMs = 30000 } = {}) {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (sessionId) headers["mcp-session-id"] = sessionId;
  const resp = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const sid = resp.headers.get("mcp-session-id") || sessionId || null;
  const ct = resp.headers.get("content-type") || "";
  const text = await resp.text();
  let payload = null;
  if (ct.includes("text/event-stream")) {
    const datas = text
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    for (const d of datas.reverse()) {
      try {
        payload = JSON.parse(d);
        break;
      } catch {
        /* next */
      }
    }
  } else if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!resp.ok) throw new Error(`MCP HTTP ${resp.status}: ${String(text).slice(0, 200)}`);
  return { payload, sessionId: sid };
}

export async function openMcp(url, { timeoutMs = 30000 } = {}) {
  if (!url) throw new Error("缺少 MCP 地址");
  const init = await post(
    url,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "skillgraph", version: "1.0" } },
    },
    { timeoutMs }
  );
  if (!init.payload || init.payload.error) throw new Error((init.payload && init.payload.error && init.payload.error.message) || "MCP initialize 失败");
  const sessionId = init.sessionId;
  try {
    await post(url, { jsonrpc: "2.0", method: "notifications/initialized" }, { sessionId, timeoutMs });
  } catch {
    /* 有的网关不返回 2xx，忽略 */
  }
  let seq = 2;
  return {
    sessionId,
    async callTool(name, args = {}) {
      const r = await post(url, { jsonrpc: "2.0", id: seq++, method: "tools/call", params: { name, arguments: args } }, { sessionId, timeoutMs });
      if (r.payload && r.payload.error) throw new Error(r.payload.error.message || `MCP tools/call ${name} 失败`);
      const content = (r.payload && r.payload.result && r.payload.result.content) || [];
      const text = content.filter((c) => c && c.type === "text").map((c) => c.text).join("\n");
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    },
    async close() {
      try {
        await fetch(url, { method: "DELETE", headers: sessionId ? { "mcp-session-id": sessionId } : {} });
      } catch {
        /* ignore */
      }
    },
  };
}
