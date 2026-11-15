-- ============================================================================
-- 20261115120000 · Insignias: la ESCALERA de dificultad (cobre · plata · oro · platino · aurora)
-- spec docs/specs/grupo-social/insignias/DIFICULTAD.md
--
-- SIN APLICAR (la aplica el dueño). Copia idéntica en
-- docs/entregables/aplicar-en-supabase/18-insignias-dificultad.sql.
-- Parte del CHECK vivo de 20261109110000 (33 claves).
--
-- Qué hace
--  · Amplía el CHECK de public.grupo_insignias.clave con las dos rachas nuevas
--    de la escalera de constancia: racha_16 y racha_52 (4 · 8 · 16 · 26 · 52
--    semanas cumplidas seguidas). racha_12 se QUEDA: ya no se otorga, pero las
--    ganadas se conservan y se siguen leyendo.
--  · Nada más: los umbrales nuevos viven en lib/grupo-social/parametros.ts
--    (espejo en Nexo) y los aplica el cron del entrenador. Los periodos nuevos
--    («13-2026», «3-2026-09», «ciclismo-130») caben en el CHECK de periodo
--    (1-40 caracteres). Ninguna función cambia; no se borra ni se reescribe
--    ninguna insignia ya ganada (el CHECK nuevo contiene al viejo).
--  · Sin ella, el cron no puede guardar racha_16 ni racha_52 (el insert falla
--    por el CHECK y esa pasada se registra como error); lo demás funciona.
-- ============================================================================

alter table public.grupo_insignias drop constraint if exists grupo_insignias_clave_check;
alter table public.grupo_insignias add constraint grupo_insignias_clave_check check (clave in (
  'semana_cumplida', 'racha_4', 'racha_8', 'racha_12', 'racha_16', 'racha_26', 'racha_52', 'mes_constante', 'vuelta',
  'agua_constante', 'meta_del_grupo', 'primera_distancia', 'mes_record', 'desnivel',
  'salida_larga', 'gran_fondo', 'brick', 'triatleta', 'aniversario', 'sesiones', 'horario',
  'racha_dias', 'animador', 'km_anio', 'desnivel_mes',
  'meta_mes_total', 'meta_mes_natacion', 'meta_mes_ciclismo', 'meta_mes_carrera', 'meta_mes_fuerza',
  'record_grupo_total', 'record_grupo_natacion', 'record_grupo_ciclismo', 'record_grupo_carrera', 'record_grupo_fuerza'
));

comment on constraint grupo_insignias_clave_check on public.grupo_insignias is
  'Las claves de lib/grupo-social/insignias.ts (CLAVES_INSIGNIA). 20261115120000: + racha_16 y racha_52 (escalera de dificultad); racha_12 solo se lee.';
