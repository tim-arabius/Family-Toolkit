import { firstName, personColor } from "@/lib/people";

export function Avatar({
  uid,
  name,
  order = [],
  size = 28,
}: {
  uid: string;
  name: string;
  order?: string[];
  size?: number;
}) {
  return (
    <span
      aria-hidden="true"
      title={name}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-extrabold text-on-accent ring-2 ring-ground"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.45), background: personColor(uid, order) }}
    >
      {(firstName(name) || "?").charAt(0).toUpperCase()}
    </span>
  );
}

export function AvatarStack({
  people,
  order,
  size = 28,
}: {
  people: { uid: string; name: string }[];
  order?: string[];
  size?: number;
}) {
  return (
    <span className="flex">
      {people.map((p, i) => (
        <span key={p.uid} style={{ marginLeft: i ? -size * 0.25 : 0 }}>
          <Avatar uid={p.uid} name={p.name} order={order} size={size} />
        </span>
      ))}
    </span>
  );
}
