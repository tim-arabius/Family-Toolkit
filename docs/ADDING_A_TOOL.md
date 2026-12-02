# Adding a tool

A tool is a folder under `web/src/tools/<id>/` plus one entry in
`web/src/tools/registry.ts`. Nothing else needs to change: routing, the dashboard
tile, auth and security rules are already handled.

## 1. Define the data (`model.ts`)

```ts
import { z } from "zod";
import { epochMs } from "@toolbox/shared";

export const TOOL_ID = "lifting";           // never rename once data exists

export const workoutSchema = z.object({
  exercise: z.string().min(1),
  sets: z.array(z.object({ reps: z.number().int(), weightKg: z.number() })),
  performedAt: epochMs,
});
export type Workout = z.infer<typeof workoutSchema>;
```

If the backend also needs the type, move it into `shared/src/` and export it.

## 2. Build the UI (`LiftingTool.tsx`, default export)

Build screens from the shared kit in `web/src/ui` so every tool looks the same
(see the design canvas linked in the README):

| Need | Use |
|---|---|
| Main action | `<Button>` (capsule; primary uses the tool's accent), `<IconButton label=… variant="glass\|primary\|bare">` |
| Filters / tabs | `<ChipGroup label=…>` + `<Chip selected onClick>` (segmented control) |
| Text input | `<TextField label=… hideLabel?>` |
| Rows of things | `<List>` + `<ListRow title meta leading trailing muted?>` |
| Done/not done | `<Checkbox checked onChange label>` |
| Grouping | `<Card>` (glass), `<SectionLabel>` |
| Header status | `<StatusPill>` from `components/ScreenHeader` |
| No data yet | `<EmptyState icon title>` |

The header (back button, tool tile, name), the accent colour and the
accent-lit wallpaper are provided by the tool shell, so don't add them
yourself. Put content on glass (`glass`, `glass-thin`, `glass-thick`
utilities or the components above), never straight on the wallpaper. Use
theme classes (`text-ink`, `text-muted`, `bg-accent`, `text-on-accent`,
`border-hairline`…), not raw Tailwind colours, and never accent-coloured text
on glass.

```tsx
const user = useUser();
const workouts = useMemo(() => toolCollection(user.uid, TOOL_ID, "workouts", workoutSchema), [user.uid]);
const { data } = useLiveQuery(useMemo(() => query(workouts, orderBy("performedAt", "desc")), [workouts]));
await addDoc(workouts, { exercise: "Squat", sets: [], performedAt: Date.now() });
```

`toolCollection` stores data at `users/{uid}/tools/lifting/workouts` (already
covered by the security rules) and validates every document with your schema.
The tool owns all URLs under `/tools/lifting/*`, so you can nest `<Routes>`
inside it for sub-pages.

## 3. Register it (`registry.ts`)

```ts
{
  id: "lifting",
  name: "Lifting",
  description: "Track sets, reps and PRs",
  icon: Dumbbell,                 // any lucide-react icon
  category: "health",             // productivity | health | finance | travel | other
  // accent: "rose",              // optional; defaults to the category's accent
  component: lazy(() => import("./lifting/LiftingTool")),
},
```

## 4. Notifications (optional)

```ts
import { scheduleReminder } from "@/lib/notifications";
await scheduleReminder(user.uid, {
  toolId: "lifting",
  title: "Leg day",
  body: "Squats at 6pm",
  url: "/tools/lifting",
  dueAt: someEpochMs,
});
```
The `dispatchReminders` function sends it within ~5 minutes of `dueAt` (needs
the Blaze plan). Tapping the notification opens `url`.

## 5. Indexes

A query that combines several `orderBy`/`where` fields needs a composite index.
Add it to `firestore.indexes.json`, or follow the link in the console error
while developing.
