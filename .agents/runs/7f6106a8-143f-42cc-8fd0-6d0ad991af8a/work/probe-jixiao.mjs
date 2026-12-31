import fs from "node:fs";
const d = JSON.parse(fs.readFileSync("server/data/db.json", "utf8"));
const token = d.people[0].creds.jixiaoToken;
const base = "https://jixiao.qianxin-inc.cn";
const tryReq = async (label, headers) => {
  const r = await fetch(base + "/api/performance/person/my-review-periods?status=MakingIndicators,Ongoing", { headers }).catch((e) => ({ err: e.message }));
  if (r.err) return console.log(label, "ERR", r.err);
  const t = await r.text();
  console.log(label, r.status, t.slice(0, 200));
};
await tryReq("authorization only:", { authorization: token });
await tryReq("authorization+appid:", { authorization: token, appid: "889ca1b6-803a-4140-b5ab-ebf927f37a5f" });
