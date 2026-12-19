import Script from "next/script";
import GaPageView from "@/components/GaPageView";
import { connection } from "next/server";

/**
 * Google Analytics（GA4）。衡量 ID 在运行时从环境变量 GA_MEASUREMENT_ID 读取，不写进代码，也不在构建时固化：
 * 同一个镜像不设这个变量就不加载任何统计脚本。
 * connection() 让这里在请求时渲染（否则会在 next build 时预渲染，读到的是构建环境的值）；
 * 在 layout 里要放进 <Suspense>，不影响页面其他部分的静态外壳。
 */
export default async function GoogleAnalytics() {
  await connection();
  const id = process.env.GA_MEASUREMENT_ID?.trim();
  // 只接受 GA4 格式，防止把任意内容拼进脚本
  if (!id || !/^G-[A-Z0-9]{4,20}$/.test(id)) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" />
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');`}
      </Script>
      <GaPageView />
    </>
  );
}
