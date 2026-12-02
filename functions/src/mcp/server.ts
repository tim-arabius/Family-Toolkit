/**
 * The Claude connector: one HTTPS function behind Hosting rewrites on the app's own domain.
 *   /mcp                 MCP (Streamable HTTP, stateless: one server per request)
 *   /.well-known/…       OAuth metadata
 *   /oauth/…             sign-in (see oauth.ts)
 */
import { onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import {
  authorizationServerMetadata,
  authorize,
  baseUrl,
  protectedResourceMetadata,
  register,
  tokenEndpoint,
  verifyAccess,
  type McpUser,
} from "./oauth.js";
import { makeCtx } from "./context.js";
import { travelTools } from "./travel.js";
import { mealsTools } from "./meals.js";
import { shoppingTools } from "./shopping.js";
import { liftingTools } from "./lifting.js";
import { documentTools } from "./documents.js";
import { todoTools } from "./todos.js";

const INSTRUCTIONS = `Toolbox is the person's own app (shared with their household) for to-dos, travel, meal planning, shopping lists and lifting.
You act as them: you see and change only what they can in the app.
- Find ids with the list tools (list_trips, list_weeks, list_recipes, list_shopping_lists) before using them; don't guess ids.
- Times on trips are local at each place ("YYYY-MM-DDTHH:mm"). Use lookup_flight for flight details when you have a flight number and date.
- Meal planning: check list_recipes first (avoid recent repeats via last_planned); add new recipes with add_recipe, keeping the source_url of real recipes. Plan with set_meals. Before send_week_to_list, show week_shopping and ask what they already have.
- Documents: wallet entries (passports, visas…) and trip documents/tickets hold details and numbers; photos and PDFs are added in the app. Reuse a wallet document on a trip with attach_wallet_document.
- You can delete single things (a plan on a trip, a to-do, a meal, a list item, a logged lift, a recipe or document they added), never whole trips, weeks or lists.
- After changing something, give the link the tool returns so they can open it in the app.`;

function buildServer(user: McpUser, base: string): McpServer {
  const server = new McpServer({ name: "toolbox", title: "Toolbox", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  const ctx = makeCtx(user, base);
  travelTools(server, ctx);
  mealsTools(server, ctx);
  shoppingTools(server, ctx);
  liftingTools(server, ctx);
  documentTools(server, ctx);
  todoTools(server, ctx);
  return server;
}

async function mcp(req: Request, res: Response) {
  const base = baseUrl(req);
  if (req.method !== "POST") return res.status(405).set("Allow", "POST").json({ error: "Use POST." });
  const user = await verifyAccess(req.headers.authorization);
  if (!user) {
    const hadToken = !!req.headers.authorization;
    return res
      .status(401)
      .set(
        "WWW-Authenticate",
        `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"${hadToken ? ', error="invalid_token"' : ""}`,
      )
      .json({ error: "unauthorized" });
  }
  const server = buildServer(user, base);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

export const toolboxMcp = onRequest({ timeoutSeconds: 60, memory: "512MiB", cors: false }, async (req, res) => {
  const path = req.path.replace(/\/+$/, "") || "/";
  try {
    if (path === "/mcp") return void (await mcp(req, res));
    if (path.startsWith("/.well-known/oauth-protected-resource")) return protectedResourceMetadata(req, res);
    if (path.startsWith("/.well-known/oauth-authorization-server") || path.startsWith("/.well-known/openid-configuration"))
      return authorizationServerMetadata(req, res);
    if (path === "/oauth/register" && req.method === "POST") return void (await register(req, res));
    if (path === "/oauth/authorize" && req.method === "GET") return void (await authorize(req, res));
    if (path === "/oauth/token" && req.method === "POST") return void (await tokenEndpoint(req, res));
    res.status(404).json({ error: "not_found" });
  } catch (e) {
    logger.error("toolboxMcp failed", { path, error: String(e) });
    if (!res.headersSent) res.status(500).json({ error: "server_error" });
  }
});
