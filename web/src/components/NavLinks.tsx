"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string };

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** 顶部导航：当前页加粗、深色，并在下方画一条与页头底边重合的蓝色横线 */
export default function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap gap-x-5 text-sm">
      {items.map((n) => {
        const active = isActive(pathname, n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            prefetch={n.href === "/admin" ? false : undefined}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 py-3 transition-colors ${
              active
                ? "border-blue-600 font-semibold text-zinc-900 dark:border-blue-400 dark:text-zinc-50"
                : "border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-100"
            }`}
          >
            {/* 用一份隐形的加粗文字撑住宽度，选中加粗时不会挤动旁边的菜单 */}
            <span className="grid">
              <span aria-hidden className="invisible col-start-1 row-start-1 font-semibold">
                {n.label}
              </span>
              <span className="col-start-1 row-start-1 text-center">{n.label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
