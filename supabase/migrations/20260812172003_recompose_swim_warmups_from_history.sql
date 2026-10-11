-- RECOMPONER LOS CALENTAMIENTOS DE NATACIÓN DEL ENTRENADOR
--
-- QUÉ RECOMPONE
-- ---------------------------------------------------------------------------
-- Sus calentamientos se TRINCHARON al catalogarlos: las 59 piezas de
-- calentamiento que hay hoy en `workout_sessions` (28 preparación + 18
-- activación + 13 vuelta a la calma) tienen EXACTAMENTE 1 `session_segments`
-- cada una — ni una tiene dos. Por eso la preparación más grande del catálogo
-- son 1.000 m: es el tamaño de su SERIE más grande, no de su CALENTAMIENTO más
-- grande. Su calentamiento mediano son 1.600 m.
--
-- El caso que lo prueba, su sesión del 23-12-2025 — 2.000 m en cuatro series —
-- está hoy en el catálogo como CUATRO filas sueltas (ids 1db36237…, 56121fa9…,
-- bb19628a…, 9124b7f1…), tres marcadas 'preparation' y la última 'activation'.
--
-- Esta migración NO escribe calentamientos nuevos: vuelve a juntar los suyos.
--  46 calentamientos de 2+ series, 122 series en total.
--  17 llevan activación (siempre la última serie, como en su histórico).
--  34 están escritos UNA SOLA VEZ — se traen a propósito: el criterio
--     "escrito dos veces o más" con el que se sembró el catálogo filtró
--     justo la variedad técnica, que es infrecuente por definición.
--
-- DE DÓNDE SALE
-- ---------------------------------------------------------------------------
-- De su texto crudo de TrainingPeaks (2 temporadas, 227 sesiones de natación
-- con descripción), tomando como unidad TODO lo que va antes del principal —
-- nunca fragmentos. Script reejecutable:
-- `scripts/tmp-extraer-calentamientos-historico.mjs` →
-- `scripts/tmp-calentamientos-recompuestos.json`.
-- Lo que no se pudo MEDIR se quedó fuera (6 calentamientos: "4x z2",
-- "LOCOMOTOR Z1-Z2"…). No se inventó ni un metro.
--
-- DECISIONES QUE ESTA MIGRACIÓN TOMA (y por qué)
-- ---------------------------------------------------------------------------
-- · `piece_kind = 'warmup'` (el hueco del calentamiento ENTERO), no
--   'preparation'. Una pieza compuesta YA incluye su activación; si entrara al
--   pool de 'preparation' de `pickTemplateForSegment`
--   (`lib/ai/sessions-helper.ts`), el motor le añadiría ADEMÁS una activación
--   suelta y la sesión saldría con dos. Con 'warmup' quedan visibles en la
--   biblioteca y elegibles en el selector del bloque, y el motor de sesiones IA
--   sigue sirviendo EXACTAMENTE lo que servía ayer. Que el motor las use
--   también es una decisión del entrenador, no de la migración.
-- · `session_segments.swim_role` por serie: 'warmup' = preparación,
--   'preset' = activación (el pre-set, la serie que empalma con el principal).
--   Son dos de los siete valores que su CHECK ya admite — cero DDL. Estaba a
--   NULL en las 60 filas de calentamiento.
-- · `size_band`: su realidad son 5 bandas hasta 3.900 m y el CHECK solo tiene
--   corto|medio|largo. Se mapea corto <800, medio 800-1399, largo >=1400. La
--   banda pierde resolución por arriba — es una decisión suya ampliarla.
-- · `owner_user_id = NULL` (pieza de sistema, como el resto del catálogo).
-- · `historical_uses` = veces que lo escribió. Un 1 ahí marca las de un solo uso.
--
-- LO QUE NO TOCA
-- ---------------------------------------------------------------------------
-- · NADA de lo que existe. Solo INSERTA. Los 92 bloques ya mapeados a piezas
--   reales suyas (50→961a40aa…, 32→4308a429…, 10→5d50921c…) siguen apuntando a
--   donde apuntaban. Reenganchar bloques a las piezas compuestas es un paso
--   POSTERIOR y separado: primero crear, después reenganchar.
-- · Las piezas viejas de una sola serie NO se borran: varias siguen siendo
--   series legítimas sueltas. Qué hacer con ellas es decisión suya.
--
-- IDEMPOTENTE: los uuid son deterministas (sha256 de la forma) y los insert
-- llevan `on conflict do nothing`. Rollback exacto (ids listados uno a uno):
-- `scripts/tmp-rollback-recomposicion-calentamientos-20260812.sql` (archivo 2026-10-11-scripts-versionados).

begin;

do $$
declare
  disc_natacion int;
begin
  select id into disc_natacion from public.disciplines where code = 'natacion';
  if disc_natacion is null then
    raise exception 'No existe la disciplina natacion';
  end if;
end $$;


-- ── Las 46 piezas ──────────────────────────────────────────────────────────
insert into public.workout_sessions
  (id, kind, piece_kind, discipline_id, owner_user_id, name, notes, size_band, historical_uses)
select
  p.id, 'template', 'warmup',
  (select id from public.disciplines where code = 'natacion'),
  null, p.nombre, p.notas, p.banda, p.usos
from (values
  ('16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, 'Calentamiento natacion · 2400 m en 4 series · 8x50/10" 1 Z1 - 1 25M25Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 4 series, 2400 m, sin activación. Literal suyo, sin normalizar ni generar. Escrito 6 veces (2025-06-30, 2025-07-07, 2025-07-31, 2025-08-07, …). Temporadas: 2425, 2526.', 'largo', 6),
  ('510bd620-9f74-40e6-b9c7-7a07ccec02a6'::uuid, 'Calentamiento natacion · 1600 m en 2 series · 4x200/10" AL tubo', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1600 m, sin activación. Literal suyo, sin normalizar ni generar. Escrito 4 veces (2024-09-20, 2024-09-27, 2024-10-04, 2024-10-10). Temporadas: 2425.', 'largo', 4),
  ('3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, 'Calentamiento natacion · 2200 m en 3 series · 1000 variando entre pies y tecnica nado Z1.', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 2200 m, la última de activación. Literal suyo, sin normalizar ni generar. Escrito 3 veces (2025-06-26, 2025-07-09, 2025-09-03). Temporadas: 2425, 2526.', 'largo', 3),
  ('fefddece-7ecc-471a-af04-1990e493a0df'::uuid, 'Calentamiento natacion · 2000 m en 4 series · 4x150/10" 50Z1-25 DESC-50Z1-25ESP', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 4 series, 2000 m, la última de activación. Literal suyo, sin normalizar ni generar. Escrito 3 veces (2025-12-23, 2025-12-30, 2026-01-08). Temporadas: 2526.', 'largo', 3),
  ('8f6bddf6-da0f-4555-b0e6-70d80ca86df6'::uuid, 'Calentamiento natacion · 1800 m en 2 series · 4x100/10" 1 Z1 1 Z2', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1800 m, sin activación. Literal suyo, sin normalizar ni generar. Escrito 3 veces (2024-09-18, 2024-09-25, 2024-10-02). Temporadas: 2425.', 'largo', 3),
  ('f51e191c-9f29-4039-9196-580a1f4a05dc'::uuid, 'Calentamiento natacion · 1200 m en 2 series · 8x100/10" AL M/ESP/BR pies ondulatorios/CR', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1200 m, sin activación. Literal suyo, sin normalizar ni generar. Escrito 3 veces (2024-08-02, 2024-08-09, 2024-08-16). Temporadas: 2425.', 'medio', 3),
  ('e6d67304-52c9-4cb7-add0-87c57185e7d1'::uuid, 'Calentamiento natacion · 1200 m en 2 series · 12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1200 m, la última de activación. Literal suyo, sin normalizar ni generar. Escrito 3 veces (2025-06-28, 2025-07-10, 2025-09-04). Temporadas: 2425, 2526.', 'medio', 3),
  ('85b33fff-591c-4bd9-a80a-17b6804fb5c7'::uuid, 'Calentamiento natacion · 2000 m en 3 series · 4x200/20". 75Z1-25DESC.', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 2000 m, la última de activación. Literal suyo, sin normalizar ni generar. Escrito 2 veces (2024-12-26, 2024-12-30). Temporadas: 2425.', 'largo', 2),
  ('353e24d3-5235-49a7-b868-20a79ec2dd13'::uuid, 'Calentamiento natacion · 1800 m en 3 series · 4x150/10" TUBO 50 Z1 - 25 PN', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1800 m, sin activación. Literal suyo, sin normalizar ni generar. Escrito 2 veces (2024-07-29, 2024-08-07). Temporadas: 2425.', 'largo', 2),
  ('db03cbc9-90b1-442b-9a00-8e7a100f8d9a'::uuid, 'Calentamiento natacion · 1800 m en 3 series · 8x150/10" Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1800 m, la última de activación. Literal suyo, sin normalizar ni generar. Escrito 2 veces (2024-12-27, 2025-01-07). Temporadas: 2425.', 'largo', 2),
  ('1299a8db-c260-4227-a3bd-75c0350b8834'::uuid, 'Calentamiento natacion · 1750 m en 4 series · 4x150/15" TUBO 50Z1-25 mínimas brazadas', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 4 series, 1750 m, la última de activación. Literal suyo, sin normalizar ni generar. Escrito 2 veces (2024-10-11, 2024-11-09). Temporadas: 2425.', 'largo', 2),
  ('f541ed9f-8cb8-4a56-8feb-8f71e18ef08c'::uuid, 'Calentamiento natacion · 900 m en 2 series · 4x100/15" Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 900 m, sin activación. Literal suyo, sin normalizar ni generar. Escrito 2 veces (2025-08-04, 2025-08-11). Temporadas: 2526.', 'medio', 2),
  ('106a8647-a283-4701-ac99-4d67e86e9715'::uuid, 'Calentamiento natacion · 3900 m en 3 series · 10x50/10" 1 Z1 1 ESP', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 3900 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-08-13). Temporadas: 2425.', 'largo', 1),
  ('50759224-e5a5-43a0-a93b-93f6b61f740f'::uuid, 'Calentamiento natacion · 3500 m en 3 series · 10x50/10" 1 Z1 1 ESP', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 3500 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-08-06). Temporadas: 2425.', 'largo', 1),
  ('58a31540-f451-4ee9-b931-737ee576b4c4'::uuid, 'Calentamiento natacion · 3400 m en 3 series · 12x50/10" 1 Z1 1 ESP', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 3400 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-30). Temporadas: 2425.', 'largo', 1),
  ('a991e36e-9ee1-4ee7-885d-d7c47d06c14b'::uuid, 'Calentamiento natacion · 3000 m en 3 series · 10x50/10" 1 Z1 1 ESP', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 3000 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-08-23). Temporadas: 2425.', 'largo', 1),
  ('cd3cb603-51c2-43a6-81f7-755f8056e4d6'::uuid, 'Calentamiento natacion · 3000 m en 2 series · 6x100/10" 1 Z1 1 Z2', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 3000 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-09-11). Temporadas: 2425.', 'largo', 1),
  ('72986118-7e00-4499-b45c-972f6cce9979'::uuid, 'Calentamiento natacion · 2800 m en 3 series · 9x200/20" variados', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 2800 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-05). Temporadas: 2425.', 'largo', 1),
  ('a351b67b-19de-4b9f-a5ce-5deb6010e771'::uuid, 'Calentamiento natacion · 2800 m en 3 series · 8x50/10" 1 Z1 1 ESP', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 2800 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-08-29). Temporadas: 2425.', 'largo', 1),
  ('f35a7e37-df88-45ca-a32d-f6e0b64c550e'::uuid, 'Calentamiento natacion · 2500 m en 3 series · 1000 vr 400 material cruzado', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 2500 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-11-18). Temporadas: 2425.', 'largo', 1),
  ('744f7c86-b3c0-4a26-b6da-b1b1617cc507'::uuid, 'Calentamiento natacion · 2200 m en 2 series · 4x100/10" 1 Z1 1 Z2', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 2200 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-10-09). Temporadas: 2425.', 'largo', 1),
  ('77010353-5702-4b6f-8ff5-5e0ccdb843f9'::uuid, 'Calentamiento natacion · 2200 m en 2 series · 400 vr 400 25ps-25remadas-50 nado 300 50 tec-50 nado 300 n…', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 2200 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-11-27). Temporadas: 2425.', 'largo', 1),
  ('5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, 'Calentamiento natacion · 2110 m en 5 series · 4x100/15" Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 5 series, 2110 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2025-07-28). Temporadas: 2526.', 'largo', 1),
  ('5f706fe1-d912-42f4-819c-7c81ad3f36ea'::uuid, 'Calentamiento natacion · 2000 m en 2 series · 6x200/10". 25 pn lat c/6pat - 75Z1 . 25 puños - 75Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 2000 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-10). Temporadas: 2425.', 'largo', 1),
  ('8bbe522b-185e-4d31-b3d2-4f6184b38f2e'::uuid, 'Calentamiento natacion · 2000 m en 3 series · 8x100/10" AL tubo', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 2000 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-08-30). Temporadas: 2425.', 'largo', 1),
  ('dace5969-f900-4f2d-8d57-d2bbec9de048'::uuid, 'Calentamiento natacion · 2000 m en 4 series · 1000 VR', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 4 series, 2000 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-11-15). Temporadas: 2425.', 'largo', 1),
  ('7e37e6fd-58ed-4339-865a-8fbd44d998a5'::uuid, 'Calentamiento natacion · 2000 m en 2 series · 12x100/10" 4/ 25Z1 25DESC 50Z1 4/ 25 PN 25 Z1 4/ 25M - 25…', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 2000 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2025-07-02). Temporadas: 2526.', 'largo', 1),
  ('9804e48d-9e1f-48fb-b6f5-035c4c0be9b9'::uuid, 'Calentamiento natacion · 1600 m en 2 series · 8x100/10" 1 Z1 1 Z2', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1600 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-09-04). Temporadas: 2425.', 'largo', 1),
  ('7c4996d1-4ba6-414e-bf5a-0a49e4b83cda'::uuid, 'Calentamiento natacion · 1600 m en 2 series · 2x400/10" AL tubo', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1600 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-09-14). Temporadas: 2425.', 'largo', 1),
  ('0aa757ee-1b2d-4685-a4fa-56d76e25df4a'::uuid, 'Calentamiento natacion · 1600 m en 3 series · 2x500 vr', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1600 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-12-10). Temporadas: 2425.', 'largo', 1),
  ('56463fb7-1f31-446b-a86f-5901dd737a68'::uuid, 'Calentamiento natacion · 1600 m en 3 series · 8x75/10" AL pa 1- M/ESP/CR 1- 25 SUB/50Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1600 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2026-06-29). Temporadas: 2526.', 'largo', 1),
  ('ea92e7f3-1bee-42cb-98e0-a41f9fa2893d'::uuid, 'Calentamiento natacion · 1500 m en 3 series · 8x75/10" 4/Z1 4/PROG Z2', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1500 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-03). Temporadas: 2425.', 'largo', 1),
  ('dcdbd370-e782-44ce-a5d0-51a59fc1ddb4'::uuid, 'Calentamiento natacion · 1400 m en 3 series · 2X 4x100 tubo pa Z1 400 AL. 25 ESP-75 Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1400 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-02). Temporadas: 2425.', 'largo', 1),
  ('6fc55761-ae14-4aa7-98de-fef6eea710a8'::uuid, 'Calentamiento natacion · 1400 m en 2 series · 8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1400 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2025-12-29). Temporadas: 2526.', 'largo', 1),
  ('1186a868-9492-4254-ba56-83565ce92f89'::uuid, 'Calentamiento natacion · 1400 m en 2 series · 8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP (800+600)', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1400 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2026-01-05). Temporadas: 2526.', 'largo', 1),
  ('04146afc-8ad0-43ea-b034-f63f1ddb7517'::uuid, 'Calentamiento natacion · 1200 m en 2 series · 8x100/10" 4/Z1 4/25Z1-50 PROG Z2-25Z1 pa', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1200 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-04). Temporadas: 2425.', 'medio', 1),
  ('f5bf7829-8e4c-4d5f-9c4b-0a455a8e7fc2'::uuid, 'Calentamiento natacion · 1200 m en 2 series · 2x300/20". 75Z1/25Z2', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1200 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-09). Temporadas: 2425.', 'medio', 1),
  ('e6943e12-84d3-4a7e-83b2-778518d8d1c2'::uuid, 'Calentamiento natacion · 1200 m en 2 series · 8x100/10" AL tubo', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1200 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-08-22). Temporadas: 2425.', 'medio', 1),
  ('fb186e69-4894-4e8b-a9d7-477bd9b3b2b6'::uuid, 'Calentamiento natacion · 1200 m en 2 series · 2X500 Z2', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1200 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2025-12-01). Temporadas: 2526.', 'medio', 1),
  ('8c58f45d-236c-4385-b658-14f5d18ff871'::uuid, 'Calentamiento natacion · 1100 m en 3 series · 8x75/10" 4/Z1 4/25Z1-25Z2-25Z1 pa', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1100 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-10-16). Temporadas: 2425.', 'medio', 1),
  ('5ac841a0-6489-415d-896e-67be07dc766e'::uuid, 'Calentamiento natacion · 1100 m en 3 series · 2x 200 AL.', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 1100 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2025-01-10). Temporadas: 2425.', 'medio', 1),
  ('048d1b49-39da-49a5-b324-c641104cc271'::uuid, 'Calentamiento natacion · 1000 m en 2 series · 2x 400 AL. 25 PN ESP - 75 Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 1000 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-12-28). Temporadas: 2425.', 'medio', 1),
  ('27378e04-8a69-4637-bb0f-7b9a91d8e5c2'::uuid, 'Calentamiento natacion · 900 m en 3 series · 500 vr', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 3 series, 900 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-10-26). Temporadas: 2425.', 'medio', 1),
  ('9b27f472-3104-4bc1-80ea-a8d2833848af'::uuid, 'Calentamiento natacion · 800 m en 2 series · 3X 200/20"1Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 800 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-07-12). Temporadas: 2425.', 'medio', 1),
  ('51a70a5d-91d2-4502-b0d3-c6f469e0a444'::uuid, 'Calentamiento natacion · 800 m en 2 series · 2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 800 m, sin activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2024-09-05). Temporadas: 2425.', 'medio', 1),
  ('ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe'::uuid, 'Calentamiento natacion · 450 m en 2 series · 2X 6x25/10" PN tabla', '[recompuesto-historico-20260812] Calentamiento REAL del entrenador, recompuesto entero desde su histórico: 2 series, 450 m, la última de activación. Literal suyo, sin normalizar ni generar. ESCRITO UNA SOLA VEZ en dos temporadas — variedad, no rutina: confírmalo antes de darle uso regular. Escrito 1 vez (2025-01-03). Temporadas: 2425.', 'corto', 1)
) as p(id, nombre, notas, banda, usos)
on conflict (id) do nothing;

-- ── Las 122 series, en su orden ──────────────────────────────────────────────
-- `swim_role`: 'warmup' = preparación · 'preset' = activación (la que empalma
-- con el principal). Dos de los siete valores que el CHECK ya admite.
insert into public.session_segments
  (session_id, position, segment_kind, workout_id, custom_description, volume_meters, swim_role)
select s.session_id, s.pos, 'warmup', null, s.txt, s.m, s.role
from (values
  ('16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, 1, '8x50/10" 1 Z1 - 1 25M25Z1', 400, 'warmup'),
  ('16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, 2, '4x100/10". 75Z1-25DESC', 400, 'warmup'),
  ('16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, 3, '4x200/15" 50Z2-150Z1. saltando estimulo', 800, 'warmup'),
  ('16cf0f50-d48d-40da-b4c4-3329a458b602'::uuid, 4, '2x400/10"', 800, 'warmup'),
  ('510bd620-9f74-40e6-b9c7-7a07ccec02a6'::uuid, 1, '4x200/10" AL tubo', 800, 'warmup'),
  ('510bd620-9f74-40e6-b9c7-7a07ccec02a6'::uuid, 2, '8x100/15" 1-resp C3-C5 1- 5 CL PROG -5 CL Z1 1- PROG Z3 1- M-ESP-BZ-CR', 800, 'warmup'),
  ('3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, 1, '1000 variando entre pies y tecnica nado Z1.', 1000, 'warmup'),
  ('3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, 2, '4x200/15" br tubo pa (25 rem - 25 prog)', 800, 'warmup'),
  ('3c9484e9-d0eb-4525-8799-2846f3142f86'::uuid, 3, '8x50/10" prog 1-4', 400, 'preset'),
  ('fefddece-7ecc-471a-af04-1990e493a0df'::uuid, 1, '4x150/10" 50Z1-25 DESC-50Z1-25ESP', 600, 'warmup'),
  ('fefddece-7ecc-471a-af04-1990e493a0df'::uuid, 2, '800/20" AL PA Z1', 800, 'warmup'),
  ('fefddece-7ecc-471a-af04-1990e493a0df'::uuid, 3, '2x 200 5CLPROG-5CLZ1', 400, 'warmup'),
  ('fefddece-7ecc-471a-af04-1990e493a0df'::uuid, 4, '4x50 PROG 1-4', 200, 'preset'),
  ('8f6bddf6-da0f-4555-b0e6-70d80ca86df6'::uuid, 1, '4x100/10" 1 Z1 1 Z2', 400, 'warmup'),
  ('8f6bddf6-da0f-4555-b0e6-70d80ca86df6'::uuid, 2, '7x200/20" BR PA Z2', 1400, 'warmup'),
  ('f51e191c-9f29-4039-9196-580a1f4a05dc'::uuid, 1, '8x100/10" AL M/ESP/BR pies ondulatorios/CR', 800, 'warmup'),
  ('f51e191c-9f29-4039-9196-580a1f4a05dc'::uuid, 2, '2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1', 400, 'warmup'),
  ('e6d67304-52c9-4cb7-add0-87c57185e7d1'::uuid, 1, '12x75/10" 6/Z1 6/25Z1-25Z2-25Z1 pa', 900, 'warmup'),
  ('e6d67304-52c9-4cb7-add0-87c57185e7d1'::uuid, 2, '6x50/20" prog 1-3', 300, 'preset'),
  ('85b33fff-591c-4bd9-a80a-17b6804fb5c7'::uuid, 1, '4x200/20". 75Z1-25DESC.', 800, 'warmup'),
  ('85b33fff-591c-4bd9-a80a-17b6804fb5c7'::uuid, 2, '2x 4x100/10" tecnica. puños-PMD-gambrill-progresivo', 800, 'warmup'),
  ('85b33fff-591c-4bd9-a80a-17b6804fb5c7'::uuid, 3, '2x200/20" 1º 5 ciclos Z1- 5 ciclos prog Z3 2º aumentando 1 ondulatorio en cada salida de pared.', 400, 'preset'),
  ('353e24d3-5235-49a7-b868-20a79ec2dd13'::uuid, 1, '4x150/10" TUBO 50 Z1 - 25 PN', 600, 'warmup'),
  ('353e24d3-5235-49a7-b868-20a79ec2dd13'::uuid, 2, '12x50/10" TCA 1- 25 DESC - 25 respirando alante. 1- 25 ESP - 25 Z1', 600, 'warmup'),
  ('353e24d3-5235-49a7-b868-20a79ec2dd13'::uuid, 3, '2x300/20" PA AL 600 100 PORG Z3 - 100 Z1', 600, 'warmup'),
  ('db03cbc9-90b1-442b-9a00-8e7a100f8d9a'::uuid, 1, '8x150/10" Z1', 1200, 'warmup'),
  ('db03cbc9-90b1-442b-9a00-8e7a100f8d9a'::uuid, 2, '3X 6x25/10" PN tabla', 450, 'warmup'),
  ('db03cbc9-90b1-442b-9a00-8e7a100f8d9a'::uuid, 3, '6x25/5" prog 1-3', 150, 'preset'),
  ('1299a8db-c260-4227-a3bd-75c0350b8834'::uuid, 1, '4x150/15" TUBO 50Z1-25 mínimas brazadas', 600, 'warmup'),
  ('1299a8db-c260-4227-a3bd-75c0350b8834'::uuid, 2, '3X 3x100/10" TECNICA "recobro" 25 tocando agua - 25 descompensado - 25 gambrill - 25 estirando el brazo a las 12.', 900, 'warmup'),
  ('1299a8db-c260-4227-a3bd-75c0350b8834'::uuid, 3, '6x25/20" AL 10 patadas ondulatorio subacuatico 200 AL. respirando C3-C5', 150, 'warmup'),
  ('1299a8db-c260-4227-a3bd-75c0350b8834'::uuid, 4, '4x25/15" PROG 1-4', 100, 'preset'),
  ('f541ed9f-8cb8-4a56-8feb-8f71e18ef08c'::uuid, 1, '4x100/15" Z1', 400, 'warmup'),
  ('f541ed9f-8cb8-4a56-8feb-8f71e18ef08c'::uuid, 2, '400/20"AL 25PN ESP - 75 Z1', 500, 'warmup'),
  ('106a8647-a283-4701-ac99-4d67e86e9715'::uuid, 1, '10x50/10" 1 Z1 1 ESP', 500, 'warmup'),
  ('106a8647-a283-4701-ac99-4d67e86e9715'::uuid, 2, '10x100/10" 1 Z1 1 Z2', 1000, 'warmup'),
  ('106a8647-a283-4701-ac99-4d67e86e9715'::uuid, 3, '12x200/10" BR PA 1 Z1 1 Z2 1', 2400, 'warmup'),
  ('50759224-e5a5-43a0-a93b-93f6b61f740f'::uuid, 1, '10x50/10" 1 Z1 1 ESP', 500, 'warmup'),
  ('50759224-e5a5-43a0-a93b-93f6b61f740f'::uuid, 2, '10x100/10" 1 Z1 1 Z2', 1000, 'warmup'),
  ('50759224-e5a5-43a0-a93b-93f6b61f740f'::uuid, 3, '10x200/10" BR PA 1 Z1 1', 2000, 'warmup'),
  ('58a31540-f451-4ee9-b931-737ee576b4c4'::uuid, 1, '12x50/10" 1 Z1 1 ESP', 600, 'warmup'),
  ('58a31540-f451-4ee9-b931-737ee576b4c4'::uuid, 2, '12x100/10" 1 Z1 1 Z2', 1200, 'warmup'),
  ('58a31540-f451-4ee9-b931-737ee576b4c4'::uuid, 3, '8x200/10" BR PA 1 Z1 1', 1600, 'warmup'),
  ('a991e36e-9ee1-4ee7-885d-d7c47d06c14b'::uuid, 1, '10x50/10" 1 Z1 1 ESP', 500, 'warmup'),
  ('a991e36e-9ee1-4ee7-885d-d7c47d06c14b'::uuid, 2, '10x100/10" 1 Z1 1 Z2', 1000, 'warmup'),
  ('a991e36e-9ee1-4ee7-885d-d7c47d06c14b'::uuid, 3, '10x150/10" BR PA 1 Z1 1 Z2', 1500, 'warmup'),
  ('cd3cb603-51c2-43a6-81f7-755f8056e4d6'::uuid, 1, '6x100/10" 1 Z1 1 Z2', 600, 'warmup'),
  ('cd3cb603-51c2-43a6-81f7-755f8056e4d6'::uuid, 2, '12x200/20" BR PA Z2', 2400, 'warmup'),
  ('72986118-7e00-4499-b45c-972f6cce9979'::uuid, 1, '9x200/20" variados', 1800, 'warmup'),
  ('72986118-7e00-4499-b45c-972f6cce9979'::uuid, 2, '4x100/15" mejor media -transicion a carrera-', 400, 'warmup'),
  ('72986118-7e00-4499-b45c-972f6cce9979'::uuid, 3, '200Z1 400.', 600, 'warmup'),
  ('a351b67b-19de-4b9f-a5ce-5deb6010e771'::uuid, 1, '8x50/10" 1 Z1 1 ESP', 400, 'warmup'),
  ('a351b67b-19de-4b9f-a5ce-5deb6010e771'::uuid, 2, '8x100/10" 1 Z1 1 Z2', 800, 'warmup'),
  ('a351b67b-19de-4b9f-a5ce-5deb6010e771'::uuid, 3, '8x200/10" BR PA Z2', 1600, 'warmup'),
  ('f35a7e37-df88-45ca-a32d-f6e0b64c550e'::uuid, 1, '1000 vr 400 material cruzado', 1400, 'warmup'),
  ('f35a7e37-df88-45ca-a32d-f6e0b64c550e'::uuid, 2, '3x200(100tec-100tec) /30"', 600, 'warmup'),
  ('f35a7e37-df88-45ca-a32d-f6e0b64c550e'::uuid, 3, '10x50 aer2 palas/15"', 500, 'warmup'),
  ('744f7c86-b3c0-4a26-b6da-b1b1617cc507'::uuid, 1, '4x100/10" 1 Z1 1 Z2', 400, 'warmup'),
  ('744f7c86-b3c0-4a26-b6da-b1b1617cc507'::uuid, 2, '6x300/20" BR PA Z2', 1800, 'warmup'),
  ('77010353-5702-4b6f-8ff5-5e0ccdb843f9'::uuid, 1, '400 vr 400 25ps-25remadas-50 nado 300 50 tec-50 nado 300 no me acuerdo 200 ps 200 prog', 2000, 'warmup'),
  ('77010353-5702-4b6f-8ff5-5e0ccdb843f9'::uuid, 2, '2x100 (25tope)', 200, 'warmup'),
  ('5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, 1, '4x100/15" Z1', 400, 'warmup'),
  ('5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, 2, '400/20"AL 25PN ESP - 75 Z1', 500, 'warmup'),
  ('5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, 3, '4x100/15" 25Z2 - 75Z1', 400, 'warmup'),
  ('5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, 4, '400/20" 5CL PROG - 10CL Z1', 410, 'warmup'),
  ('5f91ac2a-8d8a-48b5-8fba-6ccc81a5df96'::uuid, 5, '8x50/10"', 400, 'warmup'),
  ('5f706fe1-d912-42f4-819c-7c81ad3f36ea'::uuid, 1, '6x200/10". 25 pn lat c/6pat - 75Z1 . 25 puños - 75Z1', 1200, 'warmup'),
  ('5f706fe1-d912-42f4-819c-7c81ad3f36ea'::uuid, 2, '2x400/20" 1º', 800, 'warmup'),
  ('8bbe522b-185e-4d31-b3d2-4f6184b38f2e'::uuid, 1, '8x100/10" AL tubo', 800, 'warmup'),
  ('8bbe522b-185e-4d31-b3d2-4f6184b38f2e'::uuid, 2, '2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1', 400, 'warmup'),
  ('8bbe522b-185e-4d31-b3d2-4f6184b38f2e'::uuid, 3, '4x 200/20"', 800, 'warmup'),
  ('dace5969-f900-4f2d-8d57-d2bbec9de048'::uuid, 1, '1000 VR', 1000, 'warmup'),
  ('dace5969-f900-4f2d-8d57-d2bbec9de048'::uuid, 2, '3x100 ps 1000 (200N-300Est)', 300, 'warmup'),
  ('dace5969-f900-4f2d-8d57-d2bbec9de048'::uuid, 3, '3x100 pull', 300, 'warmup'),
  ('dace5969-f900-4f2d-8d57-d2bbec9de048'::uuid, 4, '8x50 /1 50tec - 50 Prog', 400, 'preset'),
  ('7e37e6fd-58ed-4339-865a-8fbd44d998a5'::uuid, 1, '12x100/10" 4/ 25Z1 25DESC 50Z1 4/ 25 PN 25 Z1 4/ 25M - 25 ESP- 50 Z1', 1200, 'warmup'),
  ('7e37e6fd-58ed-4339-865a-8fbd44d998a5'::uuid, 2, '2x 4x100/10" tca. puños-ok-manos-progresivo', 800, 'warmup'),
  ('9804e48d-9e1f-48fb-b6f5-035c4c0be9b9'::uuid, 1, '8x100/10" 1 Z1 1 Z2', 800, 'warmup'),
  ('9804e48d-9e1f-48fb-b6f5-035c4c0be9b9'::uuid, 2, '8x100/10" BR PA Z2', 800, 'warmup'),
  ('7c4996d1-4ba6-414e-bf5a-0a49e4b83cda'::uuid, 1, '2x400/10" AL tubo', 800, 'warmup'),
  ('7c4996d1-4ba6-414e-bf5a-0a49e4b83cda'::uuid, 2, '8x100/15" 1-resp C3-C5 1- 5 CL PROG -5 CL Z1 1- PROG Z3 1- M-ESP-BZ-CR', 800, 'warmup'),
  ('0aa757ee-1b2d-4685-a4fa-56d76e25df4a'::uuid, 1, '2x500 vr', 1000, 'warmup'),
  ('0aa757ee-1b2d-4685-a4fa-56d76e25df4a'::uuid, 2, '8x50 ps 500 20tec 100 prog 200 tec', 400, 'preset'),
  ('0aa757ee-1b2d-4685-a4fa-56d76e25df4a'::uuid, 3, '2x100 salida y viraje tope', 200, 'preset'),
  ('56463fb7-1f31-446b-a86f-5901dd737a68'::uuid, 1, '8x75/10" AL pa 1- M/ESP/CR 1- 25 SUB/50Z1', 600, 'warmup'),
  ('56463fb7-1f31-446b-a86f-5901dd737a68'::uuid, 2, '8x75/10" 1- 50 PN LAT C6 PAT/25 PROG 1- RESP C3-C5', 600, 'warmup'),
  ('56463fb7-1f31-446b-a86f-5901dd737a68'::uuid, 3, '8x50/10" prog 1-4', 400, 'preset'),
  ('ea92e7f3-1bee-42cb-98e0-a41f9fa2893d'::uuid, 1, '8x75/10" 4/Z1 4/PROG Z2', 600, 'warmup'),
  ('ea92e7f3-1bee-42cb-98e0-a41f9fa2893d'::uuid, 2, '4x200/10" 75Z2-150Z1. (saltando el estimulo)', 800, 'warmup'),
  ('ea92e7f3-1bee-42cb-98e0-a41f9fa2893d'::uuid, 3, '4x25/10" Z8', 100, 'preset'),
  ('dcdbd370-e782-44ce-a5d0-51a59fc1ddb4'::uuid, 1, '2X 4x100 tubo pa Z1 400 AL. 25 ESP-75 Z1', 800, 'warmup'),
  ('dcdbd370-e782-44ce-a5d0-51a59fc1ddb4'::uuid, 2, '8x25/10" PN 4 POS tabla', 200, 'warmup'),
  ('dcdbd370-e782-44ce-a5d0-51a59fc1ddb4'::uuid, 3, '8x50/10" PROG 1-4', 400, 'preset'),
  ('6fc55761-ae14-4aa7-98de-fef6eea710a8'::uuid, 1, '8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP', 800, 'warmup'),
  ('6fc55761-ae14-4aa7-98de-fef6eea710a8'::uuid, 2, '8x75/10" 2-25 PUÑOS-25 OK-25 PROG 2-25 REC SUB - 25 PMD - 25 PROG', 600, 'preset'),
  ('1186a868-9492-4254-ba56-83565ce92f89'::uuid, 1, '8x100/10" AL 1º 75Z1 25 ESP 2º 75Z1 25 PN ESP', 800, 'warmup'),
  ('1186a868-9492-4254-ba56-83565ce92f89'::uuid, 2, '2x 4x75/10" 2-25 PUÑOS-25 OK-25 PROG 2-25 REC SUB - 25 PMD - 25 PROG', 600, 'preset'),
  ('04146afc-8ad0-43ea-b034-f63f1ddb7517'::uuid, 1, '8x100/10" 4/Z1 4/25Z1-50 PROG Z2-25Z1 pa', 800, 'warmup'),
  ('04146afc-8ad0-43ea-b034-f63f1ddb7517'::uuid, 2, '8x50/20" prog 1-4 Z3-Z7', 400, 'preset'),
  ('f5bf7829-8e4c-4d5f-9c4b-0a455a8e7fc2'::uuid, 1, '2x300/20". 75Z1/25Z2', 600, 'warmup'),
  ('f5bf7829-8e4c-4d5f-9c4b-0a455a8e7fc2'::uuid, 2, '6x100/15". 1 prog Z2 1', 600, 'warmup'),
  ('e6943e12-84d3-4a7e-83b2-778518d8d1c2'::uuid, 1, '8x100/10" AL tubo', 800, 'warmup'),
  ('e6943e12-84d3-4a7e-83b2-778518d8d1c2'::uuid, 2, '2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1', 400, 'warmup'),
  ('fb186e69-4894-4e8b-a9d7-477bd9b3b2b6'::uuid, 1, '2X500 Z2', 1000, 'warmup'),
  ('fb186e69-4894-4e8b-a9d7-477bd9b3b2b6'::uuid, 2, '200 Z2 PALAS', 200, 'warmup'),
  ('8c58f45d-236c-4385-b658-14f5d18ff871'::uuid, 1, '8x75/10" 4/Z1 4/25Z1-25Z2-25Z1 pa', 600, 'warmup'),
  ('8c58f45d-236c-4385-b658-14f5d18ff871'::uuid, 2, '6x50/20" prog 1-3', 300, 'preset'),
  ('8c58f45d-236c-4385-b658-14f5d18ff871'::uuid, 3, '2X 4x25Z6/10"', 200, 'preset'),
  ('5ac841a0-6489-415d-896e-67be07dc766e'::uuid, 1, '2x 200 AL.', 400, 'warmup'),
  ('5ac841a0-6489-415d-896e-67be07dc766e'::uuid, 2, '25 OND SUB/ 25 Z1 200 RESP C3/C5 200 25 tecnica-25 prog PUÑOS/MANOS/OK/PROG', 500, 'warmup'),
  ('5ac841a0-6489-415d-896e-67be07dc766e'::uuid, 3, '8x25 PN TABLA 4 POS.', 200, 'warmup'),
  ('048d1b49-39da-49a5-b324-c641104cc271'::uuid, 1, '2x 400 AL. 25 PN ESP - 75 Z1', 800, 'warmup'),
  ('048d1b49-39da-49a5-b324-c641104cc271'::uuid, 2, '4x50/10" 25X-25Z1', 200, 'warmup'),
  ('27378e04-8a69-4637-bb0f-7b9a91d8e5c2'::uuid, 1, '500 vr', 500, 'warmup'),
  ('27378e04-8a69-4637-bb0f-7b9a91d8e5c2'::uuid, 2, '4x50 /15" prog 500 tubo (25 rem -75 nado)', 200, 'warmup'),
  ('27378e04-8a69-4637-bb0f-7b9a91d8e5c2'::uuid, 3, '4x50 /15" prog', 200, 'preset'),
  ('9b27f472-3104-4bc1-80ea-a8d2833848af'::uuid, 1, '3X 200/20"1Z1', 600, 'warmup'),
  ('9b27f472-3104-4bc1-80ea-a8d2833848af'::uuid, 2, '4x50/10"Z2', 200, 'warmup'),
  ('51a70a5d-91d2-4502-b0d3-c6f469e0a444'::uuid, 1, '2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1', 400, 'warmup'),
  ('51a70a5d-91d2-4502-b0d3-c6f469e0a444'::uuid, 2, '2x 200/20"', 400, 'warmup'),
  ('ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe'::uuid, 1, '2X 6x25/10" PN tabla', 300, 'warmup'),
  ('ddf8435b-29d3-4fc3-9ef3-5a116f63f8fe'::uuid, 2, '6x25/5" prog 1-3', 150, 'preset')
) as s(session_id, pos, txt, m, role)
where exists (select 1 from public.workout_sessions ws where ws.id = s.session_id)
  and not exists (
    select 1 from public.session_segments ss
    where ss.session_id = s.session_id and ss.position = s.pos
  );



-- ── Verificación dentro de la propia transacción ────────────────────────────
do $$
declare
  n_piezas int;
  n_segmentos int;
  n_una_serie int;
begin
  select count(*) into n_piezas
    from public.workout_sessions where notes like '%[recompuesto-historico-20260812]%';
  select count(*) into n_segmentos
    from public.session_segments ss
    join public.workout_sessions ws on ws.id = ss.session_id
    where ws.notes like '%[recompuesto-historico-20260812]%';
  select count(*) into n_una_serie
    from (
      select ss.session_id
      from public.session_segments ss
      join public.workout_sessions ws on ws.id = ss.session_id
      where ws.notes like '%[recompuesto-historico-20260812]%'
      group by ss.session_id having count(*) < 2
    ) t;

  if n_piezas <> 46 then
    raise exception 'Esperadas 46 piezas recompuestas, hay %', n_piezas;
  end if;
  if n_segmentos <> 122 then
    raise exception 'Esperados 122 segmentos, hay %', n_segmentos;
  end if;
  if n_una_serie <> 0 then
    raise exception 'Hay % piezas recompuestas con menos de 2 series — el aplanado ha vuelto', n_una_serie;
  end if;
end $$;

commit;
