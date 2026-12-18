import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker 镜像只打包运行所需的文件（.next/standalone），见 web/Dockerfile
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
