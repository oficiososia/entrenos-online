-- Contrato v1 del piloto de semántica (docs/specs/autoria-directa-entrenador/
-- semantica-progresiones-piloto.md §1): la semántica de la progresión de cada
-- celda, EN EL IDIOMA DEL COACH, para que el copiloto/MCP/Boceto B la
-- consuman sin re-deducirla.
--
-- Forma (jsonb, v:1): direccion ('hacia_continuo'|'rotacion') ·
-- volumen_zona ('constante'|'creciente') · esqueleto (lo que NO cambia) ·
-- perilla (frase de entrenador: "se funden los quinientos...") ·
-- linealidad {dureza, volumen, medidos, calculada_en} · confianza
-- ('alta'|'media'|'baja') · origen ('agente'|'coach') · flags (vocabulario
-- cerrado del piloto §3) · nota.
--
-- Autoridad: origen='coach' es canon y ningún re-clasificador lo pisa;
-- 'agente' es propuesta re-sembrable. Q1 del coach (2026-08-04): sin tercer
-- valor de volumen — los sobres fijos van como flag 'sin_cerrar' + confianza
-- baja hasta que él cierre esas columnas.

alter table public.workout_blocks
  add column if not exists progression_semantics jsonb;

comment on column public.workout_blocks.progression_semantics is
  'Semántica de la progresión de la celda en el idioma del coach (contrato v1 del piloto: direccion × volumen_zona + esqueleto + perilla + linealidad de dos corr + confianza + origen + flags). origen=coach es canon intocable; origen=agente es propuesta. NULL = celda aún sin semantizar.';