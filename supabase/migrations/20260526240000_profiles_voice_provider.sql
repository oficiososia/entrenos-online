-- Add voice_provider preference to profiles.
-- 'server' (default) = OpenAI Whisper via our /api/voice/transcribe.
-- 'browser' = Web Speech API (client-side), fallback to server when unavailable.

alter table public.profiles
  add column if not exists voice_provider text not null default 'server';

alter table public.profiles
  drop constraint if exists profiles_voice_provider_chk;

alter table public.profiles
  add constraint profiles_voice_provider_chk
  check (voice_provider in ('server', 'browser'));

comment on column public.profiles.voice_provider is
  'Preferencia del usuario para dictado por voz: "server" (Whisper backend) o "browser" (Web Speech API).';
