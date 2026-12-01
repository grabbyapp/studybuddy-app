// Supabase Edge Function: turns note text into flashcards with AI.
//
// FREE option (recommended): Google Gemini free tier, no credit card needed.
//   1. Get a free key at https://aistudio.google.com/apikey
//   2. supabase secrets set GEMINI_API_KEY=your-key
//   3. supabase functions deploy generate-cards
//   4. In app/config.js set AI_CARDS: true
//
// PAID option: set ANTHROPIC_API_KEY instead (used only if GEMINI_API_KEY is not set).
//
// Keys stay on the server and are never put in the app files.
// If the AI is busy, over its free limit or down, the app falls back to its built-in card maker.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Set ALLOWED_ORIGINS as a Supabase secret, e.g.
//   supabase secrets set ALLOWED_ORIGINS=https://your-site.netlify.app,http://localhost:8000
// When it is unset only local development origins are accepted.
const CONFIGURED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

const MAX_CHARS = 15000;      // limit per request
const DAILY_LIMIT = 30;       // enforced atomically by consume_ai_credit() in the database

function originAllowed(origin: string) {
  if (!origin) return true;             // native clients / same-origin server calls send no Origin
  if (CONFIGURED_ORIGINS.includes(origin.replace(/\/$/, ""))) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$|^capacitor:\/\/localhost$|^(https:\/\/)?[^/]+\.androidplatform\.net$/.test(origin);
}
function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": originAllowed(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (!originAllowed(req.headers.get("origin") ?? "")) {
    return json({ error: "Origin not allowed", fallback: true }, 403, req);
  }

  try {
    // 1. Who is calling? (Supabase checks the login token)
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? req.headers.get("apikey") ?? "",
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
    );
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ error: "Not signed in" }, 401, req);

    // 2. Server-side per-student opt-in (never trust a client flag)
    const { data: profile } = await supabase.from("profiles")
      .select("ai_opt_in").eq("id", user.id).maybeSingle();
    if (!profile?.ai_opt_in) {
      return json({ error: "Smart AI cards are off. Turn them on in Settings.", fallback: true }, 403, req);
    }

    // 3. Atomic daily limit (the audit row is written inside the RPC)
    const { data: allowed, error: quotaError } = await supabase.rpc("consume_ai_credit");
    if (quotaError) return json({ error: quotaError.message, fallback: true }, 500, req);
    if (!allowed) return json({ error: "Daily AI limit reached", fallback: true }, 429, req);

    const { text, language, count: wanted = 20 } = await req.json();
    if (!text || String(text).trim().length < 20) return json({ error: "Not enough text" }, 400, req);

    const prompt = buildPrompt(String(text).slice(0, MAX_CHARS), cleanLang(language), Math.min(Number(wanted) || 20, 40));

    // 4. Ask the AI (Gemini free first, Claude if that's the key you set).
    //    The quota credit was already consumed by consume_ai_credit() above.
    const raw = Deno.env.get("GEMINI_API_KEY") ? await gemini(prompt) : await claude(prompt);
    const cards = parseCards(raw);
    if (!cards.length) return json({ error: "AI returned no cards", fallback: true }, 502, req);

    return json({ cards }, 200, req);
  } catch (e) {
    return json({ error: String(e?.message ?? e), fallback: true }, 500, req);
  }
});

// the language the student picked in the app ("auto" = same as the notes)
function cleanLang(l: unknown) {
  const v = String(l ?? "auto").replace(/[^\p{L} ()+/-]/gu, "").trim().slice(0, 40);
  return v && v.toLowerCase() !== "auto" ? v : "auto";
}

function buildPrompt(notes: string, language: string, n: number) {
  const lang = language === "auto"
    ? `Write the cards in the SAME language as the notes (English, Filipino/Tagalog, or Taglish). Do NOT translate unless asked.`
    : language === "Taglish"
      ? `Write every question and answer in natural Taglish (how Filipino students actually review), keeping technical terms accurate.`
      : `Write every question and answer in ${language}, translating accurately while keeping official technical/scientific terms intact.`;
  return `You are an elite exam-prep teacher turning a student's raw study notes into high-retention flashcards.

LANGUAGE: ${lang}

Create up to ${n} high-yield flashcards covering the MOST testable concepts in the NOTES.

Rules:
- Use ONLY facts explicitly supported by the NOTES. Never invent dates, laws, formulas, or names.
- Silently repair scanning/OCR mistakes (broken hyphenated words, misread letters like | vs I, jagged line breaks, messy tables).
- Front: one clear, self-contained question that never leaks the answer and never uses vague words like "it", "this", or "the above".
- Back: crisp, accurate answer (ideally 2–20 words). No "Answer:" prefix.
- Mix recall and understanding where the notes allow:
  1) Core definitions & acronyms
  2) Who proposed/discovered/authored what, and key dates/laws
  3) Formulas & step-by-step sequences
  4) Compare & contrast ("How does X differ from Y?")
  5) Cause & effect / why / when
  6) Short applied scenario questions ("Which concept applies when…?") when helpful
- Never repeat the same fact twice. Ignore page numbers, headers/footers, and trivial filler.
- Follow the LANGUAGE rule above for every single card.

Reply with ONLY a valid JSON array (no markdown fences, no commentary):
[{"front":"question","back":"answer"}]

NOTES:
"""
${notes}
"""`;
}

async function gemini(prompt: string) {
  const models = [Deno.env.get("GEMINI_MODEL"), "gemini-flash-lite-latest", "gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"].filter(Boolean) as string[];
  let last = "";
  const started = Date.now();
  const call = async (model: string, noThink: boolean, ms: number) => {
    const generationConfig: Record<string, unknown> = { temperature: 0.3, responseMimeType: "application/json", maxOutputTokens: 8192 };
    if (noThink) generationConfig.thinkingConfig = { thinkingBudget: 0 }; // fast answers, no long "thinking"
    return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": Deno.env.get("GEMINI_API_KEY")! },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig }),
      signal: AbortSignal.timeout(ms),
    });
  };
  for (const model of models) {
    const left = 44000 - (Date.now() - started);          // stay under the app's 50 s limit
    if (left < 6000) break;
    try {
      const t0 = Date.now();
      let res = await call(model, true, Math.min(20000, left));
      console.log(`gemini ${model} -> ${res.status} in ${Date.now() - t0}ms`);
      if (res.status === 400) {                            // model doesn't accept thinkingConfig: retry plain
        const t = await res.text();
        console.log(`gemini ${model} 400 with thinkingConfig, retrying plain: ${t.slice(0, 200)}`);
        res = await call(model, false, Math.min(20000, 44000 - (Date.now() - started)));
        console.log(`gemini ${model} (plain) -> ${res.status}`);
      }
      if (res.ok) {
        const data = await res.json();
        const text = (data.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
        if (text.trim()) { console.log(`used ${model}, total ${Date.now() - started}ms`); return text; }
        last = "empty answer from " + model;
        continue;
      }
      last = `${res.status} ${await res.text()}`;
      console.log(`gemini ${model} failed: ${last.slice(0, 300)}`);
      if (![400, 403, 404, 429, 500, 503].includes(res.status)) break; // try the next model if this one is missing or busy
    } catch (e) {
      last = `${model}: ${String(e)}`;
      console.log("gemini attempt failed", last);                     // timed out: try the next (faster) model
    }
  }
  throw new Error("Gemini error: " + last.slice(0, 300));
}

async function claude(prompt: string) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("No AI key set. Run: supabase secrets set GEMINI_API_KEY=...");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("CARD_MODEL") ?? "claude-3-5-haiku-latest",
      max_tokens: 4000,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error("Claude error: " + (await res.text()).slice(0, 300));
  const data = await res.json();
  return data.content?.[0]?.text ?? "[]";
}

function parseCards(raw: string) {
  const cleaned = String(raw || "")
    .replace(/```(?:json)?/gi, "")
    .replace(/,\s*([}\]])/g, "$1")
    .trim();
  const match = cleaned.match(/\[[\s\S]*\]/);
  let parsed: any = [];
  try {
    parsed = JSON.parse(match ? match[0] : cleaned);
    if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.cards)) parsed = parsed.cards;
  } catch { parsed = []; }
  const seen = new Set<string>();
  return (Array.isArray(parsed) ? parsed : [])
    .filter((c) => c && c.front && c.back)
    .map((c) => ({ front: String(c.front).trim().slice(0, 400), back: String(c.back).trim().slice(0, 400) }))
    .filter((c) => {
      if (c.front.length < 4 || !c.back.length) return false;
      const k = c.front.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 40);
}

function json(body: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req ?? new Request("http://localhost")), "content-type": "application/json" } });
}
