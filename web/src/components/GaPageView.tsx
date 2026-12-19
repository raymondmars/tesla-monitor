"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * 站内切页时补发 page_view。
 * Next.js 的客户端导航不会触发 GA4「根据浏览历史事件统计页面变化」，实测点菜单和后退都不会产生新的浏览记录，
 * 所以在路径变化时手动上报。首次加载由 gtag('config') 自己上报，这里跳过，避免重复。
 */
export default function GaPageView() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.gtag?.("event", "page_view", {
      page_location: window.location.href,
      page_path: pathname,
      page_title: document.title,
    });
  }, [pathname]);
  return null;
}
