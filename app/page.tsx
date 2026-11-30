import fs from "node:fs";
import path from "node:path";
import Catalogue from "./Catalogue";

// public/works/ 안에서 "번호 + 아무 이름.확장자" 형식의 파일을 찾아 작품 번호와 연결
// 예: "034 Gleaners.jpg", "34.jpg", "107 Starry Night.webp"
function loadImages(): Record<number, string> {
  const dir = path.join(process.cwd(), "public", "works");
  const map: Record<number, string> = {};
  if (!fs.existsSync(dir)) return map;
  for (const name of fs.readdirSync(dir).sort()) {
    const m = name.match(/^(\d{1,3})(?!\d)/);
    if (!m || !/\.(jpe?g|png|webp|avif)$/i.test(name)) continue;
    const no = Number(m[1]);
    if (no >= 1 && no <= 112 && !map[no]) map[no] = `/works/${encodeURIComponent(name)}`;
  }
  return map;
}

/** 전체 작품 이미지 용량 (설정 > 미리 저장에 표시) */
function totalBytes(images: Record<number, string>) {
  const dir = path.join(process.cwd(), "public", "works");
  return Object.values(images).reduce((sum, src) => {
    try {
      return sum + fs.statSync(path.join(dir, decodeURIComponent(src.replace("/works/", "")))).size;
    } catch {
      return sum;
    }
  }, 0);
}

export default function Page() {
  const images = loadImages();
  return <Catalogue images={images} imageBytes={totalBytes(images)} />;
}
