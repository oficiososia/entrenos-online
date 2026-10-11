# Reimportación de CARRERA — ejecución de las tres decisiones del entrenador

**Fecha:** 2026-08-03 · **Alcance:** `workouts` + `workout_blocks` del catálogo real ·
**Modo:** ESCRITURA en BD, autorizada por el entrenador
**Base:** [`diff-excel-vs-bd.md`](../../../specs/autoria-directa-entrenador/diff-excel-vs-bd.md) · **Script:** [`scripts/reimport-carrera-excel.ts`](../../../../scripts/reimport-carrera-excel.ts)

---

## 1. Resumen en tres cifras

| | Filas | Qué |
|---|---:|---|
| **Borradas** | **90 workouts + 9 bloques** | ciclismo Z5 · *Habilidad de mantener*, N1–N9: réplicas literales del N10 |
| **Insertadas** | **600 workouts + 60 bloques** | las seis columnas de CARRERA que nunca llegaron a la BD |
| **Corregidas** | **5 celdas + 2 descripciones** | 5 celdas corruptas del Excel · la `description` del bloque 512 (§8, aparte) |

**Total de `workouts`: 2 672 → 3 182** (= 2 672 − 90 + 600, exacto).
**Carrera pasa de 1 016 a 1 616 entrenos originales (+59 %)** — y 1 616 es *exactamente* lo
que trae la hoja `CARRERA` del Excel. La disciplina queda cuadrada al 100 % con su fuente.

---

## 2. Copia de seguridad (antes de tocar nada)

Volcado completo, con **todas** las columnas, de todo lo que se borró o modificó:

```
…/5ac91473-0f57-47b4-bd7d-fd1415160cca/scratchpad/BACKUP-pre-reimportacion.json   (217 KB)
```

| Clave | Filas | Contenido |
|---|---:|---|
| `blocks_a_borrar` | 9 | bloques 515–523 completos |
| `workouts_a_borrar` | 90 | los 90 peldaños con `structure`, `hardness`, todo |
| `workout_variations_cascade` | 360 | caché de propagación que se fue por `ON DELETE CASCADE` |
| `workout_a_corregir_2058` | 1 | la fila con `description = '8'` |
| `block_83_N10_intacto` + `workouts_block_83` | 1 + 10 | el N10 que **se queda**, para poder comprobar que no se tocó |
| `familia_ciclismo_z5_hab` | 1 | la familia con su `scaling_rule` |
| `natacion_z3_bloque_512_y_workouts` | 2 | las dos filas `'crol'` antes de corregirlas |

> El scratchpad es **de sesión**. Si quieres conservar la opción de deshacer más allá de
> hoy, copia ese fichero a un sitio permanente — es lo único que permite revertir la purga.

Además, dos volcados de auditoría de lo insertado:
`import-dryrun.json` (simulacro) e `import-applied.json` (lo que se escribió de verdad),
con la coordenada, el texto, la fila/columna del Excel y el estado de parseo de cada uno de los 600.

---

## 3. Decisión 1 — borrar las 90 filas falsas de ciclismo Z5

**Qué eran.** `ciclismo / Z5 / desarrollo_habilidad`, niveles N1–N9 (bloques 515–523),
10 peldaños cada uno. La fuente **solo define el N10**; la importación original replicó
sus 10 textos en los 10 niveles. Un N1 recibía literalmente el entreno de un N10
(`Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6`, `3x10’ PZ5 cuesta 5%…`).

**Verificación de "0 asignaciones", hecha por mí antes de borrar** — no solo
`workout_assignments`, sino **las nueve** claves ajenas que apuntan a estas tablas:

| Referencia | Cuenta |
|---|---:|
| `workout_assignments.workout_id` | 0 |
| `session_segments.workout_id` | 0 |
| `ai_workout_proposals.workout_id` | 0 |
| `workouts.parent_workout_id` | 0 |
| `ai_assignment_decisions.proposed_block_id` / `.final_block_id` | 0 / 0 |
| `athlete_goal_events.peak_block_id` | 0 |
| `mesocycles.peak_block_id` | 0 |
| `workout_families.canonical_block_id` | 0 |

Guarda adicional del script: los 9 bloques debían tener `zone_volume_seconds` NULL
(la fuente solo lo da para el N10). Los 9 lo tenían. Si alguno hubiese traído volumen,
el script aborta sin escribir.

**Estado final.** `ciclismo Z5 · habilidad` = **1 bloque (el 83, N10) con sus 10 peldaños**,
`zone_volume_seconds` = 1800, intacto. Es el mismo criterio con el que ya se resolvió
`ciclismo Z4 · Mantenimiento` y `ciclismo Z4 · Activar` — se acaba la incoherencia de §4.4 del diff.

---

## 4. Decisión 3 — las cinco celdas corruptas

| # | Coordenada | Antes | Después | De dónde sale el valor |
|---|---|---|---|---|
| 1 | carrera Z4 · Habilidad · **N8 p1** (workout 2058, ya en BD) | `8` | `13x1000Z4 r=1’30"` | hoja `GENERAL` — el único caso del catálogo en que `GENERAL` gana |
| 2 | carrera Z4 · Progresión · **N6 p4** (importada) | `8` | `3x7’Z4 r=3’Z1` | la escalera: N6 = 3x4’/3x5’/3x6’/**?**/3x8’/3x9’/3x10’ |
| 3 | carrera Z5 · Habilidad · **N6 p9** (importada) | `40000Z5 r=5’Z1 +3000Z5` | `4000Z5 r=5’Z1 +3000Z5` | un cero de más |
| 4 | carrera Z5 · Habilidad · **N9 p9** (importada) | `50000Z5 r=5’Z1 +4000Z5` | `5000Z5 r=5’Z1 +4000Z5` | un cero de más |
| 5 | carrera Z5 · Habilidad · **N10 p9** (importada) | `2x50000Z5 r=5’Z1` | `2x5000Z5 r=5’Z1` | un cero de más |

Las cinco están **codificadas en el script con su valor "antes" esperado**. Si un día el
Excel cambia y la celda ya no dice eso, el script **aborta** en vez de pisar contenido
que no reconoce. La #1, además, pasó de una `structure` absurda (un intervalo de **8 metros**)
a la correcta.

> El `40000` de N6 p9 y el `10000Z5` de N10 p10 son casos distintos: el segundo **no** se
> tocó, es un continuo de 10 km legítimo y el final natural de la escalera de N10.

---

## 5. La reimportación: 600 entrenos + 60 bloques

Las seis coordenadas de `CARRERA` que no existían en la BD, 10 niveles × 10 peldaños cada una:

| Coordenada | Bloques | Peldaños | `parsed` | `partial` |
|---|---:|---:|---:|---:|
| Z4 · Progresión a máximo volumen | 10 | 100 | 100 | 0 |
| Z5 · Habilidad de mantener | 10 | 100 | 90 | **10** |
| Z5 · Progresión a máximo volumen | 10 | 100 | 100 | 0 |
| Z6 · Habilidad de mantener | 10 | 100 | 100 | 0 |
| Z6 · Progresión a máximo volumen | 10 | 100 | 100 | 0 |
| Z7 · Progresión a máximo volumen | 10 | 100 | 100 | 0 |
| **Total** | **60** | **600** | **590** | **10** |

**Cero `unparsed`.** Ni una sola llamada a un LLM: el parser determinista del repo
(`parseWorkoutDescription`) cubrió el 98,3 %.

### 5.1 Qué se escribió en cada columna, y por qué

**`workouts`**

| Columna | Valor | Razón |
|---|---|---|
| `description` | **verbatim del Excel** | comillas tipográficas `’` y `"` respetadas carácter a carácter |
| `variation_index` | el peldaño de la fuente (1–10) | |
| `source` | **NULL** | en este catálogo `source` no-nulo significa **generado**. Las filas originales del coach lo tienen a NULL y **ninguna** usa `'coach'`; ponerlo rompería toda consulta que filtre `source IS NULL` para separar original de generado |
| `structure` / `structure_status` | `parseWorkoutDescription()` | mismo criterio que las filas existentes: `parsed`/`partial` con estructura no nula (0 filas del catálogo tienen `structure` NULL) |
| `peldano_locked` | `false` | como las 3 182 filas del catálogo: hoy nadie usa el lock de peldaño |

**`workout_blocks`**

| Columna | Valor | Razón |
|---|---|---|
| `owner_user_id` | `9388b85d-…c789cb37` | el entrenador, igual que sus otros 321 bloques |
| `name` | **NULL** | los 321 bloques del coach lo tienen NULL; solo los creados por IA llevan nombre |
| `zone_volume_seconds` | **de la cabecera de nivel del Excel** | leída con el mismo parser de volúmenes validado contra la BD en el diff |
| `level_locked` | `false` | ninguna de las 6 coordenadas tiene familia en `workout_families`; los otros 54 bloques originales sin familia también están a `false`. `level_locked=true` es el escudo contra la re-propagación desde un canónico, y aquí no hay canónico del que propagar |
| `family_id` | NULL | ídem |
| `target_duration_seconds` / `target_volume_meters` | **derivados** del peldaño 1 con `summarizeWorkload()` | misma regla que `scripts/backfill-parse-structures.ts`. 30 bloques por tiempo, 30 por distancia. Sin esto serían los únicos bloques del catálogo con ambos a NULL |

### 5.2 `zone_volume_seconds` leído de la fuente

Coincide celda a celda con la tabla §7.3 del diff:

| Bloque | N1 | N2 | N3 | N4 | N5 | N6 | N7 | N8 | N9 | N10 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Z4 · Progresión | 1200 | 1200 | 1500 | 1500 | 1800 | 2100 | 2400 | 2700 | 3000 | 3300 |
| Z5 · Habilidad | 840 | 960 | 1080 | 1200 | 1320 | 1440 | 1560 | 1680 | 1800 | 1920 |
| Z5 · Progresión | 840 | 960 | 1080 | 1200 | 1320 | 1440 | 1560 | 1680 | 1800 | 1920 |
| Z6 · Habilidad | 420 | 480 | 540 | 600 | 660 | 720 | 780 | 840 | 900 | 960 |
| Z6 · Progresión | **NULL** | **NULL** | 540 | 600 | 660 | 720 | 780 | 840 | 900 | 960 |
| Z7 · Progresión | 240 | 240 | 300 | 360 | 420 | 480 | 540 | 600 | **NULL** | 720 |

Los tres NULL son **huecos reales del Excel**. Se dejan a NULL: no se inventa nada.

### 5.3 Idempotencia

El script se ejecutó **dos veces con `--apply`**. La segunda pasada fue un no-op completo:

```
FASE 1  Nada que purgar: los 9 bloques ya no existen (fase idempotente).
FASE 2  · workout 2058 ya está corregido (idempotente).
FASE 3  Bloques que ya existían en esas coordenadas: 60
        Bloques a crear: 0
        Peldaños a insertar: 0 · ya existentes (saltados): 600
```

La idempotencia se apoya en las dos claves únicas reales:
`workout_blocks(discipline_id, zone_id, objective_id, level_id)` y
`workouts(block_id, variation_index)`.

---

## 6. Métricas de dureza

```
$ npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
    scripts/backfill-hardness-metrics.ts

Workouts leídos: 3182
Medibles: 2690 / 3182
Ya al día: 2581 · a actualizar: 601      ← los 600 nuevos + el workout 2058 corregido
Workouts escritos: 601 · fallidos: 0
Blocks escritos: 61 · fallidos: 0        ← los 60 nuevos + el bloque 40
```

```
$ … scripts/verify-hardness-metrics.ts

Workouts: 3182 · workout_blocks: 462
En sincro: 3182 · Pendientes: 0 · Desincronizados: 0
WORKOUT_BLOCKS  En sincro: 462 · Desincronizados: 0
Todo en sincro. Sin desincronías ni pendientes.
```

**0 desincronías.**

---

## 7. Verificación

### 7.1 El total cuadra

```sql
select json_build_object(
  'workouts_total',                 (select count(*) from workouts),
  'esperado_2672_menos_90_mas_600', 2672 - 90 + 600,
  'filas_nuevas_con_source_no_nulo',
     (select count(*) from workouts w join workout_blocks b on b.id=w.block_id
      where b.discipline_id=3 and (b.zone_id,b.objective_id) in ((12,4),(15,3),(15,4),(18,3),(18,4),(21,4))
        and w.source is not null),
  'ciclismo_z5_habilidad_niveles', (select json_agg(level_id order by level_id)
                                    from workout_blocks where discipline_id=2 and zone_id=14 and objective_id=3),
  'bloques_515_523_restantes',     (select count(*) from workout_blocks where id between 515 and 523)
);
```

```json
{"workouts_total": 3182, "esperado_2672_menos_90_mas_600": 3182,
 "filas_nuevas_con_source_no_nulo": 0,
 "ciclismo_z5_habilidad_niveles": [10], "bloques_515_523_restantes": 0}
```

### 7.2 Las seis coordenadas antes vacías: 10 × 10 cada una

```sql
select z.code zona, o.code objetivo,
       count(distinct b.id) bloques, count(distinct b.level_id) niveles, count(w.id) entrenos,
       count(*) filter (where w.source is not null) con_source,
       count(*) filter (where w.structure is null)  sin_structure,
       count(distinct b.level_id||'-'||w.variation_index) coordenadas_unicas
from workout_blocks b join workouts w on w.block_id=b.id
join zones z on z.id=b.zone_id join objectives o on o.id=b.objective_id
where b.discipline_id=3 and (b.zone_id,b.objective_id) in ((12,4),(15,3),(15,4),(18,3),(18,4),(21,4))
group by 1,2 order by 1,2;
```

| zona | objetivo | bloques | niveles | entrenos | con_source | sin_structure | coordenadas_únicas |
|---|---|---:|---:|---:|---:|---:|---:|
| Z4 | desarrollo_progresion | 10 | 10 | 100 | **0** | 0 | 100 |
| Z5 | desarrollo_habilidad | 10 | 10 | 100 | **0** | 0 | 100 |
| Z5 | desarrollo_progresion | 10 | 10 | 100 | **0** | 0 | 100 |
| Z6 | desarrollo_habilidad | 10 | 10 | 100 | **0** | 0 | 100 |
| Z6 | desarrollo_progresion | 10 | 10 | 100 | **0** | 0 | 100 |
| Z7 | desarrollo_progresion | 10 | 10 | 100 | **0** | 0 | 100 |

### 7.3 Conteo por (disciplina × zona × objetivo) contra el inventario del Excel

Las 39 coordenadas del catálogo, `original_coach` de la BD contra la hoja por disciplina:

```
coordenada                                     FUENTE      BD  veredicto
--------------------------------------------------------------------------------
carrera Z3 desarrollo_activar                      15      15  OK
carrera Z3 mantenimiento                           15      15  OK
carrera Z4 desarrollo_activar                     100     100  OK
carrera Z4 desarrollo_habilidad                   100     100  OK
carrera Z4 desarrollo_progresion                  100     100  OK   ← reimportado
carrera Z4 mantenimiento                          100     100  OK
carrera Z5 desarrollo_activar                     100     100  OK
carrera Z5 desarrollo_habilidad                   100     100  OK   ← reimportado
carrera Z5 desarrollo_progresion                  100     100  OK   ← reimportado
carrera Z5 mantenimiento                          100     100  OK
carrera Z6 desarrollo_activar                     100     100  OK
carrera Z6 desarrollo_habilidad                   100     100  OK   ← reimportado
carrera Z6 desarrollo_progresion                  100     100  OK   ← reimportado
carrera Z6 mantenimiento                          100     100  OK
carrera Z7 desarrollo_generico                     99      99  OK
carrera Z7 desarrollo_progresion                  100     100  OK   ← reimportado
carrera Z7 mantenimiento                          100     100  OK
carrera Z8 desarrollo_generico                     79      79  OK
carrera Z8 mantenimiento                            8       8  OK (reindexados a p1, §7.4 del diff)
ciclismo Z4 desarrollo_activar                     10      10  OK
ciclismo Z4 mantenimiento                          10      10  OK
ciclismo Z5 desarrollo_habilidad                   10      10  OK   ← purgado, solo N10
ciclismo Z6 desarrollo_activar                    100     100  OK
ciclismo Z6 desarrollo_habilidad                  100     100  OK
ciclismo Z6 mantenimiento                         100     100  OK
ciclismo Z7 desarrollo_generico                    90      90  OK
ciclismo Z7 mantenimiento                          90      90  OK
ciclismo Z8 desarrollo_generico                   100     100  OK
ciclismo Z8 mantenimiento                         100     100  OK
natacion Z3 desarrollo_activar                      0      20  +20 CONSERVADO a petición del coach
natacion Z5 desarrollo_habilidad                   40      40  OK
natacion Z6 desarrollo_activar                    100     100  OK
natacion Z6 desarrollo_habilidad                  100     100  OK
natacion Z6 desarrollo_progresion                 100     100  OK
natacion Z6 mantenimiento                          30      30  OK
natacion Z7 desarrollo_generico                   100     100  OK
natacion Z7 mantenimiento                         100     100  OK
natacion Z8 desarrollo_generico                    60      60  OK
natacion Z8 mantenimiento                          18      18  OK
--------------------------------------------------------------------------------
TOTAL                                            2974    2994
```

**Cero descuadres.** La única diferencia es +20 de natación Z3, conservada a petición
expresa del entrenador (decisión 2: no está en el Excel y no se toca).

### 7.4 El texto es el del coach, byte a byte

Huella MD5 de las 600 filas insertadas (`zona|objetivo|nivel|peldaño|description`,
ordenadas), calculada **en la BD** y **desde el Excel** por separado:

```sql
select md5(string_agg(zona||'|'||obj||'|'||lvl||'|'||vi||'|'||description, E'\n'
                      order by zona, obj, lvl, vi)) from nuevo;
-- 62fad5f980f578e7c12ec8efef856725
```

```
md5 calculado desde el EXCEL: 62fad5f980f578e7c12ec8efef856725
md5 devuelto por la BD:       62fad5f980f578e7c12ec8efef856725
COINCIDEN
```

Además, contraste de los 600 textos contra el inventario de la auditoría previa
(extraído con otro lector, en Python): **596 idénticos byte a byte + 4 corregidos a
propósito + 0 divergentes**.

### 7.5 Integridad general

| Comprobación | Resultado |
|---|---|
| `source` distintos de NULL en el catálogo | 98, y **todos** `llm_variation` preexistentes de carrera Z3/Z8 |
| `workouts` sin `structure` | 0 |
| Coordenadas de bloque duplicadas | 0 |
| Coordenadas `(block_id, variation_index)` duplicadas | 0 |
| Bloques huecos (sin peldaños) | 34 — **los mismos de antes**, corresponden uno a uno con agujeros del Excel |
| `carrera` · entrenos originales del coach | **1 616** = exactamente lo que trae la hoja `CARRERA` |

---

## 8. Aparte: la `description` del bloque 512 (natación Z3)

Corrección **independiente de la reimportación**, hecha con la autorización condicionada
del entrenador. El diff demuestra el caso:

La escalera completa de `natacion / Z3 / desarrollo_activar` es, por nivel:

```
N1  6x100Z3 c/2'      (send_off 120 s)
N2  7x100Z3 c/1'50"   (110 s)
N3  «crol»            (structure = 8 x 100 m Z3, send_off 105 s)   ← el hueco
N4  9x100Z3 c/1'40"   (100 s)
N5  10x100Z3 c/1'35"  (95 s)   …  N10 14x100Z3 c/1'5" (65 s)
```

La `structure` era **correcta y encajaba** (6, 7, **8**, 9, 10 ×100; 120, 110, **105**,
100, 95 s). Solo el texto estaba mal. Nuevo valor, con el formato exacto de sus hermanos
(apóstrofo y comilla **rectos**, no tipográficos, como el resto de natación Z3):

```
'crol'  →  8x100Z3 c/1'45"
```

**Dos filas, no una:** el bloque 512 tiene los peldaños 1 y 2 y **ambos** decían `'crol'`
(son el par duplicado que ya señalaba el diff en los 10 niveles de esta columna). Corregir
solo uno habría dejado el bloque incoherente.

Comprobado que el texto nuevo **re-parsea exactamente a la `structure` ya guardada**, así
que un futuro `backfill-parse-structures` no producirá deriva.

Sigue abierto, y necesita decisión tuya: **los peldaños 1 y 2 son duplicados exactos en
los 10 niveles** de esta columna. ¿Es una escalera real de 2 peldaños repetidos, o falta
contenido?

---

## 9. Sorpresas

1. **Los 90 borrados arrastraron 360 filas de `workout_variations`** (`ON DELETE CASCADE`).
   Es la caché de propagación de la familia *Habilidad de mantener · Ciclismo Z5*, y era
   basura: las 360 tenían `structure = {"steps": []}` — vacía. Quedan las 40 del N10.
   Están todas en la copia de seguridad.

2. **Los 90 borrados eran los únicos `partial` de ciclismo Z5.** El recuento de
   `structure_status` cuadra al céntimo: 361 − 90 + 10 = **281 partial**.

3. **Los 10 `partial` nuevos no son medibles en dureza** (`hardness` NULL). Son el único
   patrón que el parser no cubre: la **serie descendente** del peldaño 6 de
   carrera Z5 · Habilidad (`1500/1000/500Z5 r=4’/3’`, `4000/3000/2000/1000Z5 r=5’/4’/3’`).
   Añadir el patrón `d1/d2/d3ZONA r=r1/r2` al parser los recuperaría de golpe — 10 filas
   con dureza y 10 escaleras con la mecánica bien medida en su punto medio. No es urgente:
   ya conviven con otras 271 filas `partial` del catálogo.

4. **Una errata más del Excel, NO corregida** (no estaba en tu lista de cinco):
   `carrera Z5 · Habilidad · N5 p6` dice `2500/2000/1500/Z5 r=5’/4’/3’` — hay una barra
   suelta antes de `Z5`, como si faltara la cuarta distancia. Sus hermanos (N6 y N7) dicen
   `2500/2000/1500/1000Z5`. **Muy probablemente falta `1000`**, pero lo he dejado tal cual
   está en tu libro: dime tú.

5. **El lector de `.xlsx` iba mal y lo detecté a tiempo.** El script lee el Excel sin
   dependencias nuevas (un ZIP + XML a mano). La primera versión tenía un bug sutil: en las
   celdas **autocerradas** (`<c .../>`) la expresión regular se comía la celda *siguiente*,
   desplazando columnas enteras. Se vio porque dos de las seis columnas objetivo
   "desaparecían" y el script **abortó en vez de importar de menos**. Corregido y validado
   con la huella MD5 de §7.4 contra el lector independiente de la auditoría previa.

---

## 10. Cómo repetir esto

```bash
# Simulacro: no escribe nada, reporta lo que haría
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/reimport-carrera-excel.ts

# De verdad
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/reimport-carrera-excel.ts --apply

# Refrescar columnas derivadas
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/backfill-hardness-metrics.ts
npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/verify-hardness-metrics.ts
```

Flags: `--only=purge,fix,import` para ejecutar fases sueltas · `--xlsx=<ruta>` para otro
libro · `--dump=<ruta>` para volcar a JSON lo que leería o insertaría.

Por defecto **no escribe**: hay que pedir `--apply` explícitamente.

---

## 11. Lo que queda pendiente de tu decisión

| # | Qué | Estado |
|---|---|---|
| 1 | `natacion Z3 · Activar`: peldaños 1 y 2 duplicados exactos en los 10 niveles | abierto (§8) |
| 2 | `carrera Z5 · Habilidad N5 p6`: `2500/2000/1500/Z5` — ¿falta `1000`? | abierto (§9.4) |
| 3 | Añadir el patrón de serie descendente al parser (recupera 10 `partial`) | propuesta (§9.3) |
| 4 | `carrera Z8 · Mant.` N3–N6: la fuente da `30"` de tiempo-en-zona y la BD tiene NULL | pendiente, §7.5 punto 6 del diff — fuera del alcance de esta tarea |
| 5 | Revisar `docs/bd/` y la Hoja del catálogo: carrera pasa de 1 016 a 1 616 | pendiente |
