"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { chapterOf, type Work } from "./data";
import { browserName, type BrowserEnv } from "./OpenInBrowser";
import { forSpeech, sentences, useSpeech, type Seg, type VoiceInfo } from "./useSpeech";

const pad = (n: number) => String(n).padStart(2, "0");

const RATES = [0.8, 1, 1.2, 1.4];
type FontSize = "m" | "l" | "xl";
type Theme = "system" | "light" | "dark";
/* 화면 모드 키(docent-theme)는 app/layout.tsx의 그리기 전 스크립트도 읽음 */
const KEY = { rate: "docent-rate", auto: "docent-auto", font: "docent-font", theme: "docent-theme" };

/** 저장된 화면 모드를 <html data-theme>에 적용 (layout.tsx 스크립트가 만든 함수, 없으면 직접) */
function applyTheme(t: Theme) {
  const w = window as Window & { __applyTheme?: () => void };
  if (w.__applyTheme) return w.__applyTheme();
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

function load<T>(key: string, ok: (v: string) => T | undefined, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    const r = v == null ? undefined : ok(v);
    return r === undefined ? fallback : r;
  } catch {
    return fallback;
  }
}
function save(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {}
}

function segmentsOf(w: Work): Seg[] {
  const segs: Seg[] = [{ key: "title", text: forSpeech(`${w.no}번. ${w.artistKo}, ${w.titleKo}.`) }];
  w.docent.script.forEach((p, i) => sentences(forSpeech(p)).forEach((s) => segs.push({ key: `s${i}`, text: s })));
  segs.push({ key: "lookhead", text: "이렇게 보세요." });
  w.docent.look.forEach((l, i) => sentences(forSpeech(l)).forEach((s) => segs.push({ key: `l${i}`, text: s })));
  return segs;
}

type Props = {
  work: Work;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** 다음 작품 번호 (도크 이름표용) */
  prevNo?: number;
  nextNo?: number;
  /** 음성이 안 되는 브라우저에서 재생을 눌렀을 때 */
  onNoSpeech: () => void;
  offline: Offline;
};

/** 설정 > 오프라인 저장에 필요한 것: 작품 이미지 주소·전체 용량, 기능이 모자란 브라우저면 그 정보 */
type Offline = { urls: string[]; bytes: number; env: BrowserEnv | null; onBrowser: () => void };

export default function WorkSheet({ work: w, onClose, onPrev, onNext, prevNo, nextNo, onNoSpeech, offline }: Props) {
  const ch = chapterOf(w.no);
  const panelRef = useRef<HTMLDivElement>(null);
  const touchX = useRef<number | null>(null);
  const dims = w.size.split("×").length;

  /* ── 듣기 설정 (기기에 기억) ── */
  const [rate, setRate] = useState(1);
  const [autoNext, setAutoNext] = useState(false);
  const [font, setFont] = useState<FontSize>("m");
  const [theme, setTheme] = useState<Theme>("system");
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    setRate(load(KEY.rate, (v) => (RATES.includes(Number(v)) ? Number(v) : undefined), 1));
    setAutoNext(load(KEY.auto, (v) => v === "1", false) === true);
    setFont(load(KEY.font, (v) => (v === "l" || v === "xl" ? (v as FontSize) : undefined), "m" as FontSize));
    setTheme(load(KEY.theme, (v) => (v === "light" || v === "dark" ? (v as Theme) : undefined), "system" as Theme));
  }, []);

  /* ── 음성 도슨트 ── */
  const pendingPlay = useRef(false);
  const speech = useSpeech(() => {
    if (autoNext && onNext) {
      pendingPlay.current = true;
      onNext();
    }
  });
  const togglePlay = () => {
    if (!speech.supported) return onNoSpeech();
    if (speech.speaking) speech.stop();
    else speech.play(segmentsOf(w), rate);
  };
  const changeRate = (r: number) => {
    if (r === rate) return;
    setRate(r);
    save(KEY.rate, String(r));
    if (speech.speaking) speech.resume(r); // 재생 중이면 지금 문장부터 새 속도로
  };

  /* 작품이 바뀌면: 맨 위로, (이어 듣기면) 자동 재생, 아니면 정지 */
  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0 });
    panelRef.current?.focus({ preventScroll: true });
    setCompact(false);
    setHead("top");
    if (pendingPlay.current) {
      pendingPlay.current = false;
      const id = setTimeout(() => speech.play(segmentsOf(w), rate), 400);
      return () => clearTimeout(id);
    }
    speech.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w.no]);

  // 읽고 있는 문단을 화면 가운데로
  useEffect(() => {
    if (!speech.active || speech.active === "title") return;
    panelRef.current?.querySelector(`[data-seg="${speech.active}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [speech.active]);

  /* 아래 도크 줄이기: 아래로 읽어 내려가면 줄고, 위로 올리거나 맨 위·맨 아래에 닿으면 펼침 */
  const [compact, setCompact] = useState(false);
  const lastY = useRef(0);
  /* 위 머리: 맨 위면 장 이름, 조금 내리면 아래 괘선, 큰 제목이 머리 밑으로 사라지면 작은 제목으로 바뀜 */
  const [head, setHead] = useState<"top" | "scrolled" | "titled">("top");
  const headRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const onPanelScroll = useCallback(() => {
    const el = panelRef.current;
    if (!el) return;
    const y = el.scrollTop;
    const t = titleRef.current;
    const hh = headRef.current?.offsetHeight ?? 56;
    setHead(t && y + hh > t.offsetTop + t.offsetHeight ? "titled" : y > 4 ? "scrolled" : "top");
    const atBottom = el.clientHeight + y >= el.scrollHeight - 60;
    if (y < 60 || atBottom) setCompact(false);
    else if (y > lastY.current + 8) setCompact(true);
    else if (y < lastY.current - 8) setCompact(false);
    if (Math.abs(y - lastY.current) > 8) lastY.current = y;
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpen) {
        if (e.key === "Escape") setSettingsOpen(false);
        return;
      }
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onPrev?.();
      if (e.key === "ArrowRight") onNext?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, onPrev, onNext, settingsOpen]);

  const custom = rate !== 1 || autoNext || font !== "m" || theme !== "system";

  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label={`${w.no}번 ${w.titleKo}`}>
      <div className="sheet-backdrop" onClick={onClose} />
      <div
        className="sheet"
        ref={panelRef}
        tabIndex={-1}
        data-font={font}
        data-compact={compact}
        onScroll={onPanelScroll}
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current == null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (dx > 70) onPrev?.();
          if (dx < -70) onNext?.();
        }}
      >
        {/* 스크롤해도 맨 위에 붙어 있는 머리 */}
        <div className="sheet-top" ref={headRef} data-state={head}>
          <div className="sheet-grip" aria-hidden />
          <div className="sheet-head">
            <div className="sheet-head-text">
              <span className="sheet-crumb" aria-hidden={head === "titled" || undefined}>
                <b className={`floor f-${ch.floor}`}>{ch.floor}</b>
                <span>
                  {ch.labelKo} · {ch.ko}
                </span>
              </span>
              <span className="sheet-mini" aria-hidden={head !== "titled" || undefined}>
                <em>{pad(w.no)}</em>
                <b>{w.titleKo}</b>
                <small>{w.artistKo}</small>
                {speech.speaking && <i className="sheet-mini-live" aria-label="재생 중" />}
              </span>
            </div>
            <button className="sheet-close" onClick={onClose} aria-label="닫기">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <ArtImage w={w} />

        <div className="sheet-no">
          <span>No.</span>
          {pad(w.no)}
          {w.highlight && <span className="sheet-hl">★ 주요작</span>}
        </div>
        <h2 className="sheet-title" ref={titleRef}>{w.titleKo}</h2>
        <p className="sheet-title-en">{w.title}</p>
        <p className="sheet-title-ja" lang="ja">
          {w.titleJa}
        </p>

        <p className="sheet-artist">
          {w.artistKo}
          <span>
            {w.artist}
            {w.life && ` · ${w.life}`}
          </span>
        </p>

        <section className={`docent ${w.highlight ? "hl" : ""} ${speech.speaking ? "reading" : ""}`} aria-label="도슨트 해설">
          <div className="docent-head">
            <h3>도슨트</h3>
            {speech.speaking ? (
              <span className="docent-pos" aria-live="polite">
                <i aria-hidden />
                {speech.pos} / {speech.total}
              </span>
            ) : (
              <span className="docent-hint">아래 ▶ 버튼으로 들을 수 있어요</span>
            )}
          </div>
          {w.docent.script.map((p, i) => (
            <p key={i} data-seg={`s${i}`} className={speech.active === `s${i}` ? "speaking" : undefined}>
              {p}
            </p>
          ))}
          <div className="look">
            <h4 className={speech.active === "lookhead" ? "speaking" : undefined}>이렇게 보세요</h4>
            <ul>
              {w.docent.look.map((l, i) => (
                <li key={i} data-seg={`l${i}`} className={speech.active === `l${i}` ? "speaking" : undefined}>
                  {l}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <dl className="sheet-facts">
          <div>
            <dt>제작연도</dt>
            <dd>{w.year}</dd>
          </div>
          <div>
            <dt>기법·재료</dt>
            <dd>
              {w.mediumKo}
              <small>{w.medium}</small>
            </dd>
          </div>
          <div>
            <dt>크기</dt>
            <dd>
              {w.size} cm
              <small>
                {dims === 3 ? "높이 × 너비 × 깊이" : w.object ? "높이 × 너비" : "세로 × 가로"}
                {w.sizeNote && ` · ${w.sizeNote}`}
              </small>
            </dd>
          </div>
        </dl>

        <SizeCompare size={w.size} object={w.object} />

        {/* ───── 도크 (이전 · 재생 · 다음) + 설정 버튼 — 시트 안 아래에 붙어 있음 ───── */}
        <div className="dock-wrap">
          <button
            className="fab-set"
            onClick={() => setSettingsOpen(true)}
            tabIndex={compact ? -1 : 0}
            aria-hidden={compact || undefined}
            aria-label="듣기 설정"
            aria-haspopup="dialog"
            data-custom={custom}
          >
            <GearIcon />
          </button>
          <nav className="dock" aria-label="음성 도슨트">
            <button className="dock-side" onClick={onPrev} disabled={!onPrev} aria-label={prevNo ? `이전 작품 ${pad(prevNo)}` : "이전 작품"}>
              <span className="ds-btn">
                <SkipIcon dir="prev" />
              </span>
              <span className="ds-lbl">
                이전 {prevNo != null && <em>{pad(prevNo)}</em>}
              </span>
            </button>
            <button
              className={`dock-play ${speech.speaking ? "on" : ""}`}
              onClick={togglePlay}
              data-unsupported={speech.supported === false || undefined}
              aria-pressed={speech.speaking}
              aria-label={speech.speaking ? "일시정지" : "도슨트 듣기"}
            >
              <span className="disc">{speech.speaking ? <PauseIcon /> : <PlayIcon />}</span>
              <span className="lbl">{speech.speaking ? "일시정지" : speech.supported === false ? "듣기 불가" : "듣기"}</span>
            </button>
            <button className="dock-side" onClick={onNext} disabled={!onNext} aria-label={nextNo ? `다음 작품 ${pad(nextNo)}` : "다음 작품"}>
              <span className="ds-btn">
                <SkipIcon dir="next" />
              </span>
              <span className="ds-lbl">
                다음 {nextNo != null && <em>{pad(nextNo)}</em>}
              </span>
            </button>
          </nav>
        </div>
      </div>

      {settingsOpen && (
        <Settings
          rate={rate}
          autoNext={autoNext}
          font={font}
          theme={theme}
          supported={speech.supported !== false}
          voice={speech.voice}
          offline={offline}
          onRate={changeRate}
          onAuto={(v) => {
            setAutoNext(v);
            save(KEY.auto, v ? "1" : "0");
          }}
          onFont={(v) => {
            setFont(v);
            save(KEY.font, v);
          }}
          onTheme={(v) => {
            setTheme(v);
            save(KEY.theme, v);
            applyTheme(v);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}

/** 설정 바텀시트: 듣기(속도 · 이어 듣기) · 화면(화면 모드 · 글자 크기). 손잡이·제목을 아래로 끌면 닫힘 */
function Settings({
  rate,
  autoNext,
  font,
  theme,
  supported,
  voice,
  offline,
  onRate,
  onAuto,
  onFont,
  onTheme,
  onClose,
}: {
  rate: number;
  autoNext: boolean;
  font: FontSize;
  theme: Theme;
  supported: boolean;
  voice: VoiceInfo;
  offline: Offline;
  onRate: (r: number) => void;
  onAuto: (v: boolean) => void;
  onFont: (v: FontSize) => void;
  onTheme: (v: Theme) => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  const [dy, setDy] = useState(0);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);

  return (
    <div className="bs-wrap" role="dialog" aria-modal="true" aria-label="듣기 설정">
      <div className="bs-backdrop" onClick={onClose} />
      <div className="bs" data-drag={dy > 0 || undefined} style={dy ? { transform: `translateY(${dy}px)` } : undefined}>
        <div
          className="bs-top"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            drag.current = { y: e.clientY, dy: 0 };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            drag.current.dy = Math.max(0, e.clientY - drag.current.y);
            setDy(drag.current.dy);
          }}
          onPointerUp={() => {
            const d = drag.current?.dy ?? 0;
            drag.current = null;
            if (d > 90) onClose();
            else setDy(0);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDy(0);
          }}
        >
          <div className="bs-grip" aria-hidden />
          <div className="bs-hd">
            <h2>설정</h2>
            <button ref={closeRef} className="bs-x" onClick={onClose} aria-label="닫기">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
        <div className="bs-body">
          <p className="bs-sec">듣기</p>
          {!supported && <p className="bs-warn">이 브라우저에서는 음성 도슨트를 들을 수 없어요. 아래 설정은 다른 브라우저에서 열면 적용돼요.</p>}
          <div className="bs-row">
            <div className="bs-label">
              <b>읽기 속도</b>
              <span>재생 중에 바꾸면 지금 문장부터 새 속도로 이어 읽어요.</span>
            </div>
            <div className="seg seg-rate" role="radiogroup" aria-label="읽기 속도">
              {RATES.map((r) => (
                <button key={r} role="radio" aria-checked={rate === r} onClick={() => onRate(r)}>
                  {r.toFixed(1)}×
                </button>
              ))}
            </div>
          </div>
          {supported && voice && (
            <div className="bs-row">
              <div className="bs-label">
                <b>음성</b>
                <span>
                  {voice.name ? `${voice.name}${voice.hq ? " · 고품질" : ""}` : "기기 기본 음성"}
                </span>
              </div>
              {voice.apple && !voice.hq && (
                <p className="bs-warn">
                  더 자연스러운 목소리로 들으려면 아이폰 <b>설정 → 손쉬운 사용 → 읽기 및 말하기 → 음성 → 한국어 → 유나</b>에서
                  ‘고품질’(또는 ‘향상됨’)을 내려받은 뒤 이 페이지를 새로 고쳐 주세요. 받으면 자동으로 그 음성으로 읽어요.
                </p>
              )}
            </div>
          )}
          <label className="bs-row bs-switch">
            <div className="bs-label">
              <b>이어 듣기</b>
              <span>해설이 끝나면 다음 작품으로 넘어가 자동으로 재생해요.</span>
            </div>
            <input type="checkbox" role="switch" checked={autoNext} onChange={(e) => onAuto(e.target.checked)} />
            <i aria-hidden />
          </label>

          <p className="bs-sec">화면</p>
          <div className="bs-row">
            <div className="bs-label">
              <b>화면 모드</b>
              <span>어두운 전시장에서는 ‘어둡게’가 눈이 편해요.</span>
            </div>
            <div className="seg" role="radiogroup" aria-label="화면 모드">
              {(
                [
                  ["system", "기기 설정"],
                  ["light", "밝게"],
                  ["dark", "어둡게"],
                ] as [Theme, string][]
              ).map(([v, label]) => (
                <button key={v} role="radio" aria-checked={theme === v} onClick={() => onTheme(v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="bs-row">
            <div className="bs-label">
              <b>글자 크기</b>
              <span>도슨트 해설 글자 크기를 바꿔요.</span>
            </div>
            <div className="seg seg-font" role="radiogroup" aria-label="글자 크기">
              {(
                [
                  ["m", "보통"],
                  ["l", "크게"],
                  ["xl", "아주 크게"],
                ] as [FontSize, string][]
              ).map(([v, label]) => (
                <button key={v} role="radio" aria-checked={font === v} onClick={() => onFont(v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <p className="bs-sec">오프라인</p>
          <OfflineSave {...offline} />
        </div>
      </div>
    </div>
  );
}

/** 설정 > 오프라인: 작품 이미지를 한꺼번에 받아 오프라인 캐시(public/sw.js)에 저장.
 *  앱이 이미지를 요청하면 서비스 워커가 가로채 저장하고 보관 기간 규칙도 그대로 적용됨.
 *  버튼 하나가 상태에 따라 바뀜: 저장하기(테두리) → 저장 중(왼쪽부터 차오름) → 저장됨(카드 + 보관 기한) */
const OFFLINE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // public/sw.js의 MAX_AGE와 같게
const OFFLINE_STAMP = "x-orsay-cached-at"; // public/sw.js의 STAMP와 같게

function OfflineSave({ urls, bytes, env, onBrowser }: Offline) {
  const [saved, setSaved] = useState<number | null>(null); // 지금 저장된 수
  const [oldest, setOldest] = useState<number | null>(null); // 저장된 것 중 가장 오래된 저장 시각 → 보관 기한
  const [busy, setBusy] = useState<number | null>(null); // 저장 중 진행 수
  const [failed, setFailed] = useState(false);
  // 서비스 워커가 이 페이지를 맡고 있어야 저장됨 (처음 연 직후엔 아직일 수 있어 바뀌면 다시 확인)
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("caches" in window)) return;
    const check = () => setReady(!!navigator.serviceWorker.controller);
    check();
    navigator.serviceWorker.addEventListener("controllerchange", check);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", check);
  }, []);

  /** 아직 보관 기간 안에 있는 저장본만 */
  const freshMatch = async (cache: Cache, u: string) => {
    const r = await cache.match(u);
    if (!r) return null;
    const at = Number(r.headers.get(OFFLINE_STAMP) || 0);
    return Date.now() - at < OFFLINE_MAX_AGE ? at : null;
  };
  const openCache = async () => {
    const name = (await caches.keys()).filter((k) => k.startsWith("orsay-assets-")).sort().pop();
    return name ? caches.open(name) : null;
  };

  const count = useCallback(async () => {
    if (!("caches" in window)) return;
    const cache = await openCache();
    if (!cache) return setSaved(0);
    let n = 0;
    let min = Infinity;
    for (const u of urls) {
      const at = await freshMatch(cache, u);
      if (at === null) continue;
      n++;
      min = Math.min(min, at);
    }
    setSaved(n);
    setOldest(n ? min : null);
  }, [urls]);
  useEffect(() => {
    if (ready) count();
  }, [count, ready]);

  const run = async () => {
    setFailed(false);
    setBusy(0);
    // 이미 저장된 것은 건너뜀 (데이터 절약)
    const cache = await openCache();
    const queue: string[] = [];
    for (const u of urls) if (!cache || (await freshMatch(cache, u)) === null) queue.push(u);
    let done = urls.length - queue.length;
    let bad = 0;
    setBusy(done);
    // 4개씩 나눠 받기
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let u = queue.shift(); u; u = queue.shift()) {
          try {
            const res = await fetch(u, { cache: "no-store" });
            if (!res.ok) bad++;
            else await res.blob(); // 끝까지 받아야 서비스 워커가 저장을 마침
          } catch {
            bad++;
          }
          setBusy(++done);
        }
      }),
    );
    // 서비스 워커가 저장을 마칠 시간을 조금 둔 뒤 다시 셈
    await new Promise((r) => setTimeout(r, 400));
    setBusy(null);
    setFailed(bad > 0);
    await count();
  };

  const all = urls.length;
  const complete = saved !== null && saved >= all;
  const partial = saved !== null && saved > 0 && !complete;
  const size = bytes > 0 ? `약 ${Math.max(1, Math.round(bytes / 1024 / 1024))}MB` : "";
  const until =
    oldest !== null
      ? new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", hour: "numeric" }).format(new Date(oldest + OFFLINE_MAX_AGE))
      : null;
  const info = (text: string) => (
    <p>
      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <circle cx="10" cy="10" r="8" />
        <path d="M10 9v5" />
        <circle cx="10" cy="6.2" r=".4" fill="currentColor" />
      </svg>
      <span>{text}</span>
    </p>
  );

  return (
    <div className="bs-row" style={{ borderBottom: 0 }}>
      <div className="bs-label">
        <b>전체 작품 이미지 미리 저장</b>
        <span>
          와이파이에서 한 번 받아 두면 인터넷이 안 되는 곳에서도 작품 이미지 {all}점을 모두 볼 수 있어요. 해설 글과 층별 안내도는 이미 저장돼 있어요. 저장한
          뒤 7일 동안 보관해요.
        </span>
      </div>
      {!ready ? (
        <div className="off-alt" role="note">
          {env && !env.canOffline ? (
            <>
              {info(`지금 브라우저에서는 저장할 수 없어요. ${browserName(env)}에서 열면 저장할 수 있어요.`)}
              <button className="off-alt-btn" onClick={onBrowser}>
                {browserName(env) === "Chrome" ? "Chrome으로 열기" : `${browserName(env)}로 열기`}
              </button>
            </>
          ) : (
            info("이 브라우저에서는 아직 오프라인 저장을 쓸 수 없어요. 페이지를 한 번 새로 고친 뒤 다시 열어 보세요.")
          )}
        </div>
      ) : complete && busy === null ? (
        <div className="off-done" role="status">
          <span className="off-ic" aria-hidden>
            <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 10.5 8.5 14 15 6.5" />
            </svg>
          </span>
          <span className="off-txt">
            <b>작품 이미지 {all}점 모두 저장됨</b>
            {until && <small>{until}까지 보관돼요</small>}
          </span>
        </div>
      ) : (
        <>
          <button className="off-go" onClick={run} disabled={busy !== null} data-busy={busy !== null || undefined} aria-live="polite">
            {busy !== null && <i className="off-fill" style={{ width: `${(busy / all) * 100}%` }} aria-hidden />}
            <span className="off-ic" aria-hidden>
              {busy !== null ? (
                <svg className="off-spin" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M10 3a7 7 0 1 1-7 7" />
                </svg>
              ) : failed ? (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 10a6 6 0 1 1-1.8-4.3M16 3.5v3.2h-3.2" />
                </svg>
              ) : (
                <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 3.5v9M6 8.8l4 4 4-4M4 16h12" />
                </svg>
              )}
            </span>
            <b>{busy !== null ? "저장 중" : failed ? "다시 시도" : "전체 저장하기"}</b>
            {/* 오른쪽: 저장 중이면 진행 수, 일부 저장돼 있으면 남은 수, 아니면 용량 */}
            <small>{busy !== null ? `${busy} / ${all}` : partial ? `${all - saved!}점 남음` : size}</small>
          </button>
          {failed && busy === null && <p className="off-note">일부를 받지 못했어요. 신호가 좋은 곳에서 다시 시도해 주세요.</p>}
        </>
      )}
    </div>
  );
}

/* 이전·다음 작품: 음악 플레이어의 ‘이전 곡/다음 곡’ 모양 (세모 + 막대). 이전은 좌우 반전 */
const SkipIcon = ({ dir }: { dir: "prev" | "next" }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
    <g transform={dir === "prev" ? "matrix(-1 0 0 1 24 0)" : undefined}>
      <path d="M5.8 6.6v10.8c0 .86.98 1.36 1.67.85l7.3-5.4c.57-.42.57-1.28 0-1.7l-7.3-5.4c-.69-.51-1.67-.01-1.67.85Z" fill="currentColor" />
      <rect x="16" y="5.6" width="2.4" height="12.8" rx="1.2" fill="currentColor" />
    </g>
  </svg>
);
/* 톱니바퀴 (Lucide ‘settings’ 아이콘, ISC 라이선스) */
const GearIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
/* 재생 세모: 무게중심(12,12)이 원의 중심에 오도록 */
const PlayIcon = () => (
  <svg viewBox="0 0 24 24" width="36" height="36" aria-hidden>
    <path d="M8.2 5.4 19.6 12 8.2 18.6Z" fill="currentColor" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
  </svg>
);
const PauseIcon = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden>
    <rect x="6.75" y="5" width="4" height="14" rx="1.6" fill="currentColor" />
    <rect x="13.25" y="5" width="4" height="14" rx="1.6" fill="currentColor" />
  </svg>
);

/** 키 170cm 사람과 작품 크기를 같은 축척으로 비교 */
function SizeCompare({ size, object }: { size: string; object: boolean }) {
  const [h, wd] = size.split("×").map(Number);
  const PERSON = 170;
  // 큰 조각(사람 키에 가까운 것)은 바닥에, 작은 입체 작품은 90cm 좌대 위에 둔다고 가정
  const plinth = object ? (h > 120 ? 8 : 90) : 0;
  // 평면 작품: 화면 중심 150cm 높이에 건다고 가정
  const bottom = object ? plinth : Math.max(20, 150 - h / 2);
  const top = bottom + h;
  const sceneH = Math.max(PERSON, top) + 15;
  const gap = 30;
  const personW = 46;
  const sceneW = 20 + personW + gap + Math.max(wd, object ? 40 : 0) + 20;
  const artX = 20 + personW + gap;
  const y = (v: number) => sceneH - v;
  const plinthW = Math.max(wd + 12, 40);
  const small = h < 25 && wd < 25;

  return (
    <figure className="size-compare">
      <svg viewBox={`0 0 ${sceneW} ${sceneH}`} role="img" aria-label={`키 170cm 사람과 비교한 작품 크기 ${size}cm`}>
        <line x1="0" x2={sceneW} y1={y(0)} y2={y(0)} className="sc-floor" />
        <g className="sc-person" transform={`translate(20, ${y(PERSON)})`}>
          <circle cx={personW / 2} cy="12" r="11" />
          <path d="M6 30 h34 a6 6 0 0 1 6 6 v52 h-8 v-44 h-3 v126 h-11 v-74 h-2 v74 h-11 v-126 h-3 v44 h-8 v-52 a6 6 0 0 1 6 -6z" />
        </g>
        {object && plinth > 0 && (
          <rect x={artX + wd / 2 - plinthW / 2} y={y(plinth)} width={plinthW} height={plinth} className="sc-plinth" />
        )}
        <rect x={artX} y={y(top)} width={wd} height={h} className={object ? "sc-sculpt" : "sc-art"} />
        <text x={artX + wd / 2} y={y(top) - 5} textAnchor="middle" className="sc-label">
          {wd}cm
        </text>
      </svg>
      <figcaption>
        키 170cm 사람과의 크기 비교 {object ? "(입체 작품)" : "(화면 중심 150cm 높이 기준)"}
        {small && " · 아주 작은 작품이니 가까이에서 보세요"}
      </figcaption>
    </figure>
  );
}

function ArtImage({ w }: { w: Work }) {
  const search = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${w.artist} ${w.title} Musée d'Orsay`)}`;
  if (w.image) {
    return (
      <figure className="art">
        <div className="art-frame">
          <img src={w.image} alt={`${w.artistKo} 〈${w.titleKo}〉`} loading="lazy" />
        </div>
      </figure>
    );
  }
  return (
    <figure className="art art-empty">
      <div className="art-frame">
        <span>{w.artistKo}</span>
        <b>〈{w.titleKo}〉</b>
        <small>작품 이미지 준비 중</small>
        <a href={search} target="_blank" rel="noreferrer">
          이미지 검색 ↗
        </a>
      </div>
    </figure>
  );
}
