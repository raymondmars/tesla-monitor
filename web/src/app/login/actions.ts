"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { expectedSession, isValidToken, SESSION_COOKIE } from "@/lib/auth";

export async function login(_: string | null, fd: FormData): Promise<string | null> {
  const token = String(fd.get("token") ?? "");
  if (!process.env.ADMIN_TOKEN) return "服务器没有配置 ADMIN_TOKEN";
  if (!isValidToken(token)) return "口令不正确";
  (await cookies()).set(SESSION_COOKIE, (await expectedSession())!, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIE !== "1",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect("/admin");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
