# The coach's assistant (free-text commands)

A coach writes or dictates a command in Hebrew, for example
"קבע לי אימון ליום שני בשעה 15:30 במיכה ושלח על זה התראה לכל המתאמנים שלי".
The assistant fills in every field of the action (title, date, time, duration, place with its saved Waze
link, places, price, repeat, group, trainees, note, message text) and shows it as an editable card.
Nothing is saved or sent until the coach taps "אישור וביצוע"; then the app runs the same calls as the
regular screens, so the same permissions and the same automatic notifications apply.

What it can do: create a session or a weekly series, move/change an upcoming session, cancel one,
send a message (all trainees, a group, one trainee, or the people booked to a session).
New and changed sessions already notify families automatically, so "ושלח התראה" does not send twice.

## Pieces
- `supabase/functions/coach-assistant/` — Edge Function. Reads the coach's context with the coach's own
  JWT (RLS applies), asks Claude for a JSON proposal (structured outputs), maps short refs back to ids.
  Trainee/session/group ids never go to the model; names of the coach's trainees do.
- `supabase/migrations/20261218100000_coach_assistant_usage.sql` — daily command count per coach
  (`coach_assistant_tick`, default 40/day). The command text is not stored.
- `src/studio/coach/Assistant.tsx` — the "עוזר" button and sheet (typing or the browser's Hebrew dictation).

## Turning it on (in this order)
1. Run the SQL file (Supabase SQL editor). It only adds one table and one function.
2. Anthropic Console (platform.claude.com) → API keys → create a key; set a monthly spend limit there.
3. Supabase → Edge Functions → Secrets: `ANTHROPIC_API_KEY` = the key.
   Optional: `ASSISTANT_MODEL` (default `claude-haiku-5-5`, under 1 agora per command; `claude-opus-5-5` is stronger and costs about 10 agorot),
   `ASSISTANT_DAILY_LIMIT` (default 40).
4. Deploy the function: `supabase functions deploy coach-assistant` (keep "Verify JWT" on).
5. Vercel/Render env: `VITE_COACH_ASSISTANT=1`, redeploy. Without it the button stays hidden.

## Tests
- `node scripts/test-coach-assistant.mjs` — context, refs, answer mapping (no network).
- `supabase/tests/test_coach_assistant_usage.sql` (in `run_all.sh`).
- `tools/studio-qa/flows-assistant.cjs` — browser flow on the QA database with the model's JSON canned.
