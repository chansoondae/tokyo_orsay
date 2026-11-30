"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";

/** 첫 방문 3단계 사용법 안내 — 화면을 어둡게 하고 요소 하나씩 밝혀 말풍선으로 설명.
 *  안내하는 동안 목록이 보이도록 내려 두었다가, 끝나면 원래 자리(맨 위 포스터)로 돌아감 */

type Step = { target: string; round?: boolean; pad: number; title: string; body: string };

const STEPS: Step[] = [
  {
    target: "row",
    pad: 4,
    title: "작품을 눌러 보세요",
    body: "도슨트 해설과 작품 정보가 열려요. 아래 ▶를 누르면 해설을 소리로 들려 드리고, 톱니바퀴에서 읽기 속도·이어 듣기·오프라인 저장을 바꿀 수 있어요.",
  },
  {
    target: "toolbar",
    pad: 0,
    title: "작품 찾기",
    body: "작가·작품 이름이나 전시장 번호로 검색하고, ★ 주요작만 골라 보거나 장(챕터) 버튼으로 바로 이동할 수 있어요.",
  },
  {
    target: "map",
    round: true,
    pad: 6,
    title: "층별 안내도",
    body: "지금 어느 층·어느 장인지 평면도로 보여 드려요. 안내도에서 장을 누르면 목록의 그 자리로 이동해요.",
  },
];

type Box = { x: number; y: number; w: number; h: number };

export default function Tour({ start = 0, onDone }: { start?: number; onDone: () => void }) {
  const [i, setI] = useState(Math.min(Math.max(start, 0), STEPS.length - 1));
  const [box, setBox] = useState<Box | null>(null);
  const [anim, setAnim] = useState(false); // 단계 사이 이동할 때만 부드럽게
  const [vw, setVw] = useState(390);
  const [vh, setVh] = useState(844);
  const step = STEPS[i];

  const measure = useCallback(() => {
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    setVw(window.innerWidth);
    setVh(window.innerHeight);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox({ x: r.left - step.pad, y: r.top - step.pad, w: r.width + step.pad * 2, h: r.height + step.pad * 2 });
  }, [step]);

  // 안내 중에는 목록이 보이게 내려 두고 스크롤 잠금. 끝나면 원래 자리로
  useEffect(() => {
    const prevY = window.scrollY;
    const list = document.getElementById("list");
    if (list) window.scrollTo({ top: list.getBoundingClientRect().top + window.scrollY - 8 });
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      window.scrollTo({ top: prevY });
    };
  }, []);

  useLayoutEffect(() => {
    measure();
    const t = setTimeout(measure, 120); // 글꼴·레이아웃이 자리 잡은 뒤 한 번 더
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const last = i === STEPS.length - 1;
  const next = () => {
    if (last) return onDone();
    setAnim(true);
    setI(i + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
      if (e.key === "Enter" || e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // 말풍선 위치: 대상이 화면 아래쪽이면 위에, 위쪽이면 아래에
  const bw = Math.min(330, vw - 32);
  let bubble: React.CSSProperties = { width: bw, left: (vw - bw) / 2, top: vh / 2 - 90 };
  let arrowX = bw / 2;
  let below = true;
  if (box) {
    const cx = box.x + box.w / 2;
    const left = Math.max(16, Math.min(cx - bw / 2, vw - bw - 16));
    arrowX = Math.max(20, Math.min(cx - left, bw - 20));
    below = box.y + box.h / 2 < vh / 2;
    bubble = below ? { width: bw, left, top: box.y + box.h + 14 } : { width: bw, left, bottom: vh - box.y + 14 };
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={step.title} onClick={next}>
      {box ? (
        <div
          className={`tour-hole ${anim ? "anim" : ""}`}
          style={{ left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: step.round ? 999 : 10 }}
        />
      ) : (
        <div className="tour-dim" />
      )}
      <div className={`tour-bubble ${below ? "below" : "above"}`} style={bubble} onClick={(e) => e.stopPropagation()}>
        {box && <span className="tour-arrow" style={{ left: arrowX }} aria-hidden />}
        <div className="tour-step">
          {i + 1} / {STEPS.length}
        </div>
        <h2>{step.title}</h2>
        <p>{step.body}</p>
        <div className="tour-actions">
          <button className="tour-skip" onClick={onDone}>
            건너뛰기
          </button>
          <div className="tour-dots" aria-hidden>
            {STEPS.map((_, k) => (
              <i key={k} data-on={k === i} />
            ))}
          </div>
          <button className="tour-next" onClick={next} autoFocus>
            {last ? "시작하기" : "다음"}
          </button>
        </div>
      </div>
    </div>
  );
}
