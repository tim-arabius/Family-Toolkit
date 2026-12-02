import { HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import { ToolError, type Ctx } from "./context.js";

type Shape = Record<string, z.ZodType>;

/** A tool's answer: a short summary for the person, plus the data as JSON for the assistant. */
export interface Answer {
  summary: string;
  data?: unknown;
}

/** Register a tool; errors meant for the assistant come back as tool errors, not crashes. */
export function addTool<S extends Shape>(
  server: McpServer,
  ctx: Ctx,
  name: string,
  def: { title: string; description: string; input: S; readOnly?: boolean; destructive?: boolean },
  run: (args: z.infer<z.ZodObject<S>>) => Promise<Answer>,
) {
  server.registerTool(
    name,
    {
      title: def.title,
      description: def.description,
      inputSchema: def.input,
      annotations: {
        title: def.title,
        readOnlyHint: def.readOnly ?? false,
        destructiveHint: def.destructive ?? false,
        openWorldHint: false,
      },
    },
    (async (args: z.infer<z.ZodObject<S>>) => {
      try {
        const a = await run(args);
        const text = a.data === undefined ? a.summary : `${a.summary}\n\n${JSON.stringify(a.data, null, 1)}`;
        return { content: [{ type: "text" as const, text }] };
      } catch (e) {
        const known = e instanceof ToolError || e instanceof HttpsError;
        if (!known) logger.error("MCP tool failed", { name, uid: ctx.user.uid, error: String(e) });
        const text = known ? (e as Error).message : "Something went wrong in Toolbox. Try again.";
        return { content: [{ type: "text" as const, text }], isError: true };
      }
    }) as never,
  );
}
