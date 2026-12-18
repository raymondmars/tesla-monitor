import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="mx-auto mt-16 max-w-sm rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <h1 className="text-lg font-semibold">后台登录</h1>
      <p className="mt-1 text-sm text-zinc-500">口令是仓库根目录 .env 里的 ADMIN_TOKEN。</p>
      <LoginForm />
    </div>
  );
}
