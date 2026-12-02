import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useUser } from "@/auth/AuthProvider";
import { postToServiceWorker, type TimerAlert } from "@/lib/swMessages";
import { useLifting } from "./data";
import * as iv from "./lib/interval";
import type { PatternId, PatternParams } from "./lib/patterns";
import { formatNumber, fromKg, type Unit } from "./lib/units";
import { BASE } from "./model";

export interface WorkoutSet {
  reps: number;
  /** % of 1RM, when known. */
  percent: number | null;
  weightKg: number;
}

/** The one thing that can be running: a planned workout on an interval, or the plain timer. */
export type Session =
  | {
      kind: "workout";
      id: string;
      movementId: string;
      pattern: PatternId | null;
      params: PatternParams;
      basisKg: number | null;
      unit: Unit;
      sets: WorkoutSet[];
      run: iv.IntervalRun;
    }
  | { kind: "timer"; id: string; run: iv.IntervalRun };

interface SessionContext {
  session: Session | null;
  now: number;
  status: iv.RunStatus | null;
  round: number;
  left: number;
  startWorkout: (w: Omit<Extract<Session, { kind: "workout" }>, "id" | "run" | "kind">, intervalSec: number) => void;
  startTimer: (rounds: number, intervalSec: number) => void;
  setRun: (run: iv.IntervalRun) => void;
  end: () => void;
}

const Ctx = createContext<SessionContext | null>(null);
const storageKey = (uid: string) => `toolbox.${uid}.lifting.session`;
/** Rounds that started this recently still get a beep (not when you reopen the app much later). */
const LATE_ALERT_MS = 4_000;

// ---- Sound -------------------------------------------------------------------
let audio: AudioContext | null = null;
/** Create/unlock audio during a tap so beeps are allowed to play later. */
export function unlockAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null;
  }
}
function beep(final: boolean) {
  if (!audio) return;
  const t0 = audio.currentTime;
  const tones = final ? [880, 880, 1320, 1760] : [880, 1320];
  tones.forEach((freq, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    const at = t0 + i * 0.22;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
    osc.connect(gain).connect(audio!.destination);
    osc.start(at);
    osc.stop(at + 0.2);
  });
}

function load(key: string): Session | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

/** Alerts for every upcoming round start, for the service worker to show if the app is in the background. */
function alertsFor(s: Session, now: number, movementName: (id: string) => string): TimerAlert[] {
  return iv.upcomingBoundaries(s.run, now).map(({ at, round }) => {
    if (round >= s.run.rounds) {
      return s.kind === "workout"
        ? {
            at,
            title: "Workout complete",
            body: `${movementName(s.movementId)}: review and save your sets.`,
            url: `${BASE}/workout`,
          }
        : { at, title: "Timer done", body: `${s.run.rounds} rounds finished.`, url: `${BASE}/timer` };
    }
    if (s.kind === "workout") {
      const set = s.sets[round];
      const w = set ? `${set.reps} × ${formatNumber(fromKg(set.weightKg, s.unit))} ${s.unit}` : "";
      return {
        at,
        title: `Set ${round + 1} of ${s.run.rounds}`,
        body: `${movementName(s.movementId)}: ${w}`,
        url: `${BASE}/workout`,
      };
    }
    return { at, title: `Round ${round + 1} of ${s.run.rounds}`, body: "Go!", url: `${BASE}/timer` };
  });
}

/**
 * Holds the running workout or timer for every lifting screen. Nothing starts
 * on its own: only "Plan a workout" and "Timer" create a session, and a
 * planned workout waits on its "Get ready" screen until you start the timer.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { settings, movement } = useLifting();
  const key = storageKey(useUser().uid);
  const [session, setSession] = useState<Session | null>(() => load(key));
  const [now, setNow] = useState(() => Date.now());
  const prefs = useRef(settings);
  const nameOf = useRef(movement);
  const lastRound = useRef<string | null>(null);
  useEffect(() => {
    prefs.current = settings;
    nameOf.current = movement;
  }, [settings, movement]);

  const save = useCallback(
    (next: Session | null) => {
      const at = Date.now();
      setSession(next);
      setNow(at);
      try {
        if (next) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
      } catch {
        // storage blocked: still works for this visit
      }
      if (next && iv.runStatus(next.run, at) === "running") {
        void postToServiceWorker({
          type: "timer:schedule",
          id: `${next.id}:${next.run.startedAt}`,
          alerts: alertsFor(next, at, (id) => nameOf.current(id)?.name ?? "Lift"),
        });
      } else {
        void postToServiceWorker({ type: "timer:cancel" });
      }
    },
    [key],
  );

  // Tick while running; beep/buzz at each new round and at the end.
  useEffect(() => {
    if (!session || session.run.startedAt === null || session.run.pausedAt !== null) return;
    const id = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      const run = session.run;
      const status = iv.runStatus(run, at);
      const r = status === "done" ? run.rounds : iv.roundIndex(run, at);
      const marker = `${session.id}:${r}`;
      if (lastRound.current === null) {
        lastRound.current = marker; // first tick after load: don't beep for the current round
        return;
      }
      if (marker !== lastRound.current) {
        lastRound.current = marker;
        const boundary = (run.startedAt ?? at) + r * run.intervalSec * 1000;
        if (at - boundary < LATE_ALERT_MS && document.visibilityState === "visible") {
          if (prefs.current.restVibrate) navigator.vibrate?.(status === "done" ? [500, 150, 500] : [250, 100, 250]);
          if (prefs.current.restSound) beep(status === "done");
        }
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [session]);

  const value = useMemo<SessionContext>(() => {
    const status = session ? iv.runStatus(session.run, now) : null;
    return {
      session,
      now,
      status,
      round: session ? iv.roundIndex(session.run, now) : 0,
      left: session ? iv.secondsLeftInRound(session.run, now) : 0,
      startWorkout: (w, intervalSec) => {
        unlockAudio();
        lastRound.current = null;
        // Not started: the workout opens on "Get ready" and the timer starts when you tap Start timer.
        save({ ...w, kind: "workout", id: crypto.randomUUID(), run: iv.newRun(intervalSec, w.sets.length) });
      },
      startTimer: (rounds, intervalSec) => {
        unlockAudio();
        lastRound.current = null;
        save({ kind: "timer", id: crypto.randomUUID(), run: iv.start(iv.newRun(intervalSec, rounds), Date.now()) });
      },
      setRun: (run) => {
        unlockAudio();
        if (session) save({ ...session, run });
      },
      end: () => save(null),
    };
  }, [session, now, save]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}
