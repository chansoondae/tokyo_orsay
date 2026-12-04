import type { Metadata, Viewport } from "next";

// 이 페이지는 https://artdocent.co.kr/orsay-2026 로 옮겼습니다.
// 정적 내보내기(output: "export")라 서버 리디렉션 대신 meta refresh + location.replace로 이동시킵니다.
import { TARGET } from "./redirect";

export const metadata: Metadata = {
  title: "오르세 미술관전 · 지금을 사는 기쁨 — 페이지를 옮겼습니다",
  robots: { index: false },
  alternates: { canonical: TARGET },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <meta httpEquiv="refresh" content={`0; url=${TARGET}`} />
        <script dangerouslySetInnerHTML={{ __html: `location.replace(${JSON.stringify(TARGET)});` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
