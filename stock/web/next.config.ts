import type { NextConfig } from "next";
import pkg from "./package.json";

const nextConfig: NextConfig = {
  // 서버가 실행 중에 지침 문서를 읽으므로 배포 묶음에 포함시킨다
  outputFileTracingIncludes: { "/**": ["./STRATEGY.md"] },
  // 빌드할 때 박아 둔다. 열려 있는 화면의 값과 서버 값이 다르면 새 버전이 배포된 것이다
  env: { NEXT_PUBLIC_VERSION: pkg.version, NEXT_PUBLIC_BUILD: process.env.NEXT_PUBLIC_BUILD ?? new Date().toISOString() },
};

export default nextConfig;
