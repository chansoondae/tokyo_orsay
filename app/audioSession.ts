/** 아이폰 무음 스위치를 켜 둬도 음성 도슨트가 들리게 하기.
 *
 *  Safari·Chrome(iOS)은 웹페이지의 음성 합성을 ‘배경 소리’로 취급해 무음 모드에서 꺼 버림.
 *  (카톡·네이버 앱 안 브라우저는 앱이 ‘재생’ 방식이라 원래 들림)
 *  1) iOS 17+ : navigator.audioSession.type = "playback" — 페이지 소리를 ‘재생’ 방식으로
 *  2) 그 이전 : 소리 없는 <audio>를 반복 재생 — 미디어 재생 중인 페이지는 ‘재생’ 방식이 됨
 *  재생 방식은 다른 앱의 음악을 멈추므로, 듣는 동안에만 켜고 끝나면 되돌림. */

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

let el: HTMLAudioElement | null = null;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

/** 1초짜리 무음 WAV (8kHz · 8비트 · 모노) */
function silentWav() {
  const rate = 8000;
  const n = rate;
  const buf = new Uint8Array(44 + n);
  const dv = new DataView(buf.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => (buf[o + i] = c.charCodeAt(0)));
  str(0, "RIFF");
  dv.setUint32(4, 36 + n, true);
  str(8, "WAVE");
  str(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // 모노
  dv.setUint32(24, rate, true);
  dv.setUint32(28, rate, true);
  dv.setUint16(32, 1, true);
  dv.setUint16(34, 8, true);
  str(36, "data");
  dv.setUint32(40, n, true);
  buf.fill(128, 44); // 8비트 PCM의 무음 = 128
  let bin = "";
  buf.forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

/** 재생 시작 시 호출 (가능하면 버튼 누름 안에서) */
export function holdPlayback() {
  clearTimeout(releaseTimer);
  try {
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession) nav.audioSession.type = "playback";
  } catch {}
  try {
    if (!el) {
      el = new Audio(silentWav());
      el.loop = true;
      el.setAttribute("playsinline", "");
      el.preload = "auto";
    }
    if (el.paused) el.play().catch(() => {});
  } catch {}
}

/** 재생이 끝나거나 멈추면 호출. delay 동안 다음 재생(이어 듣기)이 오면 그대로 유지 */
export function releasePlayback(delay = 0) {
  clearTimeout(releaseTimer);
  const off = () => {
    el?.pause();
    try {
      const nav = navigator as AudioSessionNav;
      if (nav.audioSession) nav.audioSession.type = "auto";
    } catch {}
  };
  if (delay > 0) releaseTimer = setTimeout(off, delay);
  else off();
}
