/** 站点图标：蓝色圆角方块里一条上升的数据线，末端圆点表示最新读数。与 src/app/icon.svg 保持一致 */
export default function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="8" className="fill-blue-600 dark:fill-blue-500" />
      <path d="M7 24.5h18" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M7 19.5l4.5-4.5 4 3 5.5-7.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24.5" cy="9" r="2.8" fill="#fff" />
    </svg>
  );
}
