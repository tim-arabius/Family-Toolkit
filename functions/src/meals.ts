/**
 * Meals AI: read a recipe from a link, and find real recipes from a description.
 *
 * Links are read without AI when the page has schema.org Recipe data (most recipe sites do).
 * Otherwise, and for finding recipes, the provider chosen in config/meals is used: Gemini
 * (free tier, Google Search grounding) or Claude (web search). Both keys live in the
 * write-only config/integrations doc, so one key serves everyone and nobody can read it back.
 */
import Anthropic from "@anthropic-ai/sdk";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import {
  draftFromAi,
  mealsConfigSchema,
  pageText,
  parseAiJson,
  recipeFromHtml,
  siteOf,
  type AiProvider,
  type FindRecipesRequest,
  type FindRecipesResponse,
  type FoundRecipe,
  type MealsAiStatus,
  type MealsConfig,
  type RecipeFromUrlRequest,
  type RecipeFromUrlResponse,
} from "@toolbox/shared";
import { requireApproved } from "./travel.js";

const opts = { timeoutSeconds: 180, memory: "512MiB" as const };
const GEMINI_FALLBACK = "gemini-2.5-flash";

async function settings(): Promise<{
  cfg: MealsConfig;
  geminiKey?: string;
  claudeKey?: string;
  keys: FirebaseFirestore.DocumentSnapshot;
}> {
  const db = getFirestore();
  const [meals, keys] = await Promise.all([
    db.doc("config/meals").get(),
    db.doc("config/integrations").get(),
  ]);
  return {
    cfg: mealsConfigSchema.parse(meals.data() ?? {}),
    geminiKey: (keys.get("geminiKey") as string | undefined) || undefined,
    claudeKey: (keys.get("claudeKey") as string | undefined) || undefined,
    keys,
  };
}

// ---- Providers ------------------------------------------------------------------------------

interface Ask {
  prompt: string;
  /** Let the model search the web. */
  search?: boolean;
  /** Let the model open a specific URL (when we couldn't fetch it ourselves). */
  fetchUrl?: boolean;
}

class AiError extends Error {}

async function askGemini(key: string, model: string, a: Ask): Promise<string> {
  const tools: object[] = [];
  if (a.search) tools.push({ google_search: {} });
  if (a.fetchUrl) tools.push({ url_context: {} });
  const call = (m: string) =>
    fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: a.prompt }] }],
          ...(tools.length ? { tools } : {}),
          generationConfig: { temperature: 0.3 },
        }),
      },
    );
  let res = await call(model);
  // An unknown or retired model name: fall back to a long-lived one.
  if (res.status === 404 && model !== GEMINI_FALLBACK)
    res = await call(GEMINI_FALLBACK);
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    const body = await res.text();
    logger.warn("Gemini refused", {
      status: res.status,
      body: body.slice(0, 500),
    });
    if (/API key|PERMISSION_DENIED|API_KEY/i.test(body))
      throw new AiError(
        "The Gemini key was refused. Check it in Meals settings.",
      );
    throw new AiError("Gemini couldn't handle that request.");
  }
  if (res.status === 429)
    throw new AiError(
      "Gemini's free limit is used up for now. Try again in a minute, or later today.",
    );
  if (!res.ok) {
    logger.warn("Gemini error", { status: res.status });
    throw new AiError("Gemini is unavailable right now.");
  }
  const body = (await res.json()) as {
    candidates?: {
      content?: { parts?: { text?: string }[] };
      finishReason?: string;
    }[];
    promptFeedback?: { blockReason?: string };
  };
  const text = (body.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("");
  if (!text)
    throw new AiError(
      body.promptFeedback?.blockReason
        ? "Gemini declined that one."
        : "Gemini returned nothing.",
    );
  return text;
}

async function askClaude(key: string, model: string, a: Ask): Promise<string> {
  const client = new Anthropic({ apiKey: key });
  const tools: Anthropic.Beta.Messages.BetaToolUnion[] = [];
  if (a.search)
    tools.push({
      type: "web_search_20260209",
      name: "web_search",
      max_uses: 5,
    });
  if (a.fetchUrl)
    tools.push({ type: "web_fetch_20260209", name: "web_fetch", max_uses: 2 });
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    { role: "user", content: a.prompt },
  ];
  try {
    // Server tools can pause a long turn; send it back to let it carry on.
    for (let round = 0; round < 5; round++) {
      const res = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        ...(tools.length ? { tools } : {}),
        messages,
      });
      if (res.stop_reason === "refusal")
        throw new AiError("Claude declined that one.");
      if (res.stop_reason === "pause_turn") {
        messages.splice(1, messages.length - 1, {
          role: "assistant",
          content: res.content,
        });
        continue;
      }
      const text = res.content
        .map((b) => (b.type === "text" ? b.text : ""))
        .join("");
      if (!text) throw new AiError("Claude returned nothing.");
      return text;
    }
    throw new AiError("Claude took too long. Try again.");
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (
      e instanceof Anthropic.AuthenticationError ||
      e instanceof Anthropic.PermissionDeniedError
    )
      throw new AiError(
        "The Claude key was refused. Check it in Meals settings.",
      );
    if (e instanceof Anthropic.RateLimitError)
      throw new AiError("Claude's rate limit was hit. Try again in a minute.");
    if (e instanceof Anthropic.APIError) {
      logger.warn("Claude error", { status: e.status, message: e.message });
      if (e.status === 400 && /credit/i.test(e.message))
        throw new AiError("The Claude account is out of credit.");
      throw new AiError("Claude is unavailable right now.");
    }
    throw e;
  }
}

async function ask(a: Ask): Promise<{ text: string; via: AiProvider }> {
  const { cfg, geminiKey, claudeKey } = await settings();
  const key = cfg.provider === "claude" ? claudeKey : geminiKey;
  if (!key) throw new HttpsError("failed-precondition", "no-key");
  try {
    const text =
      cfg.provider === "claude"
        ? await askClaude(key, cfg.claudeModel, a)
        : await askGemini(key, cfg.geminiModel, a);
    return { text, via: cfg.provider };
  } catch (e) {
    if (e instanceof AiError) throw new HttpsError("unavailable", e.message);
    logger.error("AI call failed", e);
    throw new HttpsError("internal", "The AI call failed.");
  }
}

// ---- Fetching pages -------------------------------------------------------------------------

/** Public http(s) pages only: no localhost, internal names or IP literals. */
function safeUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const h = u.hostname.toLowerCase();
  if (
    !h.includes(".") ||
    /^[\d.]+$/.test(h) ||
    h.includes(":") ||
    h.startsWith("[")
  )
    return null;
  if (
    /(^|\.)(localhost|internal|local|google\.internal)$/.test(h) ||
    h === "metadata.google.internal"
  )
    return null;
  return u;
}

async function fetchPage(
  url: URL,
): Promise<{ html: string; url: string } | null> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
      headers: {
        "user-agent":
          "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36",
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en",
      },
    });
    if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "html"))
      return null;
    const html = (await res.text()).slice(0, 3_000_000);
    return { html, url: res.url || url.toString() };
  } catch (e) {
    logger.info("Fetch failed", { url: url.toString(), error: String(e) });
    return null;
  }
}

const recipeJsonShape = `{"title": string, "servings": number, "totalMinutes": number|null, "mealTypes": ("breakfast"|"lunch"|"dinner")[], "imageUrl": string|null, "ingredients": string[] (one line each, exactly as written, e.g. "2 tbsp olive oil"), "steps": string[] (one step each, in order)}`;

// ---- Callables --------------------------------------------------------------------------------

/** M4 · Add from a link: read the recipe on a page into the library's format. */
export const recipeFromUrl = onCall<RecipeFromUrlRequest, Promise<RecipeFromUrlResponse>>(opts, async (req) => {
  await requireApproved(req.auth);
  return readRecipeFromUrl(String(req.data?.url ?? ""));
});

/** A recipe from a web page: its schema.org data when it has some, otherwise read by the AI. */
export async function readRecipeFromUrl(raw: string): Promise<RecipeFromUrlResponse> {
  const url = safeUrl(raw);
  if (!url) throw new HttpsError("invalid-argument", "That doesn't look like a web link.");
  const page = await fetchPage(url);
  if (page) {
    const recipe = recipeFromHtml(page.html, page.url);
    if (recipe) return { recipe, via: "page" };
  }
  // No recipe data (or the site blocked us): let the AI read it.
  const prompt = page
    ? `Below is the text of a recipe web page (${page.url}). Extract the recipe. Keep the original wording and amounts; leave out the life story, ads and comments.\n\nReply with only JSON: ${recipeJsonShape}\nIf there's no recipe on the page, reply {"title": ""}.\n\nPAGE TEXT:\n${pageText(page.html)}`
    : `Open this recipe page and extract the recipe: ${url.toString()}\nKeep the original wording and amounts; leave out the life story, ads and comments.\n\nReply with only JSON: ${recipeJsonShape}\nIf you can't open it or there's no recipe, reply {"title": ""}.`;
  const { text, via } = await ask({ prompt, fetchUrl: !page });
  const recipe = draftFromAi(parseAiJson(text), page?.url ?? url.toString());
  if (!recipe) throw new HttpsError("not-found", "Couldn't find a recipe on that page.");
  return { recipe, via };
}

/** M4 · Describe it: find real, published recipes that match. */
export const findRecipes = onCall<
  FindRecipesRequest,
  Promise<FindRecipesResponse>
>(opts, async (req) => {
  await requireApproved(req.auth);
  const description = String(req.data?.description ?? "")
    .trim()
    .slice(0, 500);
  if (description.length < 3)
    throw new HttpsError("invalid-argument", "Describe the meal first.");
  const prompt = `Search the web for real, published recipes matching this request: "${description}".
Pick the 3 best matches from reputable recipe sites (prefer pages with full ingredient lists). Only include recipes you actually found in search results, with their exact page URLs. Don't invent recipes or URLs.

Reply with only a JSON array:
[{"title": string, "url": string, "site": string, "summary": string (one short sentence on why it fits), "totalMinutes": number|null, "servings": number|null}]`;
  const { text, via } = await ask({ prompt, search: true });
  const raw = parseAiJson(text);
  const list = (Array.isArray(raw) ? raw : []) as Record<string, unknown>[];
  const candidates: FoundRecipe[] = list
    .map((r) => ({
      title: String(r.title ?? "").slice(0, 140),
      url: String(r.url ?? ""),
      site: String(r.site ?? ""),
      summary: String(r.summary ?? "").slice(0, 240),
      totalMinutes:
        Number(r.totalMinutes) > 0 ? Math.round(Number(r.totalMinutes)) : null,
      servings: Number(r.servings) > 0 ? Math.round(Number(r.servings)) : null,
    }))
    .filter((r) => r.title && safeUrl(r.url))
    .slice(0, 5);
  // Only keep pages that really exist (models sometimes get a URL slightly wrong).
  const checked = await Promise.all(
    candidates.map(async (c) => {
      const page = await fetchPage(safeUrl(c.url)!);
      if (!page) return null;
      const found = recipeFromHtml(page.html, page.url);
      return {
        ...c,
        url: page.url,
        site: c.site || siteOf(page.url),
        title: found?.title || c.title,
        totalMinutes: found?.totalMinutes ?? c.totalMinutes,
        servings: found?.servings ?? c.servings,
      };
    }),
  );
  const results = checked.filter((c): c is FoundRecipe => !!c).slice(0, 3);
  // A site that blocks our check may still be fine: show unchecked ones rather than nothing.
  return { results: results.length ? results : candidates.slice(0, 3), via };
});

/** M9 · Which keys are set (never the keys), and optionally a quick test of the chosen AI. */
export const mealsAiStatus = onCall<{ test?: boolean }, Promise<MealsAiStatus>>(
  opts,
  async (req) => {
    await requireApproved(req.auth);
    const { cfg, geminiKey, claudeKey, keys } = await settings();
    const key = (name: "gemini" | "claude", set: boolean) => ({
      set,
      setBy: (keys.get(`${name}SetBy`) as string | undefined) ?? null,
      setAt: (keys.get(`${name}SetAt`) as number | undefined) ?? null,
    });
    const status: MealsAiStatus = {
      provider: cfg.provider,
      gemini: key("gemini", !!geminiKey),
      claude: key("claude", !!claudeKey),
    };
    if (req.data?.test) {
      try {
        const { text } = await ask({
          prompt: 'Reply with only this JSON: {"ok": true}',
        });
        const ok = (parseAiJson(text) as { ok?: boolean } | null)?.ok === true;
        status.test = {
          ok,
          message: ok ? "Working" : "Answered, but not as expected",
        };
      } catch (e) {
        const msg =
          e instanceof HttpsError
            ? e.message === "no-key"
              ? "No key set"
              : e.message
            : "Failed";
        status.test = { ok: false, message: msg };
      }
    }
    return status;
  },
);
