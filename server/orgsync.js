/**
 * 从工时系统同步组织架构树：`get_project_list_v2` 返回的项目带 `department` 字段（"产研中心 > 产研BG > 云与大数据安全BU > ..."），
 * 按 ">" 拆层级，按「同级同名」去重，缺的节点补进 `store.data.orgs`（已有节点/负责人不动）。
 */
import { openMcp } from "./mcp.js";

/** 把部门路径数组并进组织树，返回新增节点数 */
export function applyDepartmentsToOrgs(d, deptPaths) {
  if (!Array.isArray(d.orgs)) d.orgs = [];
  let added = 0;
  for (const raw of deptPaths || []) {
    const parts = String(raw || "")
      .split(">")
      .map((s) => s.trim())
      .filter(Boolean);
    let parentId = null;
    for (const part of parts) {
      let node = d.orgs.find((o) => o.name === part && (o.parentId || null) === parentId);
      if (!node) {
        let n = d.orgs.length + 1;
        while (d.orgs.some((o) => o.id === `ORG${n}`)) n++;
        const siblings = d.orgs.filter((o) => (o.parentId || null) === parentId);
        node = { id: `ORG${n}`, name: part, parentId, leaderId: null, order: siblings.length + 1 };
        d.orgs.push(node);
        added++;
      }
      parentId = node.id;
    }
  }
  return added;
}

/** 从工时 MCP 拉项目 → 收集 department 路径（去重） */
export async function fetchTengyunDepartments(mcpUrl, { pages = 3, pageSize = 100 } = {}) {
  const mcp = await openMcp(mcpUrl);
  const depts = new Set();
  try {
    for (let page = 1; page <= pages; page++) {
      const r = await mcp.callTool("get_project_list_v2", { filter: "all", sort: "desc", page, pageSize });
      const list = (r && r.projects) || [];
      for (const it of list) if (it && it.department) depts.add(String(it.department));
      if (list.length < pageSize) break;
    }
  } finally {
    await mcp.close();
  }
  return [...depts];
}
