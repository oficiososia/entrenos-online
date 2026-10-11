-- ============================================================================
-- PROPUESTA — NO APLICADA. La aprueba él, no un agente.
--
-- QUÉ BLOQUES DE Z1 SON «EL ENTRENO COMPLETO»
--
-- La CAPACIDAD ya está puesta y no marca nada:
--   supabase/migrations/20260829134126_bloque_es_el_entreno_completo.sql
-- Este fichero es la otra mitad — CUÁLES —, y eso es doctrina suya sobre su
-- biblioteca. Se propone, se mide, y se espera.
-- ============================================================================
--
-- ── ENCARGO ────────────────────────────────────────────────────────────────
-- *«Hay que hacer que los entrenos de zona 1 y zona 2 puedan NO TENER
--   calentamiento ni enfriamiento y el bloque sea el entrenamiento completo.»*
--
-- Y NO ES LA PRIMERA VEZ. El 2026-08-10 dictó, literal:
--   *«Z1 no lleva calentamiento — no hay salto que preparar; de Z2 en
--     adelante sí»*
-- Está copiado en `lib/library/warmup-doctrine.ts:43-45`… y en la frase
-- siguiente del mismo comentario la palabra ya había cambiado: *«la ausencia de
-- ACTIVACIÓN en Z1 es doctrina»*. Se cableó como `ZONA_MINIMA_CON_ACTIVACION`,
-- que solo descarta las series marcadas `swim_role='preset'`. La pieza que
-- llevan bici y carrera no tiene ninguna, así que la regla **no descarta nada**:
-- medido con `ajustarCalentamiento` sobre las filas reales, un principal de 30'
-- en Z1 recibe hoy «5' Z1 · 1' Z2 · 1' Z3». El calentamiento de una sesión
-- suave sube a Z3.
--
-- ── LA EVIDENCIA, DISCIPLINA A DISCIPLINA ──────────────────────────────────
--
-- NATACIÓN — su Z1 ES la sesión entera. `5x600 Z1` son 3.000 m y la sesión son
--   3.000 m: coincidencia exacta en 13 de 18 casos, cobertura mediana 100 %.
--   n = 64 sesiones de Z1 pura.
--
-- BICI — 87 de 87 de sus Z1 puras se prescriben SIN ESCRIBIR NADA: el entreno
--   es un número de minutos (30'…210', mediana 90'). No hay montaje que leer
--   porque no lo escribe. Fuente: docs/diseno/Z1-rodajes-faciles.md §3.4.
--
-- CARRERA — 74 de 79 igual. Y su única coordenada de Z1 con material SUYO
--   —«Rodaje Z1 con progresivos», carrera · mantenimiento, `coach_imported`—
--   trae el calentamiento y la vuelta a la calma DENTRO del texto:
--     N1  «10' suaves + 4x40" progresivos + 5' suaves»
--     N10 «50' suaves + 8x40" progresivos + 10' suaves»
--   Hoy se le pone además una rampa de 7' delante. En el N1 eso es el 28 % de
--   la sesión, y es un calentamiento delante de un calentamiento que él ya
--   escribió.
--
-- ── EL ESTADO DE HOY, CONTADO (2026-08-29, service role, paginado) ─────────
--
--   Z1: 50 bloques · 30 con calentamiento · 20 sin ninguna pieza
--   Los 30 llevan LA MISMA: «Calentamiento bici/carrera · rampa progresiva 15'
--   (Z1→Z2→Z3)», que el ajuste sirve como 7' en los treinta.
--
--   +------+----------+------------------------+--------+-----------+---------+
--   | disc | objetivo | familia                | N      | cal. hoy  | fuente  |
--   +------+----------+------------------------+--------+-----------+---------+
--   | nado | activar  | Natación suave continua| N1-N10 | ninguno   | máquina |
--   | nado | progres. | Natación largo continuo| N1-N10 | ninguno   | máquina |
--   | bici | activar  | Ciclismo recuperación  | N1-N10 | la rampa  | máquina |
--   | carr | activar  | Carrera recuperación   | N1-N10 | la rampa  | máquina |
--   | carr | manten.  | Rodaje Z1 con progres. | N1-N10 | la rampa  | SUYO    |
--   +------+----------+------------------------+--------+-----------+---------+
--
-- ── POR QUÉ LA Z2 NO ENTRA EN ESTE BARRIDO ─────────────────────────────────
--
-- El encargo pide que Z1 **y** Z2 PUEDAN no tenerlo. Puedan: la capacidad está
-- abierta para las dos y él puede marcar cualquier bloque de Z2 desde la ficha.
-- Lo que no se propone es marcarlos de oficio, y por tres cuentas:
--
--  1. En NATACIÓN está medido que su Z2 SÍ lleva montaje: el bloque no pasa del
--     75 % de la sesión, mediana 39 %. Hay activación, serie, `4x50 TOPE`
--     intercalados y vuelta. Marcarlos sería afirmar lo contrario de lo medido.
--  2. Y los 10 bloques de natación Z2 que hoy no tienen calentamiento son
--     justamente el CASO CONTRARIO: son un hueco: les falta uno. (Son suyos,
--     `coach_imported`, sembrados el 2026-08-29 por
--     `20260829110451_nado_z2_generico_sus_diez_peldanos.sql`.)
--  3. En BICI y CARRERA no hay con qué decidir: su corpus tiene **2 sesiones de
--     Z2 pura en bici y 2 en carrera**, contra 87 y 79 de Z1. Con n=4 no se
--     hace doctrina. Además su etiqueta «Z1» cubre toda la banda fácil
--     (230 sesiones de Z1 pura contra 16 de Z2 en total): cuando quiere decir
--     «rodaje fácil» escribe Z1, no Z2 — de modo que la pregunta del encargo ya
--     está contestada por la vía de la Z1.
--
--     Los 40 bloques de Z2 de bici y carrera son además 40 continuos
--     `machine_generated` de la misma migración de siembra que inventó el
--     «4800m continuo Z1». Decidir su montaje antes de decidir su CONTENIDO
--     sería vestir algo que todavía no se sabe si se queda.
--
-- ── LO QUE ESTE FICHERO NO HACE ────────────────────────────────────────────
--
-- No borra ninguna pieza de la biblioteca. Marcar un bloque suelta su puntero
-- (`default_warmup_session_id → NULL`), y la pieza sigue en el catálogo, entera
-- y disponible. Se deshace con el mismo interruptor de la ficha del bloque.
--
-- ============================================================================
-- LOS TRES TRAMOS — se pueden aprobar por separado
-- ============================================================================

begin;

-- ── TRAMO A · Natación Z1 — 20 bloques ─────────────────────────────────────
-- NO SE SUELTA NADA: estos 20 ya están sin calentamiento. Lo único que cambia
-- es que dejan de ser un hueco indistinguible de los 20 bloques de natación Z4
-- que también están vacíos y que sí necesitan uno. Es el tramo sin coste.
update public.workout_blocks b
   set is_whole_workout = true
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code = 'natacion'
   and o.code in ('desarrollo_activar', 'desarrollo_progresion')
   and b.default_warmup_session_id is null
   and b.default_cooldown_session_id is null;   -- guarda: si alguien les puso
                                                -- pieza entre medias, no se le
                                                -- quita por sorpresa.

-- ── TRAMO B · Carrera Z1 · mantenimiento — 10 bloques ──────────────────────
-- «Rodaje Z1 con progresivos». El único material SUYO de todo el catálogo de
-- Z1, y su texto YA lleva las tres partes. Suelta la rampa de 7' que hoy va
-- delante — el 28 % de la sesión en el N1.
update public.workout_blocks b
   set is_whole_workout = true,
       default_warmup_session_id = null,
       default_cooldown_session_id = null
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code = 'carrera'
   and o.code = 'mantenimiento';

-- ── TRAMO C · Bici y carrera Z1 · activar — 20 bloques ─────────────────────
-- Los continuos `NN' continuo Z1`. Suelta la misma rampa. Evidencia: 87/87 y
-- 74/79 de sus Z1 puras se prescriben sin escribir nada.
--
-- Es el tramo con MENOS apoyo doctrinal directo, porque el contenido de estos
-- 20 bloques no lo escribió él (`machine_generated`): son la interpolación de
-- `20260625180000_families_z1_z2_aerobic_base.sql`. Si su contenido se va a
-- rehacer (Fase 2 del diseño de la Z1), este tramo puede esperar a entonces.
update public.workout_blocks b
   set is_whole_workout = true,
       default_warmup_session_id = null,
       default_cooldown_session_id = null
  from public.zones z, public.disciplines d, public.objectives o
 where b.zone_id = z.id
   and b.discipline_id = d.id
   and b.objective_id = o.id
   and z.code = 'Z1'
   and d.code in ('ciclismo', 'carrera')
   and o.code = 'desarrollo_activar';

rollback;  -- ← PROPUESTA. Cambiar a `commit;` sólo cuando él lo apruebe,
           --   y sólo los tramos que apruebe.

-- ============================================================================
-- CÓMO COMPROBARLO ANTES Y DESPUÉS
-- ============================================================================
--
-- ANTES (medido el 2026-08-29):
--   select z.code, d.code, o.code, count(*) as bloques,
--          count(b.default_warmup_session_id) as con_calentamiento,
--          count(*) filter (where b.is_whole_workout) as marcados
--     from public.workout_blocks b
--     join public.zones z       on z.id = b.zone_id
--     join public.disciplines d on d.id = b.discipline_id
--     join public.objectives o  on o.id = b.objective_id
--    where z.code in ('Z1','Z2')
--    group by 1,2,3 order by 1,2,3;
--
--   → Z1: 50 bloques, 30 con calentamiento, 0 marcados
--     Z2: 50 bloques, 40 con calentamiento, 0 marcados
--
-- DESPUÉS de los tres tramos:
--   → Z1: 50 bloques,  0 con calentamiento, 50 marcados
--     Z2: sin tocar
--
-- Y la restricción de la base garantiza que no puede quedar ninguna fila
-- marcada con pieza colgada:
--   select count(*) from public.workout_blocks
--    where is_whole_workout
--      and (default_warmup_session_id is not null
--        or default_cooldown_session_id is not null);   -- siempre 0
--
-- ============================================================================
-- SI APRUEBA SÓLO PARTE
-- ============================================================================
-- Los tres UPDATE son independientes y no comparten estado: se puede dejar el
-- tramo A y borrar los otros dos, o cualquier combinación. El orden no importa.
