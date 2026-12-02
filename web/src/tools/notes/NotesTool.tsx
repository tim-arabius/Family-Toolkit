import { useMemo, useState, type FormEvent } from "react";
import { addDoc, deleteDoc, doc, orderBy, query, updateDoc } from "firebase/firestore";
import { Pin, PinOff, Plus, StickyNote, Trash2 } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { toolCollection, useLiveQuery } from "@/lib/firestore";
import { Chip, ChipGroup, EmptyState, IconButton, List, ListRow, TextField } from "@/ui";
import { noteSchema, TOOL_ID, type Note } from "./model";

type Filter = "all" | "pinned";

/**
 * Example tool. Shows the standard pattern: typed collection + live query,
 * and the shared UI kit (filters, add field, list, empty state).
 */
export default function NotesTool() {
  const user = useUser();
  const notes = useMemo(() => toolCollection(user.uid, TOOL_ID, "items", noteSchema), [user.uid]);
  const { data, loading, error } = useLiveQuery(
    useMemo(() => query(notes, orderBy("pinned", "desc"), orderBy("updatedAt", "desc")), [notes]),
  );
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const visible = filter === "pinned" ? data.filter((n) => n.pinned) : data;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    const now = Date.now();
    const note: Note = { text: trimmed, pinned: false, createdAt: now, updatedAt: now };
    setText("");
    await addDoc(notes, note);
  };

  return (
    <>
      <ChipGroup label="Filter notes">
        <Chip selected={filter === "all"} onClick={() => setFilter("all")}>
          All
        </Chip>
        <Chip selected={filter === "pinned"} onClick={() => setFilter("pinned")}>
          Pinned
        </Chip>
      </ChipGroup>

      <form onSubmit={add} className="flex items-end gap-2.5">
        <TextField
          label="New note"
          hideLabel
          className="flex-1"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a note…"
        />
        <IconButton label="Add note" variant="primary" type="submit" className="size-[50px]">
          <Plus className="size-[22px]" strokeWidth={2.4} />
        </IconButton>
      </form>

      {error && <p className="text-danger">{error.message}</p>}

      {!loading && visible.length === 0 ? (
        <EmptyState icon={StickyNote} title="Nothing here">
          Add a note above{filter === "pinned" ? ", or pin one" : ""}.
        </EmptyState>
      ) : (
        <List>
          {visible.map((note) => (
            <ListRow
              key={note.id}
              title={<span className="whitespace-pre-wrap">{note.text}</span>}
              meta={new Date(note.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
              trailing={
                <>
                  <IconButton
                    label={note.pinned ? "Unpin" : "Pin"}
                    variant="bare"
                    className={note.pinned ? "text-ink" : ""}
                    onClick={() => updateDoc(doc(notes, note.id), { pinned: !note.pinned, updatedAt: Date.now() })}
                  >
                    {note.pinned ? <PinOff className="size-[18px]" /> : <Pin className="size-[18px]" />}
                  </IconButton>
                  <IconButton label="Delete" variant="bare" onClick={() => deleteDoc(doc(notes, note.id))}>
                    <Trash2 className="size-[18px]" />
                  </IconButton>
                </>
              }
            />
          ))}
        </List>
      )}
    </>
  );
}
