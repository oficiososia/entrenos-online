-- Revertido: el eje "semana" NO existe en el modelo del entrenador. Los 10
-- peldanos (workouts.variation_index) de cada celda YA SON la progresion:
-- mismo volumen en zona, formas distintas, de la mas troceada (arriba) a la
-- mas continua/dura (abajo, "la que se hace poco"). Confirmado por el coach
-- contra su Excel original. La tabla se creo vacia y sin consumidores.
drop policy if exists "workout_week_steps_write_coach" on public.workout_week_steps;
drop policy if exists "workout_week_steps_read_authenticated" on public.workout_week_steps;
drop table if exists public.workout_week_steps;
drop function if exists public.fn_workout_week_step_writable(integer);