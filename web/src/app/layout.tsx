import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import GitHubLink from "@/components/GitHubLink";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import Logo from "@/components/Logo";
import NavLinks from "@/components/NavLinks";
import { DISCLAIMER, REPO_URL } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  title: "特斯拉产品表现监控",
  description: "汽车销量、Robotaxi、Cybercab、FSD 的持续追踪（非官方）",
};

// 除总览外按重要程度排序：业绩基本面 → 估值核心（自动驾驶）→ 销量 → 目标兑现 → 风险；最后是说明和后台
const NAV = [
  { href: "/", label: "总览" },
  { href: "/financials", label: "财务" },
  { href: "/robotaxi", label: "Robotaxi / Cybercab" },
  { href: "/fsd", label: "FSD" },
  { href: "/registrations", label: "各国登记" },
  { href: "/goals", label: "目标与承诺" },
  { href: "/recalls", label: "召回与调查" },
  { href: "/sources", label: "数据说明" },
  { href: "/admin", label: "后台" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
        <header className="border-b border-zinc-200 bg-white/80 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
          <div className="mx-auto flex max-w-6xl items-center gap-6 px-4">
            <Link href="/" className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <Logo size={24} />
              <span>
                Tesla <span className="font-normal text-zinc-500 dark:text-zinc-400">Monitor</span>
              </span>
            </Link>
            <NavLinks items={NAV} />
            <GitHubLink />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-zinc-200 py-5 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <div className="mx-auto max-w-6xl space-y-1.5 px-4 text-center">
            <p>
              <span className="font-medium text-zinc-600 dark:text-zinc-300">免责声明：</span>
              {DISCLAIMER}
            </p>
            <p>
              非官方项目，与 Tesla, Inc. 无关联。开源地址：
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline dark:text-blue-400">
                github.com/raymondmars/tesla-monitor
              </a>
              （MIT 许可证）
            </p>
          </div>
        </footer>
        <Suspense fallback={null}>
          <GoogleAnalytics />
        </Suspense>
      </body>
    </html>
  );
}
