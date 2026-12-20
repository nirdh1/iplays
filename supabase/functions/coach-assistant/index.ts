// iplays — the coach's assistant (Supabase Edge Function, Deno).
//
// POST { business_id, text, history? } with the coach's own session (Authorization: Bearer <user JWT>).
// Reads the coach's context WITH THE COACH'S OWN PERMISSIONS (anon key + their JWT, so RLS applies),
// asks Claude to turn the free-text command into proposed actions, and returns them. It writes nothing
// except the daily command count: the app shows the proposal and runs it only after the coach confirms.
//
// Secrets (Supabase -> Edge Functions -> Secrets), never in the app:
//   ANTHROPIC_API_KEY   (required)
//   ASSISTANT_MODEL     (optional, default claude-haiku-5-5: under 1 agora per command; claude-opus-5-5 is stronger and costs more)
//   ASSISTANT_DAILY_LIMIT (optional, commands per coach per day, default 40)
//   SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase.
// Deploy: supabase functions deploy coach-assistant   (JWT verification stays ON)
import Anthropic from 'npm:@anthropic-ai/sdk@1.22.0';
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { SCHEMA, SYSTEM, buildContext, mapAnswer, type Business, type Group, type RawAnswer, type Session, type Trainee } from './prompt.ts';

const env = (name: string) => (Deno.env.get(name) ?? '').trim();
const MODEL = env('ASSISTANT_MODEL') || 'claude-haiku-5-5';
const LIMIT = Number(env('ASSISTANT_DAILY_LIMIT')) || 40;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
/** Errors the app understands: { error: code } with a Hebrew line shown by the app. */
const fail = (code: string, status: number) => json({ error: code }, status);

const anthropicKey = env('ANTHROPIC_API_KEY');
const claude = anthropicKey ? new Anthropic({ apiKey: anthropicKey, maxRetries: 1, timeout: 45_000 }) : null;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('method', 405);
  if (!claude) return fail('not_configured', 503);

  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/i.test(auth)) return fail('auth', 401);
  let input: { business_id?: unknown; text?: unknown; history?: unknown };
  try {
    input = await req.json();
  } catch {
    return fail('bad_request', 400);
  }
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  const businessId = typeof input.business_id === 'string' ? input.business_id : '';
  if (!text || text.length > 800 || !/^[0-9a-f-]{36}$/i.test(businessId)) return fail('bad_request', 400);
  // up to 3 earlier turns of this conversation (the coach answering a question)
  const history = (Array.isArray(input.history) ? input.history : [])
    .filter((h): h is { text: string; reply: string } => typeof h?.text === 'string' && typeof h?.reply === 'string')
    .slice(-3)
    .map((h) => ({ text: h.text.slice(0, 800), reply: h.reply.slice(0, 600) }));

  // the coach's own client: every read below goes through RLS / the RPCs' own checks
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await db.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return fail('auth', 401);

  // owner only: the owner is the one who creates sessions and sends messages
  const { data: biz } = await db.from('coaching_businesses')
    .select('id,name,sport,default_venue,default_minutes,default_price')
    .eq('id', businessId).eq('owner_id', user.id).maybeSingle();
  if (!biz) return fail('forbidden', 403);

  const tick = await db.rpc('coach_assistant_tick', { p_limit: LIMIT });
  if (tick.error) {
    console.error('coach-assistant tick', tick.error.message);
    return /limit/.test(tick.error.message ?? '') ? fail('daily_limit', 429) : fail('not_configured', 503);
  }

  const now = new Date();
  const [groups, roster, sessions] = await Promise.all([
    db.from('coaching_groups').select('id,name').eq('business_id', businessId).order('name'),
    db.rpc('studio_roster', { p_business: businessId }),
    db.from('coaching_sessions').select('id,title,starts_at,ends_at,venue,capacity,status,group_id,price,series_id')
      .eq('business_id', businessId)
      .gte('starts_at', new Date(now.getTime() - 120 * 86400000).toISOString())
      .lt('starts_at', new Date(now.getTime() + 60 * 86400000).toISOString())
      .order('starts_at').limit(800),
  ]);
  if (groups.error || roster.error || sessions.error) {
    console.error('coach-assistant context', groups.error?.message, roster.error?.message, sessions.error?.message);
    return fail('context', 500);
  }

  const ctx = buildContext({
    now, business: biz as Business, groups: (groups.data ?? []) as Group[],
    roster: (roster.data ?? []) as Trainee[], sessions: (sessions.data ?? []) as Session[],
  });

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: 'user', content: `<context>\n${ctx.text}\n</context>` },
  ];
  for (const h of history) {
    messages.push({ role: 'user', content: `<coach_command>\n${h.text}\n</coach_command>` });
    messages.push({ role: 'assistant', content: `(earlier answer) ${h.reply}` });
  }
  messages.push({ role: 'user', content: `<coach_command>\n${text}\n</coach_command>` });

  let answer: RawAnswer;
  try {
    // fallbacks: if a safety classifier declines on this model, the API retries on a fallback model
    // in the same call. Only the Opus/Sonnet 5.5 line has it; other models are called without it.
    const withFallback = /^claude-(opus|sonnet)-5-5$/.test(MODEL);
    const response = await claude.beta.messages.create({
      model: MODEL,
      max_tokens: 6000,
      ...(withFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA as unknown as Record<string, unknown> } },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages,
    });
    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') {
      console.error('coach-assistant stop', response.stop_reason);
      return fail('no_answer', 502);
    }
    const out = response.content.find((b) => b.type === 'text');
    if (!out || out.type !== 'text') return fail('no_answer', 502);
    answer = JSON.parse(out.text) as RawAnswer;
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.error('coach-assistant anthropic', e.status, e.message);
    if (e instanceof Anthropic.RateLimitError) return fail('busy', 503);
    if (e instanceof Anthropic.AuthenticationError) return fail('not_configured', 503);
    if (e instanceof SyntaxError) return fail('no_answer', 502);
    console.error('coach-assistant', e instanceof Error ? e.message : e);
    return fail('ai_error', 502);
  }

  const mapped = mapAnswer(answer, ctx.refs);
  return json({ ...mapped, left: tick.data });
});
