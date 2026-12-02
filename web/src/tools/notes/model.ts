import { z } from "zod";
import { epochMs } from "@toolbox/shared";

export const TOOL_ID = "notes";

export const noteSchema = z.object({
  text: z.string().min(1).max(5000),
  pinned: z.boolean().default(false),
  createdAt: epochMs,
  updatedAt: epochMs,
});
export type Note = z.infer<typeof noteSchema>;
