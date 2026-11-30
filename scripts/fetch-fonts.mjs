// 글꼴을 Google Fonts에서 받아 이 사이트에 직접 넣기 (빌드할 때 Google에 접속하지 않도록)
//
//   node scripts/fetch-fonts.mjs
//
// Google Fonts가 주는 것과 같은 unicode-range 분할(한글은 굵기마다 약 100조각)을 그대로 받아
// public/fonts/<글꼴>/ 에 저장하고, 같은 구조의 @font-face 목록을 app/fonts.css 로 만듭니다.
// 브라우저는 화면에 쓰인 글자가 든 조각만 내려받으므로 Google Fonts를 쓸 때와 용량이 같습니다.
// 글꼴·굵기를 바꾸려면 아래 FAMILIES를 고친 뒤 다시 실행하세요. (글꼴 라이선스: SIL Open Font License)
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
// 최신 크롬으로 요청해야 woff2 + unicode-range 분할 CSS를 줌
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const FAMILIES = [
  ["noto-sans-kr", "Noto+Sans+KR:wght@400;500;700"],
  ["noto-serif-kr", "Noto+Serif+KR:wght@400;600;900"],
  ["dm-serif-display", "DM+Serif+Display:ital@0;1"],
];

const get = async (url, as) => {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA } });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return as === "text" ? r.text() : Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i === 2) throw e;
    }
  }
};

let css = `/* 로컬 글꼴 — scripts/fetch-fonts.mjs 가 Google Fonts에서 받아 만든 파일입니다. 직접 고치지 마세요.
   Google과 같은 unicode-range 분할이라 화면에 쓰인 글자가 든 조각만 내려받습니다. (SIL Open Font License) */\n`;
const jobs = [];
for (const [slug, q] of FAMILIES) {
  const src = await get(`https://fonts.googleapis.com/css2?family=${q}&display=swap`, "text");
  const dir = path.join(ROOT, "public", "fonts", slug);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const count = {};
  for (const block of src.match(/@font-face\s*{[^}]*}/g) ?? []) {
    const url = block.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/)?.[1];
    if (!url) continue;
    const w = block.match(/font-weight:\s*(\d+)/)[1];
    const st = block.match(/font-style:\s*(\w+)/)[1] === "italic" ? "i" : "n";
    const key = `${w}${st}`;
    count[key] = (count[key] ?? 0) + 1;
    const local = `/fonts/${slug}/${key}-${String(count[key]).padStart(3, "0")}.woff2`;
    jobs.push([url, path.join(ROOT, "public", local)]);
    css += block.replace(url, local) + "\n";
  }
}

// 8개씩 나눠 받기
let bytes = 0;
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      const data = await get(j[0]);
      fs.writeFileSync(j[1], data);
      bytes += data.length;
    }
  }),
);
fs.writeFileSync(path.join(ROOT, "app", "fonts.css"), css);
console.log(`글꼴 조각 ${jobs.length}개, 모두 ${(bytes / 1024 / 1024).toFixed(1)}MB`);
for (const [slug] of FAMILIES) {
  const dir = path.join(ROOT, "public", "fonts", slug);
  const files = fs.readdirSync(dir);
  const size = files.reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0);
  console.log(`  ${slug}: ${files.length}개, ${(size / 1024 / 1024).toFixed(1)}MB`);
}
