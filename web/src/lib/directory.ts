import { useEffect, useState } from "react";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { directoryEntrySchema, type DirectoryEntry } from "@toolbox/shared";
import { db } from "@/firebase";

/** Approved people who have signed in (directory/{email}), so tools can share with them by email. */
export function useDirectory() {
  const [people, setPeople] = useState<(DirectoryEntry & { email: string })[]>([]);
  useEffect(() => {
    void getDocs(collection(db, "directory"))
      .then((snap) =>
        setPeople(
          snap.docs.flatMap((d) => {
            const r = directoryEntrySchema.safeParse(d.data());
            return r.success ? [{ ...r.data, email: d.id }] : [];
          }),
        ),
      )
      .catch((err) => console.warn("Directory unavailable", err));
  }, []);
  return people;
}

/** Find an approved person by Google email. */
export async function lookupPerson(email: string): Promise<DirectoryEntry | null> {
  const snap = await getDoc(doc(db, "directory", email.trim().toLowerCase()));
  const r = directoryEntrySchema.safeParse(snap.data());
  return r.success ? r.data : null;
}
