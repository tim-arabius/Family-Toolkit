/**
 * Cooking timers: any number at once, kept in localStorage so they survive leaving cooking mode
 * or reloading. While the app is open they ring here (sound + vibration until stopped). In the
 * background, timers of up to 10 minutes are alerted by the service worker; longer ones also go to
 * users/{uid}/pushQueue so the server sends them (dispatchReminders, every 5 minutes).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { paths } from "@toolbox/shared";
import { db } from "@/firebase";
import { postToServiceWorker } from "@/lib/swMessages";

export interface CookTimer {
  id: string;
  /** "Radish · cook" */
  label: string;
  recipeTitle: string;
  endsAt: number;
  /** Upper end of a range ("1–2 minutes"), offered as "+1 min" when it rings. */
  maxEndsAt: number | null;
  url: string;
  uid: string;
  /** Which step's timer button started it ("recipeId:step:n"), to show its countdown there. */
  key: string | null;
}

const KEY = "toolbox.cook.timers";
const SERVER_AFTER_MS = 10 * 60_000;

function read(): CookTimer[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as CookTimer[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
let timers = read();
const listeners = new Set<() => void>();
function save(next: CookTimer[]) {
  timers = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: timers still work while the app is open
  }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const pushRef = (t: CookTimer) => doc(db, paths.pushQueue(t.uid), `cook_${t.id}`);

function schedule(t: CookTimer) {
  const title = `${t.label} is done`;
  const body = t.recipeTitle;
  void postToServiceWorker({ type: "cook:schedule", id: t.id, alert: { at: t.endsAt, title, body, url: t.url } });
  if (t.endsAt - Date.now() > SERVER_AFTER_MS)
    void setDoc(pushRef(t), {
      toolId: "meals",
      title,
      body,
      url: t.url,
      dueAt: t.endsAt,
      sentAt: null,
      createdAt: Date.now(),
      group: "cook",
    }).catch(() => {});
  else void deleteDoc(pushRef(t)).catch(() => {});
}
function unschedule(t: CookTimer) {
  void postToServiceWorker({ type: "cook:cancel", id: t.id });
  void deleteDoc(pushRef(t)).catch(() => {});
}

// ---- Sound ------------------------------------------------------------------------------------
let audio: AudioContext | null = null;
/** Call during a tap: browsers only allow sound that a tap has unlocked. */
export function unlockCookAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null;
  }
}
function chime() {
  if (!audio) return;
  const t0 = audio.currentTime;
  [988, 1319, 988, 1319].forEach((freq, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    const at = t0 + i * 0.2;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.17);
    osc.connect(gain).connect(audio!.destination);
    osc.start(at);
    osc.stop(at + 0.18);
  });
}

// ---- Actions ----------------------------------------------------------------------------------
export function startTimer(
  t: Omit<CookTimer, "id" | "endsAt" | "maxEndsAt"> & { seconds: number; maxSeconds: number | null },
) {
  unlockCookAudio();
  const now = Date.now();
  const timer: CookTimer = {
    id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    label: t.label,
    recipeTitle: t.recipeTitle,
    url: t.url,
    uid: t.uid,
    key: t.key,
    endsAt: now + t.seconds * 1000,
    maxEndsAt: t.maxSeconds ? now + t.maxSeconds * 1000 : null,
  };
  save([...timers, timer]);
  schedule(timer);
  return timer.id;
}

/** Add time; a timer that has already rung starts again from now. */
export function addTime(id: string, seconds: number) {
  const t = timers.find((x) => x.id === id);
  if (!t) return;
  const next = { ...t, endsAt: Math.max(t.endsAt, Date.now()) + seconds * 1000 };
  save(timers.map((x) => (x.id === id ? next : x)));
  schedule(next);
}

export function stopTimer(id: string) {
  const t = timers.find((x) => x.id === id);
  if (!t) return;
  save(timers.filter((x) => x.id !== id));
  unschedule(t);
}

/** All running and ringing timers, ticking twice a second; rings any that are done. */
export function useCookTimers() {
  const list = useSyncExternalStore(subscribe, () => timers);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!list.length) return;
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  }, [list.length]);
  const ringing = list.filter((t) => t.endsAt <= now);
  useEffect(() => {
    if (!ringing.length || document.visibilityState !== "visible") return;
    // The app is ringing: the server doesn't need to as well.
    for (const t of ringing) void deleteDoc(pushRef(t)).catch(() => {});
    const ring = () => {
      chime();
      navigator.vibrate?.([400, 150, 400]);
    };
    ring();
    const loop = setInterval(ring, 2000);
    return () => clearInterval(loop);
    // Re-run when the set of ringing timers changes, not every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringing.map((t) => t.id).join(",")]);
  return { timers: [...list].sort((a, b) => a.endsAt - b.endsAt), now };
}

export const left = (t: CookTimer, now: number) => Math.max(0, Math.ceil((t.endsAt - now) / 1000));
export const clockText = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
