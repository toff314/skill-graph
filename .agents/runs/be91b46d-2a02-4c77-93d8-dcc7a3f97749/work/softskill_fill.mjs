// 补 14 项 O*NET 软技能（Essential Skills 2.A + Transferable Skills 2.B，6 个 SOC 中 Importance>=3.5 的并集，去掉已对齐 3 项与 Programming）
// 写 d.categories + d.skills + 14 条 skill.create 审计；锚点（40 条）随后走 /api/onet/anchors/confirm
import fs from "node:fs";

const dbPath = "D:/work/skill-graph/server/data/db.json";
const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
if (db.categories.includes("软技能")) throw new Error("已经补过了：categories 里已有 软技能");

db.categories.push("软技能");

const SOCS = ["sec", "qa", "frontend", "backend", "ops", "pm"];
const SOFT = [
  {
    el: "Critical Thinking",
    name: "批判性思维",
    def: "用逻辑与推理分析备选方案、结论或方法的优劣，识别问题本质",
    socs: SOCS,
    levels: [
      "了解批判性思维的基本方法，能在指导下对方案提出质疑与验证",
      "能独立思考，对日常工作产出给出有依据的判断",
      "能在复杂问题中权衡多个方案的优势与风险并给出结论",
      "能主导技术评审与复盘，建立团队的分析与论证标准",
      "在分析方法与决策机制上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Reading Comprehension",
    name: "阅读理解",
    def: "理解工作相关文档（规范、需求、源码说明、论文）中的书面信息",
    socs: SOCS,
    levels: [
      "能读懂岗位相关的技术文档与需求说明",
      "能独立阅读并提炼中英文技术资料的关键信息",
      "能快速理解复杂规范、源码或论文并转化为可执行方案",
      "能主导文档规范建设，帮助他人提升阅读与理解效率",
      "在专业资料解读与知识沉淀上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Active Listening",
    name: "积极倾听",
    def: "专注听取他人表达，理解对方要点并适时提问",
    socs: ["sec", "qa", "frontend", "ops", "pm"],
    levels: [
      "能在沟通中完整听取他人意见并复述要点",
      "能独立完成需求沟通与会议记录，准确理解对方意图",
      "能在冲突或复杂场景中识别对方真实诉求并推动共识",
      "能主持关键评审与访谈，建立团队沟通机制",
      "在跨团队沟通与倾听文化上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Writing",
    name: "书面表达",
    def: "按受众需要清晰撰写文档、报告与说明",
    socs: ["sec", "qa", "pm"],
    levels: [
      "能按要求撰写清晰的工作记录与说明",
      "能独立完成规范的技术文档或方案文档",
      "能撰写高质量的设计文档与复盘报告，统一团队文档风格",
      "能主导文档体系建设，审定关键文档",
      "在行业标准或出版物中形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Speaking",
    name: "口头表达",
    def: "向他人清晰传达信息（汇报、评审、宣讲）",
    socs: ["sec", "qa", "pm"],
    levels: [
      "能清晰表达工作中的问题与进展",
      "能在会议或评审中独立完成汇报与说明",
      "能面向复杂受众做有说服力的方案宣讲与答辩",
      "能主导重要对外沟通与培训，带教他人表达",
      "在技术传播与行业交流中形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Complex Problem Solving",
    name: "复杂问题解决",
    def: "识别复杂问题，收集相关信息，评估备选方案并落地",
    socs: ["sec", "frontend", "ops"],
    levels: [
      "能在指导下拆解并定位常见问题",
      "能独立分析并解决工作中的复杂问题",
      "能主导跨模块或跨团队复杂问题的排查与解决",
      "能主导重大疑难问题攻关并沉淀方法论",
      "在公司 / 行业层面引领复杂问题的解决范式",
    ],
  },
  {
    el: "Judgment and Decision Making",
    name: "判断与决策",
    def: "权衡备选行动的代价与收益，选择最合适的方案",
    socs: ["backend", "ops", "pm"],
    levels: [
      "能在明确规则下做出日常判断",
      "能独立权衡方案并做出合理的日常决策",
      "能在信息不全时对重要技术或方案选择做出判断并承担结果",
      "能主导重大技术决策与取舍，平衡成本与收益",
      "在公司 / 行业层面参与关键决策并形成影响力",
    ],
  },
  {
    el: "Monitoring",
    name: "监控与评估",
    def: "监控并评估自己、他人或组织的绩效，以改进或纠偏",
    socs: ["qa", "ops", "pm"],
    levels: [
      "能跟踪自己的任务进度并在指导下纠偏",
      "能独立设定并跟踪工作目标，及时发现偏差",
      "能评估团队或项目的执行情况并提出改进措施",
      "能主导团队绩效目标与评估机制建设",
      "在组织绩效与监控机制上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Active Learning",
    name: "主动学习",
    def: "理解新信息对当前与未来问题解决和决策的影响",
    socs: ["frontend", "backend"],
    levels: [
      "能主动学习岗位所需的新知识并在指导下应用",
      "能独立学习新技术或新工具并应用到工作中",
      "能快速学习新领域并带动团队分享与应用",
      "能主导新技术引入与方法沉淀",
      "在学习型组织与行业知识传播中形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Systems Evaluation",
    name: "系统评估",
    def: "识别系统性能的指标，并判断为达成目标所需的改进动作",
    socs: ["ops", "pm"],
    levels: [
      "了解系统评估的基本概念，能在指导下采集指标",
      "能独立评估模块性能并识别改进点",
      "能设计指标体系并评估复杂系统的性能与改进方案",
      "能主导系统级评估与优化体系建设",
      "在系统评估与指标体系上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Coordination",
    name: "协调协作",
    def: "根据他人的行动调整自己的行动，推动协同",
    socs: ["pm"],
    levels: [
      "能在指导下配合团队完成任务",
      "能独立与上下游协作，对齐目标与节奏",
      "能协调跨团队资源与冲突，推动复杂任务落地",
      "能主导跨团队协作机制建设与带教",
      "在组织协同与跨团队合作上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Time Management",
    name: "时间管理",
    def: "管理自己和他人的时间，合理安排优先级",
    socs: ["pm"],
    levels: [
      "能按计划完成分配的任务",
      "能独立规划个人任务优先级并按期交付",
      "能在多任务并行时统筹自己与团队的时间与资源",
      "能主导团队排期与资源协调机制",
      "在组织级排期与效能管理上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Operations Analysis",
    name: "运营分析",
    def: "分析业务与产品需求，以形成设计方案",
    socs: ["frontend"],
    levels: [
      "能理解业务流程与需求，在指导下参与分析",
      "能独立完成业务流程或需求分析并输出结论",
      "能主导复杂业务场景的运营分析并提出设计方案",
      "能主导运营分析体系与流程优化",
      "在运营分析与流程设计上形成公司 / 行业级影响力",
    ],
  },
  {
    el: "Operations Monitoring",
    name: "运行监控",
    def: "观察仪表、指标等指示，确认系统或设备运行正常",
    socs: ["ops"],
    levels: [
      "了解运行监控的基本指标与手段，能在指导下值守",
      "能独立配置监控与告警，及时发现异常",
      "能设计监控指标体系并定位复杂运行问题",
      "能主导可观测性体系与应急机制建设",
      "在运行监控与可观测性上形成公司 / 行业级影响力",
    ],
  },
];

let n = db.skills.length + 1;
const nextId = () => {
  let id;
  do {
    id = `SK${String(n).padStart(2, "0")}`;
    n++;
  } while (db.skills.some((s) => s.id === id));
  return id;
};

const now = new Date().toISOString();
const at = "2026-12-31";
const map = [];
for (const it of SOFT) {
  const id = nextId();
  db.skills.push({
    id,
    name: it.name,
    cat: "软技能",
    def: it.def,
    src: ["O*NET"],
    verified: true,
    aliases: [it.el],
    levels: it.levels,
    verifiedAt: at,
    standardizedBy: "onet",
    standardizedAt: at,
  });
  db.audits.unshift({
    id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: now,
    actor: "admin",
    action: "skill.create",
    target: id,
    detail: it.name,
  });
  map.push({ id, name: it.name, el: it.el, socs: it.socs });
}
if (db.audits.length > 300) db.audits.length = 300;

fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
console.log("新增类目 软技能；新增技能", map.length);
for (const m of map) console.log(" ", m.id, m.name, "<-", m.el, m.socs.join(","));
fs.writeFileSync(new URL("./softskill_map.json", import.meta.url), JSON.stringify(map, null, 1));
