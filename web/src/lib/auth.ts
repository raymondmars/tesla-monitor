/**
 * 后台登录：输入 .env 里的 ADMIN_TOKEN，成功后写入 httpOnly cookie。
 * cookie 里存的是 ADMIN_TOKEN 的 SHA-256 摘要，不是口令本身；改 ADMIN_TOKEN 即让所有登录失效。
 */
export const SESSION_COOKIE = "tmon_admin";

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function expectedSession(): Promise<string | null> {
  const token = process.env.ADMIN_TOKEN;
  return token ? sha256Hex(`tmon-admin:${token}`) : null;
}

export async function isValidSession(value: string | undefined): Promise<boolean> {
  const expected = await expectedSession();
  return !!expected && !!value && safeEqual(value, expected);
}

export function isValidToken(input: string): boolean {
  const token = process.env.ADMIN_TOKEN;
  return !!token && safeEqual(input, token);
}
