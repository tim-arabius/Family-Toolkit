import { Route, Routes } from "react-router";
import { LiftingProvider } from "./data";
import { SessionProvider } from "./session";
import { SessionPill } from "./components/SessionPill";
import { HistoryScreen } from "./screens/HistoryScreen";
import { LogScreen } from "./screens/LogScreen";
import { PlanScreen } from "./screens/PlanScreen";
import { WorkoutScreen } from "./screens/WorkoutScreen";
import { WorkoutDoneScreen } from "./screens/WorkoutDoneScreen";
import { TimerScreen } from "./screens/TimerScreen";
import { PrsScreen } from "./screens/PrsScreen";
import { CalculatorScreen } from "./screens/CalculatorScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { LiftsScreen } from "./screens/LiftsScreen";

/**
 * Weightlifting tracker. Three ways in:
 *   1. Plan a workout from a pattern and lift it on an interval timer (/plan → /workout → /workout/done)
 *   2. Log a lift afterwards, simple or set by set, no timer (/log)
 *   3. Timer only: rounds × interval (/timer)
 * Plus PRs, a % calculator with bar loading, and lift management.
 * Nothing starts a timer except 1 and 3.
 * Data: users/{uid}/tools/lifting/{entries,settings}.
 */
export default function LiftingTool() {
  return (
    <LiftingProvider>
      <SessionProvider>
        <Routes>
          <Route index element={<HistoryScreen />} />
          <Route path="plan" element={<PlanScreen />} />
          <Route path="workout" element={<WorkoutScreen />} />
          <Route path="workout/done" element={<WorkoutDoneScreen />} />
          <Route path="log" element={<LogScreen />} />
          <Route path="timer" element={<TimerScreen />} />
          <Route path="prs" element={<PrsScreen />} />
          <Route path="prs/:movementId" element={<PrsScreen />} />
          <Route path="calc" element={<CalculatorScreen />} />
          <Route path="settings" element={<SettingsScreen />} />
          <Route path="lifts" element={<LiftsScreen />} />
        </Routes>
        <SessionPill />
      </SessionProvider>
    </LiftingProvider>
  );
}
