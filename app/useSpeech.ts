"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { holdPlayback, releasePlayback } from "./audioSession";

export type Seg = { key: string; text: string };

/** 화면용 문장을 음성 합성기가 자연스럽게 읽도록 다듬기 */
export function forSpeech(t: string) {
  return t
    .replace(/\s*\([^)]*[A-Za-z][^)]*\)/g, "") // 괄호 속 외국어 원제는 생략
    .replace(/\([^)]*\)(?=[가-힣])/g, "") // 조사가 바로 붙는 괄호 — 목신(파우누스)은 → 목신은
    .replace(/(\d+)\s*[–-]\s*(\d+)\s*(번|년)/g, "$1$3부터 $2$3")
    .replace(/(\d+)\s*·\s*(\d+)\s*번/g, "$1번과 $2번")
    .replace(/(\d+(?:\.\d+)?)\s*cm/g, "$1센티미터")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/·/g, ", ")
    .replace(/[〈〉《》‘’“”「」]/g, "")
    .replace(/[()]/g, ", ")
    .replace(/…/g, ". ")
    .replace(/\s*,\s*(,\s*)+/g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** 문장 단위로 쪼개기 — 크롬의 ‘긴 문장 15초 후 끊김’을 피하고 읽는 위치를 표시하기 위함.
 *  정규식 뒤돌아보기(lookbehind)를 쓰지 않음 — iOS 16.3 이하 Safari에서는 문법 오류로 앱 전체가 멈춤 */
export function sentences(t: string) {
  return (t.match(/[^.?!]+(?:[.?!]+["'”’)]*|$)/g) ?? []).map((x) => x.trim()).filter(Boolean);
}

/** 음성 품질 등급 — iOS·macOS는 voiceURI에 compact(기본) / enhanced(고품질) / premium(최고 품질)이 들어 있음.
 *  예) com.apple.voice.enhanced.ko-KR.Yuna, 이름은 "Yuna (향상됨)"·"Yuna (Enhanced)"·"유나(고품질)" 등 기기 언어마다 다름 */
function tier(v: SpeechSynthesisVoice) {
  const s = `${v.voiceURI} ${v.name}`.toLowerCase();
  if (/premium|프리미엄|최고/.test(s)) return 3;
  if (/enhanced|향상|고품질|natural/.test(s)) return 2;
  return 0;
}

function score(v: SpeechSynthesisVoice) {
  const s = `${v.voiceURI} ${v.name}`.toLowerCase();
  let n = tier(v) * 10;
  if (/yuna|유나/.test(s)) n += 5; // 아이폰·맥 기본 한국어 여성 음성
  else if (/google/.test(s)) n += 3; // 안드로이드·크롬
  else if (/sora|siri/.test(s)) n += 2;
  if (v.localService) n += 1; // 오프라인에서도 동작
  return n;
}

function koreanVoices() {
  return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith("ko"));
}

/** 유나 최고 품질 → 유나 고품질 → 다른 고품질 → 유나 기본 → … 순으로 고름 */
function pickKoreanVoice(): SpeechSynthesisVoice | undefined {
  return koreanVoices().sort((a, b) => score(b) - score(a))[0];
}

export type VoiceInfo = { name: string; hq: boolean; apple: boolean } | null;

function voiceInfo(): VoiceInfo {
  const v = pickKoreanVoice();
  const apple = /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent);
  if (!v) return { name: "", hq: false, apple };
  return { name: v.name.replace(/\s*\(.*\)\s*$/, ""), hq: tier(v) > 0, apple };
}

/** 음성 도슨트: 문장 단위로 이어 읽기. 속도를 바꾸면 지금 문장부터 새 속도로 이어 읽음 */
export function useSpeech(onDone?: () => void) {
  const [supported, setSupported] = useState<boolean | null>(null); // null = 아직 확인 전
  const [speaking, setSpeaking] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [pos, setPos] = useState(0);
  const [total, setTotal] = useState(0);
  const [voice, setVoice] = useState<VoiceInfo>(null); // 지금 고른 음성 (설정에 표시)
  const run = useRef(0); // 재생 세션 번호 — 정지·새 재생 시 이전 대기열 무효화
  const idx = useRef(0);
  const segsRef = useRef<Seg[]>([]);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!("speechSynthesis" in window)) return setSupported(false);
    setSupported(true);
    const synth = window.speechSynthesis;
    const load = () => setVoice(voiceInfo());
    load();
    synth.addEventListener?.("voiceschanged", load);
    return () => {
      run.current++;
      releasePlayback();
      synth.removeEventListener?.("voiceschanged", load);
      try {
        synth.cancel();
      } catch {}
    };
  }, []);

  const stop = useCallback(() => {
    run.current++;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    releasePlayback(1500); // 작품을 넘기며 곧바로 다시 재생할 수 있어 잠깐 유지
    setSpeaking(false);
    setActive(null);
  }, []);

  const play = useCallback((segs: Seg[], rate: number, from = 0) => {
    if (!("speechSynthesis" in window) || segs.length === 0) return;
    const synth = window.speechSynthesis;
    const id = ++run.current;
    holdPlayback(); // 무음 스위치를 켜도 들리도록
    synth.cancel();
    segsRef.current = segs;
    const voice = pickKoreanVoice();
    setVoice(voiceInfo());
    setSpeaking(true);
    setTotal(segs.length);
    const say = (i: number) => {
      if (id !== run.current) return;
      if (i >= segs.length) {
        releasePlayback(3000); // 이어 듣기로 다음 작품이 곧 재생되면 유지
        setSpeaking(false);
        setActive(null);
        doneRef.current?.();
        return;
      }
      idx.current = i;
      setActive(segs[i].key);
      setPos(i + 1);
      const u = new SpeechSynthesisUtterance(segs[i].text);
      u.lang = "ko-KR";
      u.rate = rate;
      if (voice) u.voice = voice;
      u.onend = () => say(i + 1);
      u.onerror = (e) => {
        if (e.error === "interrupted" || e.error === "canceled") return;
        say(i + 1);
      };
      synth.speak(u);
    };
    say(Math.min(Math.max(from, 0), segs.length - 1));
  }, []);

  /** 읽던 문장부터 새 속도로 다시 */
  const resume = useCallback((rate: number) => play(segsRef.current, rate, idx.current), [play]);

  return { supported, speaking, active, pos, total, voice, play, stop, resume };
}
