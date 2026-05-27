-- ai_workout_proposals: propuestas de la IA que el coach acepta/rechaza
create table public.ai_workout_proposals (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.ai_conversations(id) on delete set null,
  microcycle_id   uuid not null references public.microcycles(id) on delete cascade,
  workout_id      integer not null references public.workouts(id) on delete cascade,
  scheduled_date  date not null,
  scheduled_time  time without time zone,
  rationale       text,
  status          text not null default 'pending'
                  check (status in ('pending','accepted','rejected','expired')),
  assignment_id   uuid references public.workout_assignments(id) on delete set null,
  batch_id        uuid,
  created_at      timestamptz not null default now(),
  decided_at      timestamptz
);

create index ai_proposals_user_status_idx
  on public.ai_workout_proposals(user_id, status, created_at desc);
create index ai_proposals_batch_idx
  on public.ai_workout_proposals(batch_id);

alter table public.ai_workout_proposals enable row level security;

create policy "ai_proposals_owner" on public.ai_workout_proposals
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

comment on table public.ai_workout_proposals is
  'Propuestas generadas por la IA. Solo el coach puede aceptarlas (lo que crea el workout_assignment) o rechazarlas.';

-- ai_voice_transcripts: log de transcripciones de voz del coach
create table public.ai_voice_transcripts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.ai_conversations(id) on delete set null,
  duration_ms     integer,
  text            text not null,
  created_at      timestamptz not null default now()
);

alter table public.ai_voice_transcripts enable row level security;

create policy "ai_voice_transcripts_owner" on public.ai_voice_transcripts
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

comment on table public.ai_voice_transcripts is
  'Log de transcripciones de voz via Whisper (AI Gateway). Util para QA del MVP.';
