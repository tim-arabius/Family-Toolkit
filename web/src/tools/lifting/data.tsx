import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { addDoc, deleteDoc, doc, onSnapshot, orderBy, query, setDoc } from "firebase/firestore";
import { useUser } from "@/auth/AuthProvider";
import { toolCollection, useLiveQuery, type WithId } from "@/lib/firestore";
import { allMovements, findMovement, slugify, type Movement, type MovementGroup } from "./lib/movements";
import { computeRecords, expandEntries, type MovementRecords } from "./lib/records";
import { fromKg, roundTo, toKg, type Unit } from "./lib/units";
import {
  defaultSettings,
  entrySchema,
  settingsSchema,
  TOOL_ID,
  type Entry,
  type LiftingSettings,
  estimateOptions,
} from "./model";

interface LiftingData {
  entries: WithId<Entry>[];
  loading: boolean;
  error: Error | null;
  settings: LiftingSettings;
  updateSettings: (patch: Partial<LiftingSettings>) => Promise<void>;
  /** Saves a lift; createdAt is stamped here. */
  addEntry: (entry: Omit<Entry, "createdAt">) => Promise<string>;
  deleteEntry: (id: string) => Promise<void>;
  records: Map<string, MovementRecords>;
  movements: Movement[];
  movement: (id: string) => Movement | undefined;
  /** Unit to show a lift in: the unit you last logged it in (kg for Olympic lifts, say), else your default. */
  unitFor: (movementId: string) => Unit;
}

const LiftingContext = createContext<LiftingData | null>(null);

/** One live subscription to the lifting log + settings, shared by every lifting screen. */
export function LiftingProvider({ children }: { children: ReactNode }) {
  const user = useUser();
  const entriesCol = useMemo(() => toolCollection(user.uid, TOOL_ID, "entries", entrySchema), [user.uid]);
  const settingsRef = useMemo(
    () => doc(toolCollection(user.uid, TOOL_ID, "settings", settingsSchema), "prefs"),
    [user.uid],
  );
  const {
    data: entries,
    loading,
    error,
  } = useLiveQuery(useMemo(() => query(entriesCol, orderBy("performedAt", "desc")), [entriesCol]));
  const [settings, setSettings] = useState<LiftingSettings>(defaultSettings);

  useEffect(
    () =>
      onSnapshot(
        settingsRef,
        (snap) => setSettings(snap.exists() ? snap.data() : defaultSettings),
        (err) => console.warn("Lifting settings unavailable", err),
      ),
    [settingsRef],
  );

  const updateSettings = useCallback(
    async (patch: Partial<LiftingSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next); // optimistic
      await setDoc(settingsRef, next);
    },
    [settings, settingsRef],
  );

  const value = useMemo<LiftingData>(() => {
    const custom = settings.customMovements;
    return {
      entries,
      loading,
      error,
      settings,
      updateSettings,
      addEntry: async (entry) => (await addDoc(entriesCol, { ...entry, createdAt: Date.now() })).id,
      deleteEntry: (id) => deleteDoc(doc(entriesCol, id)),
      records: computeRecords(expandEntries(entries), estimateOptions(settings)),
      movements: allMovements(custom),
      movement: (id) => findMovement(id, custom),
      unitFor: (id) => entries.find((e) => e.movementId === id)?.unit ?? settings.unit,
    };
  }, [entries, loading, error, settings, updateSettings, entriesCol]);

  return <LiftingContext.Provider value={value}>{children}</LiftingContext.Provider>;
}

export function useLifting(): LiftingData {
  const ctx = useContext(LiftingContext);
  if (!ctx) throw new Error("useLifting must be used inside <LiftingProvider>");
  return ctx;
}

export type OneRmSource = "max" | "estimate";

/**
 * The 1RM used for percentages, in kg.
 * "max": the heavier of your heaviest logged lift and any 1RM you entered by hand.
 * "estimate": your best estimated 1RM (falls back to "max").
 */
export function oneRmBasisKg(
  data: Pick<LiftingData, "records" | "settings">,
  movementId: string,
  source: OneRmSource,
): number | null {
  const rec = data.records.get(movementId);
  const manual = data.settings.manualOneRmKg[movementId];
  const max = Math.max(rec?.heaviest.weightKg ?? 0, manual ?? 0) || null;
  if (source === "estimate") return Math.max(rec?.bestE1rm.e1rmKg ?? 0, max ?? 0) || null;
  return max;
}

/** The smallest jump you can make on the bar in `unit` (two of the smallest plate). */
export function loadStep(settings: LiftingSettings, unit: Unit): number {
  const plates = unit === "lb" ? settings.platesLb : settings.platesKg;
  const smallest = plates.length ? Math.min(...plates) : unit === "lb" ? 2.5 : 0.5;
  return smallest * 2;
}

/** Weight (in `unit`) for a percentage of a kg 1RM, rounded to something you can load. */
export function percentToWeight(oneRmKg: number, percent: number, unit: Unit, settings: LiftingSettings): number {
  return roundTo(fromKg((oneRmKg * percent) / 100, unit), loadStep(settings, unit));
}

export function weightToPercent(weight: number, unit: Unit, oneRmKg: number): number {
  return (toKg(weight, unit) / oneRmKg) * 100;
}

/** Movements to offer first: your favorites, then anything else logged recently. */
export function quickMovements(data: Pick<LiftingData, "entries" | "movements" | "settings">, limit = 12): Movement[] {
  const byId = new Map(data.movements.map((m) => [m.id, m]));
  const out: Movement[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    const m = byId.get(id);
    if (m && !seen.has(id)) {
      seen.add(id);
      out.push(m);
    }
  };
  data.settings.favorites.forEach(add);
  data.entries.forEach((e) => add(e.movementId));
  return out.slice(0, limit);
}

/**
 * Add a custom lift (or reuse an existing one with the same name) and star it.
 * Returns the movement ID.
 */
export async function addCustomMovement(
  data: Pick<LiftingData, "movements" | "settings" | "updateSettings">,
  name: string,
  group: MovementGroup = "custom",
): Promise<string> {
  const clean = name.trim().replace(/\s+/g, " ");
  const existing = data.movements.find((m) => m.name.toLowerCase() === clean.toLowerCase());
  const id = existing?.id ?? `custom-${slugify(clean)}`;
  const favorites = data.settings.favorites.includes(id) ? data.settings.favorites : [...data.settings.favorites, id];
  await data.updateSettings({
    favorites,
    customMovements: existing
      ? data.settings.customMovements
      : [...data.settings.customMovements, { id, name: clean, group }],
  });
  return id;
}

export function useFavorites() {
  const { settings, updateSettings } = useLifting();
  const favorites = settings.favorites;
  return {
    favorites,
    isFavorite: (id: string) => favorites.includes(id),
    toggleFavorite: (id: string) =>
      updateSettings({
        favorites: favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id],
      }),
  };
}
