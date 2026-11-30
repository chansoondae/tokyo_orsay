import type { Metadata, Viewport } from "next";
import Script from "next/script";
// 글꼴: Noto Sans KR · Noto Serif KR · DM Serif Display를 이 사이트에서 직접 제공 (public/fonts/).
// 빌드할 때 Google Fonts에 접속하지 않아 배포가 글꼴 서버 상태에 좌우되지 않고, 오프라인 캐시에도 담김.
// 글꼴 이름은 globals.css의 --font-sans · --font-serif · --font-display와 같음. 바꾸려면 scripts/fetch-fonts.mjs
import "./fonts.css";
import "./globals.css";

// 공유 미리보기(og:image)는 절대 주소가 필요합니다. 배포 도메인을 NEXT_PUBLIC_SITE_URL 환경변수로 지정하세요.
// 예) NEXT_PUBLIC_SITE_URL=https://orsay.artfrnd.com npm run build
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: "오르세 미술관전 · 지금을 사는 기쁨 · 작품 목록",
  description:
    "도쿄도 미술관 개관 100주년 기념 「오르세 미술관 소장 — 지금을 사는 기쁨: 그럼에도 하루하루는 사랑스럽다」(2026.11.14–2027.3.28) 출품작 112점 한국어 작품 목록과 도슨트 해설",
  openGraph: {
    title: "오르세 미술관전 — 지금을 사는 기쁨 · 한국어 작품 목록",
    description: "그럼에도 하루하루는 사랑스럽다 — 도쿄도 미술관",
    images: ["/img/poster.jpg"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ef9e9d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body>
        {/* 화면 모드를 그리기 전에 적용 (어두운 모드에서 흰 화면이 번쩍이지 않도록). 값은 작품 시트의 설정에서 저장.
            ‘기기 설정’이면 기기의 밝게/어둡게가 바뀔 때 따라감 */}
        <Script id="theme" strategy="beforeInteractive">
          {`(function(){try{var d=document.documentElement,m=matchMedia('(prefers-color-scheme: dark)'),a=function(){var t=localStorage.getItem('docent-theme')||'system';d.dataset.theme=(t==='dark'||(t==='system'&&m.matches))?'dark':'light';};a();window.__applyTheme=a;if(m.addEventListener)m.addEventListener('change',a);}catch(e){}})();`}
        </Script>
        {children}
        {/* 오프라인 캐시(public/sw.js) — 개발 중(localhost)에는 꺼 둠. 시험하려면 주소에 ?sw=1 */}
        <Script id="sw" strategy="afterInteractive">
          {`if('serviceWorker' in navigator&&(!/^(localhost|127\\.0\\.0\\.1)$/.test(location.hostname)||/[?&]sw=1/.test(location.search))){var r=function(){navigator.serviceWorker.register('/sw.js').catch(function(){});};if(document.readyState==='complete')r();else window.addEventListener('load',r);}`}
        </Script>
      </body>
    </html>
  );
}
