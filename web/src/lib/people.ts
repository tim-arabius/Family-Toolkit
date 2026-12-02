/** Stable colours and short names for people across tools. */
const palette = ["#38BDF8", "#FBBF24", "#A78BFA", "#34D399", "#FB7185", "#F472B6"];

export function personColor(uid: string, order: string[] = []): string {
  const i = order.indexOf(uid);
  if (i >= 0) return palette[i % palette.length]!;
  let h = 0;
  for (const c of uid) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length]!;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
