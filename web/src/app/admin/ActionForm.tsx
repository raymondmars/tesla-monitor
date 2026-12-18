"use client";

import { startTransition, useActionState, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "./actions";

export const input =
  "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950";
export const label = "flex flex-col gap-1 text-xs text-zinc-500";

export function ActionForm({
  action,
  children,
  submit = "保存",
  compact = false,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  children: ReactNode;
  submit?: string;
  compact?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  // 页面可交互后拦截提交、手动调用 action：直接用 <form action> 时 React 会在每次提交后清空表单，
  // 校验失败时输入就丢了。保留 action 属性是为了页面还没加载完时提交也走 POST，而不是把字段拼进 URL。
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  };
  return (
    <form action={formAction} onSubmit={onSubmit} className={compact ? "inline-flex items-center gap-2" : "space-y-3"}>
      {children}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className={
            compact
              ? "rounded px-2 py-0.5 text-xs text-zinc-600 ring-1 ring-zinc-300 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800"
              : "rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          }
        >
          {pending ? "提交中…" : submit}
        </button>
        {state && (
          <span role="status" className={`text-xs ${state.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}
