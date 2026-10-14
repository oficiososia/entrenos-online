-- Funciones EN RESERVA (decisión del entrenador, 12-oct-2026).
--
-- Cuatro funciones de planificación construidas y nunca usadas —generar
-- semanas con IA, plantillas de plan, objetivos por periodo y semana de test;
-- sus tablas (ai_workout_proposals, plan_templates/template_blocks/
-- template_week_pattern, period_objectives, microcycle_tests) tenían 0 filas el
-- 14-oct— salen de la vista diaria. NO se borran: Ajustes › En reserva las
-- lista con un interruptor para volver a enseñar cada una donde estaba.
--
-- La preferencia es del ENTRENADOR y vive junto a la otra que ya tiene
-- (`profiles.voice_provider`). Se guarda la lista de las que él ha vuelto a
-- ENCENDER: vacía (el default) = todas ocultas. Las claves válidas las fija el
-- código (lib/ajustes/funciones-en-reserva.ts); una clave desconocida se
-- ignora al leer, así que no hace falta un CHECK que haya que migrar cada vez
-- que el catálogo cambie.
--
-- Sin RLS nueva: `profiles_update_own` ya deja a cada uno escribir su fila y
-- `profiles_select_own` leerla. El código funciona igual ANTES de aplicar esto
-- (lee 42703 como «todo oculto»).
--
-- SIN APLICAR. Ensayo:
--   begin;
--   \i 20261014120000_profiles_funciones_en_reserva.sql
--   select id, funciones_en_reserva_visibles from public.profiles;
--   rollback;

alter table public.profiles
  add column if not exists funciones_en_reserva_visibles text[] not null default '{}'::text[];

comment on column public.profiles.funciones_en_reserva_visibles is
  'Funciones en reserva que el entrenador ha vuelto a mostrar (Ajustes › En reserva). Vacío = todas ocultas. Claves: generar_semanas_ia, plantillas, objetivos_periodo, semana_test (catálogo en lib/ajustes/funciones-en-reserva.ts).';
