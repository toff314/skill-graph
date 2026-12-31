const { collectGitlab } = await import("file:///D:/work/skill-graph/server/collect.js");
try {
  const out = await collectGitlab(process.env.GL_TOKEN, "https://git-biz.qianxin-inc.cn");
  console.log("OK | user:", out.user, "| events:", out.events, "| pushes:", out.pushes, "| projects:", JSON.stringify(out.projects), "| commits:", out.commits.length);
} catch (e) {
  console.log("FAIL |", e.message, e.cause ? `${e.cause.code || ""} ${e.cause.message || ""}` : "");
}
