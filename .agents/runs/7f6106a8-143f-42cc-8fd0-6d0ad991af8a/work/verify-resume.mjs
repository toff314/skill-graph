import fs from "node:fs";
const { extractResumeText, extractResumeKeywords } = await import("file:///D:/work/skill-graph/server/resume.js");
const work = process.argv[2];
for (const f of ["sample.pdf", "sample.docx"]) {
  const b64 = fs.readFileSync(`${work}/${f}`).toString("base64");
  const text = extractResumeText(f, b64);
  console.log(f, "->", JSON.stringify(text.trim()), "| keywords:", extractResumeKeywords(text));
}
try { extractResumeText("bad.pdf", Buffer.from("not a pdf").toString("base64")); } catch (e) { console.log("bad.pdf ->", e.message.slice(0, 120)); }
