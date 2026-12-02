import { useEffect, useState } from "react";
import {
  collection,
  onSnapshot,
  type CollectionReference,
  type DocumentData,
  type FirestoreDataConverter,
  type Query,
} from "firebase/firestore";
import type { z } from "zod";
import { paths } from "@toolbox/shared";
import { db } from "@/firebase";

export type WithId<T> = T & { id: string };

/** Validates every document read from Firestore against a zod schema. */
export function zodConverter<T extends DocumentData>(schema: z.ZodType<T>): FirestoreDataConverter<T> {
  return {
    toFirestore: (value) => value as DocumentData,
    fromFirestore: (snapshot, options) => schema.parse(snapshot.data(options)),
  };
}

/**
 * A typed, validated collection that belongs to a tool:
 *   users/{uid}/tools/{toolId}/{name}
 */
export function toolCollection<T extends DocumentData>(
  uid: string,
  toolId: string,
  name: string,
  schema: z.ZodType<T>,
): CollectionReference<T> {
  return collection(db, paths.toolCollection(uid, toolId, name)).withConverter(zodConverter(schema));
}

export interface LiveQuery<T> {
  data: T[];
  loading: boolean;
  error: Error | null;
}

/**
 * Subscribe to a query in real time. Pass a memoised query (useMemo) so the
 * subscription isn't recreated on every render.
 */
export function useLiveQuery<T>(query: Query<T> | null): LiveQuery<WithId<T>> {
  const [state, setState] = useState<LiveQuery<WithId<T>>>({ data: [], loading: true, error: null });

  useEffect(() => {
    if (!query) return;
    return onSnapshot(
      query,
      (snap) => setState({ data: snap.docs.map((d) => ({ ...d.data(), id: d.id })), loading: false, error: null }),
      (error) => setState((s) => ({ ...s, loading: false, error })),
    );
  }, [query]);

  return state;
}
