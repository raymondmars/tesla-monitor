import "server-only";
import { Pool, types } from "pg";
import { connection } from "next/server";

// numeric → number，date → 'YYYY-MM-DD' 字符串（避免时区把日期挪一天）
types.setTypeParser(types.builtins.NUMERIC, (v) => Number(v));
types.setTypeParser(types.builtins.DATE, (v) => v);

const globalForPool = globalThis as unknown as { __tmonPool?: Pool };

function pool(): Pool {
  if (!globalForPool.__tmonPool) {
    if (!process.env.DATABASE_URL) throw new Error("缺少 DATABASE_URL（见仓库根目录 .env）");
    globalForPool.__tmonPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  }
  return globalForPool.__tmonPool;
}

/** 每次请求实时查询（页面需包在 <Suspense> 里）。 */
export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await connection();
  const res = await pool().query(text, params);
  return res.rows as T[];
}

/** 在 Server Action 里用：不调用 connection()。 */
export async function exec(text: string, params: unknown[] = []) {
  return pool().query(text, params);
}

export async function withTx<T>(fn: (q: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    const out = await fn((text, params = []) => client.query(text, params));
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}
