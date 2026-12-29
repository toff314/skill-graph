/**
 * 最小账号/会话：scrypt 密码 hash + 随机 token 会话（存 store.data.sessions）。
 * 演示环境用本地账号；生产可换成公司 SSO（把 req.account 换成会话用户即可）。
 */
import crypto from "node:crypto";

export function hashPassword(password, salt = crypto.randomBytes(8).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, 32).toString("hex");
  return { salt, hash };
}

export function verifyPassword(password, salt, hash) {
  try {
    const h = crypto.scryptSync(String(password), salt || "", 32);
    const b = Buffer.from(hash || "", "hex");
    return h.length === b.length && crypto.timingSafeEqual(h, b);
  } catch {
    return false;
  }
}

export function newToken() {
  return crypto.randomBytes(24).toString("hex");
}

/** 对外暴露的用户信息（不包含 salt/hash） */
export function publicUser(u) {
  return u ? { id: u.id, username: u.username, role: u.role, personId: u.personId || null } : null;
}
