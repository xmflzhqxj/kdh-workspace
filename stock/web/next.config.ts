import type { NextConfig } from "next";
import pkg from "./package.json";

// 설정 파일은 빌드 중 여러 번 읽히므로, 처음 정한 값을 환경에 남겨 화면과 서버가 같은 값을 갖게 한다
process.env.NEXT_PUBLIC_BUILD ||= new Date().toISOString();

const nextConfig: NextConfig = {
  // 서버가 실행 중에 지침 문서를 읽으므로 배포 묶음에 포함시킨다
  outputFileTracingIncludes: { "/**": ["./STRATEGY.md"] },
  // 빌드할 때 박아 둔다. 열려 있는 화면의 값과 서버 값이 다르면 새 버전이 배포된 것이다
  env: { NEXT_PUBLIC_VERSION: pkg.version, NEXT_PUBLIC_BUILD: process.env.NEXT_PUBLIC_BUILD },
};

export default nextConfig;
