import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { BookOpen, Check, ChevronLeft, ChevronRight, List, Plus, Sun, Timer, X } from "lucide-react";
import {
  amountLabel,
  scaleIngredient,
  splitTimes,
  stepIngredients,
  stepTimers,
  type Ingredient,
  type Recipe,
} from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { EmptyState, Wallpaper } from "@/ui";
import { useMeals } from "../context";
import { Stepper } from "../components/Stepper";
import { TimerStack } from "../components/TimerStack";
import { clockText, left, startTimer, unlockCookAudio, useCookTimers } from "../cookTimers";
import { BASE } from "../model";

/** K2–K4 · Cooking mode: get everything ready, then one step per screen with timers. */
export function CookScreen() {
  const { recipe, loading } = useMeals();
  const r = recipe(useParams().recipeId ?? "");
  if (!r)
    return loading ? null : (
      <EmptyState icon={BookOpen} title="Recipe not found">
        It may have been deleted.
      </EmptyState>
    );
  return <Cooking key={r.id} r={r} />;
}

/** Keep the screen on while cooking (re-asked when you come back to the app). */
function useWakeLock() {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const ask = () => {
      if (document.visibilityState !== "visible" || !navigator.wakeLock) return;
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          if (gone) return void l.release();
          lock = l;
          setAwake(true);
          l.addEventListener("release", () => setAwake(false));
        })
        .catch(() => setAwake(false));
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
  return awake;
}

const quickTimes = [1, 3, 5, 10, 15, 20, 30, 45, 60];

function Cooking({ r }: { r: WithId<Recipe> }) {
  const { me } = useMeals();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const weekId = params.get("week");
  const [servings, setServings] = useState(Number(params.get("servings")) || r.servings);
  // -1 = get ready. Kept in the address so a reload (or coming back to the app) resumes the step.
  const step = Math.max(-1, Math.min(r.steps.length - 1, Number(params.get("step") ?? -1)));
  const [got, setGot] = useState<Set<number>>(new Set());
  const [custom, setCustom] = useState(false);
  const awake = useWakeLock();
  const { timers, now } = useCookTimers();
  const touch = useRef<number | null>(null);
  const factor = servings / r.servings;
  const ingredients = r.ingredients.map((i) => scaleIngredient(i, factor));
  const total = r.steps.length;
  const back = weekId ? `${BASE}/w/${weekId}` : `${BASE}/r/${r.id}`;
  const here = `${BASE}/cook/${r.id}?servings=${servings}${weekId ? `&week=${weekId}` : ""}`;

  const go = (n: number) => {
    setCustom(false);
    const next = new URLSearchParams(params);
    next.set("step", String(Math.max(-1, Math.min(total - 1, n))));
    setParams(next, { replace: true });
    window.scrollTo({ top: 0 });
  };
  const amount = (i: Ingredient) => amountLabel(i.qty, i.unit);

  const header = (
    <header className="flex items-center gap-2.5 pt-1">
      <button
        type="button"
        aria-label="Leave cooking mode"
        onClick={() => navigate(back)}
        className="glass-thin flex size-12 shrink-0 items-center justify-center rounded-full"
      >
        <X className="size-[22px]" />
      </button>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[17px] font-bold">{r.title}</span>
        <span className="text-[13px] text-muted">
          {step < 0 ? "Get everything ready" : `Step ${step + 1} of ${total} · serves ${servings}`}
        </span>
      </span>
      {awake && (
        <span
          title="The screen stays on while cooking"
          className="flex items-center gap-1 rounded-full border border-amber/35 bg-amber/14 px-2.5 py-1.5 text-xs font-semibold text-amber"
        >
          <Sun className="size-3.5" aria-hidden="true" /> Awake
        </span>
      )}
    </header>
  );

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <Wallpaper tinted />
      <div
        className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-5 pt-[calc(14px+env(safe-area-inset-top))] pb-[calc(20px+env(safe-area-inset-bottom))]"
        onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          const x0 = touch.current;
          const x1 = e.changedTouches[0]?.clientX;
          touch.current = null;
          if (x0 === null || x1 === undefined || Math.abs(x1 - x0) < 70 || step < 0) return;
          go(step + (x1 < x0 ? 1 : -1));
        }}
      >
        {header}
        {step >= 0 && (
          <div aria-hidden="true" className="flex gap-1">
            {r.steps.map((_, i) => (
              <span key={i} className={`h-[5px] flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-white/15"}`} />
            ))}
          </div>
        )}
        <TimerStack recipeTitle={r.title} />

        {step < 0 ? (
          <>
            <Stepper label="Cooking for" sub="Amounts scale to this" value={servings} onChange={setServings} max={100} />
            <h2 className="px-1 text-[13px] font-semibold text-muted">Ingredients · tick them off as you get them out</h2>
            <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
              {ingredients.map((i, n) => {
                const on = got.has(n);
                return (
                  <li key={n}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => {
                        const next = new Set(got);
                        if (on) next.delete(n);
                        else next.add(n);
                        setGot(next);
                      }}
                      className="flex min-h-14 w-full items-center gap-1 pr-3 text-left"
                    >
                      <span className="flex h-14 w-[52px] shrink-0 items-center justify-center">
                        {on ? (
                          <span className="flex size-[26px] items-center justify-center rounded-full bg-accent text-on-accent">
                            <Check className="size-[15px]" strokeWidth={3.2} />
                          </span>
                        ) : (
                          <span className="size-[26px] rounded-full border-2 border-white/45" />
                        )}
                      </span>
                      <span className={`w-[76px] shrink-0 text-base font-bold ${on ? "text-muted" : "text-accent"}`}>
                        {amount(i)}
                      </span>
                      <span className={`flex-1 text-base ${on ? "text-muted line-through" : ""}`}>
                        {i.name}
                        {i.note && <span className="text-muted">, {i.note}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex-1" />
            <button
              type="button"
              disabled={!total}
              onClick={() => {
                unlockCookAudio();
                go(0);
              }}
              className="glow-accent flex h-14 items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-bold text-on-accent disabled:opacity-45"
            >
              {total ? (
                <>
                  Start: step 1 of {total} <ChevronRight className="size-5" />
                </>
              ) : (
                "This recipe has no steps"
              )}
            </button>
            <p className="text-center text-xs text-muted">The screen stays on while you cook.</p>
          </>
        ) : (
          <StepView
            text={r.steps[step]!}
            n={step}
            ingredients={ingredients}
            amount={amount}
            timers={stepTimers(r.steps[step]!, step + 1)}
            running={(k) => timers.find((t) => t.key === k)}
            now={now}
            start={(k, t) =>
              startTimer({ ...t, key: k, recipeTitle: r.title, url: here, uid: me.uid })
            }
            custom={custom}
            setCustom={setCustom}
            recipeId={r.id}
          />
        )}

        {step >= 0 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              className="flex h-11 items-center justify-center gap-1.5 text-sm font-semibold text-muted"
            >
              <List className="size-4" aria-hidden="true" /> All ingredients
            </button>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => go(step - 1)}
                className="glass-thin flex h-14 flex-1 items-center justify-center gap-1.5 rounded-full text-base font-semibold"
              >
                <ChevronLeft className="size-5" /> Back
              </button>
              {step < total - 1 ? (
                <button
                  type="button"
                  onClick={() => go(step + 1)}
                  className="glow-accent flex h-14 flex-[1.4] items-center justify-center gap-1.5 rounded-full bg-accent text-[17px] font-bold text-on-accent"
                >
                  Next <ChevronRight className="size-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(back)}
                  className="glow-accent flex h-14 flex-[1.4] items-center justify-center rounded-full bg-accent text-[17px] font-bold text-on-accent"
                >
                  Done cooking
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function StepView({
  text,
  n,
  ingredients,
  amount,
  timers,
  running,
  now,
  start,
  custom,
  setCustom,
  recipeId,
}: {
  text: string;
  n: number;
  ingredients: Ingredient[];
  amount: (i: Ingredient) => string;
  timers: ReturnType<typeof stepTimers>;
  running: (key: string) => ReturnType<typeof useCookTimers>["timers"][number] | undefined;
  now: number;
  start: (key: string, t: { label: string; seconds: number; maxSeconds: number | null }) => void;
  custom: boolean;
  setCustom: (v: boolean) => void;
  recipeId: string;
}) {
  const uses = stepIngredients(text, ingredients);
  const chip = "glass-thin flex h-[52px] items-center justify-center gap-2 rounded-full px-4 font-bold";
  return (
    <>
      <p className="text-[28px] leading-[1.35] font-semibold tracking-[-0.01em]">
        {splitTimes(text).map((p, i) =>
          p.time ? (
            <span key={i} className="text-accent">
              {p.text}
            </span>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
      {uses.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[13px] font-semibold text-muted">For this step</h2>
          <div className="flex flex-wrap gap-2">
            {uses.map((i, k) => (
              <span key={k} className="flex items-baseline gap-1.5 rounded-[14px] border border-white/12 bg-white/7 px-3 py-2 text-[15px]">
                {amount(i) && <strong className="text-accent">{amount(i)}</strong>}
                {i.name}
                {i.note ? `, ${i.note}` : ""}
              </span>
            ))}
          </div>
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-semibold text-muted">Timers</h2>
        <div className="grid grid-cols-2 gap-2">
          {timers.map((t, k) => {
            const key = `${recipeId}:${n}:${k}`;
            const on = running(key);
            return (
              <button
                key={key}
                type="button"
                disabled={!!on}
                aria-label={on ? `${t.label} timer running` : `Start ${t.text} timer for ${t.label}`}
                onClick={() => start(key, t)}
                className={`${chip} border-accent/50 disabled:opacity-100 ${on ? "text-accent" : ""}`}
              >
                <Timer className="size-[18px]" aria-hidden="true" />
                {on ? `${clockText(left(on, now))} left` : t.text}
              </button>
            );
          })}
          <button type="button" onClick={() => setCustom(!custom)} aria-expanded={custom} className={chip}>
            <Plus className="size-[18px]" aria-hidden="true" /> Timer
          </button>
        </div>
        {custom && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Timer length">
            {quickTimes.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  start(`${recipeId}:${n}:custom:${m}:${Date.now()}`, { label: `Step ${n + 1}`, seconds: m * 60, maxSeconds: null });
                  setCustom(false);
                }}
                className="h-11 rounded-full border border-white/16 bg-white/8 px-4 text-sm font-semibold"
              >
                {m < 60 ? `${m} min` : "1 h"}
              </button>
            ))}
          </div>
        )}
      </section>
      <div className="flex-1" />
    </>
  );
}
