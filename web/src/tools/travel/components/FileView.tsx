import { useEffect, useState } from "react";
import type { DocumentReference } from "firebase/firestore";
import { CloudOff, Check, Loader2 } from "lucide-react";
import type { FileRef } from "@toolbox/shared";
import { isOffline, makeOffline, readFile } from "../files";
import { Badge } from "./Chips";

/** Show stored images (works offline once cached). */
export function FileImages({
  parent,
  files,
  white = false,
}: {
  parent: DocumentReference;
  files: FileRef[];
  white?: boolean;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const key = files.map((f) => f.id).join(",");
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    void (async () => {
      try {
        for (const f of files) {
          const blob = await readFile(parent, f);
          made.push(URL.createObjectURL(blob));
          if (alive) setUrls([...made]);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parent.path, key]);

  if (error) return <p className="text-sm text-danger-ink">Couldn't open the file: {error}</p>;
  return (
    <div className="flex flex-col gap-3">
      {files.map((f, i) =>
        urls[i] ? (
          <img
            key={f.id}
            src={urls[i]}
            alt={f.name}
            className={`w-full rounded-2xl ${white ? "bg-white" : "bg-white/5"} object-contain`}
          />
        ) : (
          <div key={f.id} className="glass-thin flex h-40 items-center justify-center rounded-2xl text-sm text-muted">
            <Loader2 className="mr-2 size-4 animate-spin" /> Opening {f.name}…
          </div>
        ),
      )}
    </div>
  );
}

/** "Offline ✓" when every file is on this phone; otherwise downloads them. */
export function OfflineBadge({ parent, files }: { parent: DocumentReference; files: FileRef[] }) {
  const [state, setState] = useState<"checking" | "ready" | "saving" | "failed">("checking");
  const key = files.map((f) => f.id).join(",");
  useEffect(() => {
    let alive = true;
    void (async () => {
      if (await isOffline(parent, files)) return alive && setState("ready");
      if (alive) setState("saving");
      try {
        await makeOffline(parent);
        if (alive) setState((await isOffline(parent, files)) ? "ready" : "failed");
      } catch {
        if (alive) setState("failed");
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parent.path, key]);
  if (!files.length) return null;
  if (state === "ready")
    return (
      <Badge tone="ok">
        <Check className="size-3" strokeWidth={3} /> Offline
      </Badge>
    );
  if (state === "failed")
    return (
      <Badge tone="warn">
        <CloudOff className="size-3" /> Not saved yet
      </Badge>
    );
  return (
    <Badge tone="muted">
      <Loader2 className="size-3 animate-spin" /> Saving
    </Badge>
  );
}
