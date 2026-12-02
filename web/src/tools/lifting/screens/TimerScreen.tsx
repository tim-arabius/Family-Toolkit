import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Minus, Pause, Play, Plus, Square } from "lucide-react";
import { Button, Card, IconButton } from "@/ui";
import { useLifting } from "../data";
import * as iv from "../lib/interval";
import { BASE } from "../model";
import { useSession } from "../session";
import { IntervalPicker } from "../components/IntervalPicker";
import { Ring } from "../components/Ring";

/** Path 3: rounds × interval; counts down and restarts by itself each round. */
export function TimerScreen() {
  const s = useSession();
  const { settings } = useLifting();
  const [rounds, setRounds] = useState(10);
  const [interval, setIntervalSec] = useState(settings.restSeconds);
  const navigate = useNavigate();

  if (s.session?.kind === "workout" && s.status !== "done") {
    return (
      <Card className="p-4 text-[15px]">
        A planned workout is running and already has its own timer.{" "}
        <Link to={`${BASE}/workout`} className="font-semibold underline">
          Go to the workout
        </Link>
      </Card>
    );
  }

  const t = s.session?.kind === "timer" ? s.session : null;
  const status = t ? s.status : null;
  const running = status === "running";
  const done = status === "done";
  const run = t?.run;

  return (
    <div className="flex flex-col items-center gap-5">
      {!t || done ? (
        <div className="flex w-full flex-col gap-3">
          <Card className="flex items-center justify-between p-4">
            <span className="text-[15px] font-semibold">Rounds</span>
            <div className="flex items-center gap-3">
              <IconButton label="Fewer rounds" onClick={() => setRounds(Math.max(1, rounds - 1))}>
                <Minus className="size-5" />
              </IconButton>
              <span className="w-10 text-center text-[28px] font-bold tabular-nums" aria-live="polite">
                {rounds}
              </span>
              <IconButton label="More rounds" onClick={() => setRounds(Math.min(99, rounds + 1))}>
                <Plus className="size-5" />
              </IconButton>
            </div>
          </Card>
          <Card className="flex flex-col gap-2 p-4">
            <span className="text-[15px] font-semibold">Every</span>
            <IntervalPicker value={interval} onChange={setIntervalSec} />
          </Card>
        </div>
      ) : null}

      <div className="relative size-[236px] rounded-full shadow-[0_0_40px_color-mix(in_srgb,var(--color-accent)_22%,transparent)]">
        <Ring size={236} stroke={12} value={run && !done ? s.left / run.intervalSec : 1} />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
          <span className="text-sm font-semibold text-muted">
            {!t ? "Ready" : done ? "Done" : `Round ${s.round + 1} of ${run!.rounds}`}
          </span>
          <span role="timer" className="text-[60px] font-bold tracking-[-0.04em] tabular-nums">
            {iv.formatClock(t && !done ? s.left : interval)}
          </span>
          <span className="text-[13px] text-muted">
            {status === "paused"
              ? "Paused"
              : `Total ${iv.formatClock((run?.rounds ?? rounds) * (run?.intervalSec ?? interval))}`}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-[22px]">
        <IconButton label="Stop timer" className="size-14" onClick={() => s.end()} disabled={!t || done}>
          <Square className="size-5" fill="currentColor" />
        </IconButton>
        <IconButton
          label={!t || done ? "Start" : running ? "Pause" : "Resume"}
          variant="primary"
          className="size-[76px]"
          onClick={() => {
            if (!t || done) s.startTimer(rounds, interval);
            else if (running) s.setRun(iv.pause(t.run, Date.now()));
            else s.setRun(iv.resume(t.run, Date.now()));
          }}
        >
          {running ? <Pause className="size-7" fill="currentColor" /> : <Play className="size-7" fill="currentColor" />}
        </IconButton>
        <span className="size-14" />
      </div>
      {t && (
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            s.end();
            navigate(BASE);
          }}
        >
          {done ? "Close timer" : "Stop & close timer"}
        </Button>
      )}
      <p className="text-center text-[13px] text-muted">
        Beeps and buzzes at the start of every round, and keeps going if you leave this screen. Stop it here or with the
        ✕ on the bar at the bottom of other Lifting screens.
      </p>
    </div>
  );
}
