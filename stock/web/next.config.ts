import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 서버가 실행 중에 지침 문서를 읽으므로 배포 묶음에 포함시킨다
  outputFileTracingIncludes: { "/**": ["./STRATEGY.md"] },
};

export default nextConfig;
