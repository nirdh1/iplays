/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_STUDIO?: string;
  /** '1' shows the coach's assistant (needs the coach-assistant Edge Function and its secret) */
  readonly VITE_COACH_ASSISTANT?: string;
}
