# Lote piloto — peldaños de carrera Z3 (agente peldañista)

> Encargo del coach. **Solo lectura** en Supabase (proyecto `nlxoxzvtykvjuzbwkubs`,
> tablas `workout_blocks`/`workouts`/`workout_families`, verificado con SQL antes
> de escribir este lote). Cero INSERT/UPDATE ejecutados — este fichero ES el
> lote para revisión. Fuente de verdad para el "toque": las descripciones de
> texto (no el `structure` jsonb, ver duda 1). Doctrina:
> [`doctrina-escalera.md`](../../../specs/autoria-directa-entrenador/doctrina-escalera.md) · Informe previo:
> [`informe-peldanos-unicos.md`](informe-peldanos-unicos.md) §4.1-4.2.

## Identificación verificada por SQL

| Bloque | Familia (`workout_families`) | discipline/zone/objective | Nivel | Target | vi existentes |
|---|---|---|---|---|---|
| **10** | `0c5bccaf-…` "Activar y recuperar · Carrera Z3" (canónico) | carrera/Z3/`desarrollo_activar` | N10 | 4800s = 80' | vi5-10 |
| **20** | `5f38ca4f-…` "Mantenimiento · Carrera Z3" (canónico) | carrera/Z3/`mantenimiento` | N10 | 2400s = 40' | vi5-10 |
| **8** | `0c5bccaf-…` (misma familia que bl.10) | carrera/Z3/`desarrollo_activar` | N8 | 4080s = 68' | solo vi10 |
| **18** | `5f38ca4f-…` (misma familia que bl.20) | carrera/Z3/`mantenimiento` | N8 | 2160s = 36' | solo vi10 |

Confirmado: bl.8/10 comparten familia (`desarrollo_activar`), bl.18/20 comparten
familia (`mantenimiento`); ambas con `scaling_rule=null` y `canonical_block_id`
= 10 y 20 respectivamente. Pace implícito por el propio `vi10`: bl.18 →
9000m/36'=4'00"/km; bl.8 → 19000m/68'=3'34,7"/km (familias independientes, no
las igualo entre sí — ver duda 6).

---

## Bloque 20 — carrera / Z3 / mantenimiento / N10 (total 40' = 2400s)

| vi | Origen | Texto | Z3 entregado | Total | Por qué ese salto |
|---|---|---|---|---|---|
| 1 | **GENERADO** | `10x(1’Z3+3’Z1)` | 10' (25%) | 40'00" | N=10 fijo, tramo de 1' — el más suave y fragmentado de la escalera |
| 2 | **GENERADO** | `8x(2’Z3+3’Z1)` | 16' (40%) | 40'00" | +1' de tramo (1'→2'), 2 reps menos: primera subida de densidad |
| 3 | **GENERADO** | `5x(4’Z3+4’Z1)` | 20' (50%) | 40'00" | el tramo dobla a 4' y r sube a 4' para sostenerlo; reps caen a 5 |
| 4 | **GENERADO** | `5x(5’Z3+3’Z1)` | 25' (62,5%) | 40'00" | misma mecánica que vi7-9 (N=5 fijo, +1' trabajo/−1' descanso); último peldaño antes de que vi5 rompa a pirámide |
| 5 | BORJA verbatim | `10+8+6+4+2’Z3 r=3’Z1` | 30' | 42'00"* | — |
| 6 | BORJA verbatim | `7+6+5+4+3+2+1’ r=2’Z1` | 28' | 40'00" | — |
| 7 | BORJA verbatim | `4x(6’Z3+4’Z1)` | 24' | 40'00" | — |
| 8 | BORJA verbatim | `4x(7’Z3+3’Z1)` | 28' | 40'00" | — |
| 9 | BORJA verbatim | `4x(8’Z3+2’Z1)` | 32' | 40'00" | — |
| 10 | BORJA verbatim | `40’Z3` | 40' | 40'00" | — |

\* vi5 ya se desvía +2' del nominal en la BD real (irregularidad orgánica
preexistente, no la toco).

## Bloque 10 — carrera / Z3 / desarrollo_activar / N10 (total 80' = 4800s)

Generado por **la misma transformación que Borja ya usó** en este bloque para
vi7-9 (reps ×2, mismo W/R, mismo % Z3 que su gemelo en bl.20):

| vi | Origen | Texto | Z3 entregado | Total | Por qué ese salto |
|---|---|---|---|---|---|
| 1 | **GENERADO** | `20x(1’Z3+3’Z1)` | 20' (25%) | 80'00" | réplica de bl.20-vi1 con reps×2 (misma mecánica que Borja usó en vi7→vi7) |
| 2 | **GENERADO** | `16x(2’Z3+3’Z1)` | 32' (40%) | 80'00" | réplica de bl.20-vi2 con reps×2, mismo 40% Z3 |
| 3 | **GENERADO** | `10x(4’Z3+4’Z1)` | 40' (50%) | 80'00" | réplica de bl.20-vi3 con reps×2, mismo 50% Z3 |
| 4 | **GENERADO** | `10x(5’Z3+3’Z1)` | 50' (62,5%) | 80'00" | réplica de bl.20-vi4 con reps×2, mismo 62,5% Z3; un peldaño bajo el ~70% de vi5 |
| 5 | BORJA verbatim | `2x(10+8+6+4+2’Z3 r=3’Z1)r=2’Z1` | 60' | 86'00"* | — |
| 6 | BORJA verbatim | `10+9+8+7+6+5+4+3+2+1’ r=3’Z1` | 55' | 82'00"* | — |
| 7 | BORJA verbatim | `8x(6’Z3+4’Z1)` | 48' | 80'00" | — |
| 8 | BORJA verbatim | `8x(7’Z3+3’Z1)` | 56' | 80'00" | — |
| 9 | BORJA verbatim | `8x(8’Z3+2’Z1)` | 64' | 80'00" | — |
| 10 | BORJA verbatim | `80’Z3` | 80' | 80'00" | — |

\* vi5/vi6 ya se desvían +6'/+2' del nominal en la BD real (mismo patrón que
bl.20-vi5, preexistente).

---

## Bloque 18 — carrera / Z3 / mantenimiento / N8 (ancla 9000 m, nominal 36' = 2160s)

Sin precedente de fragmentación (solo `vi10` continuo) — dosis en METROS fija
en **9000 m** para las 10 filas (eje peldaño-tier, doctrina §1); fragmento en
serie estilo Borja ("`3x3000Z3 r=2’Z1`") con transiciones Z1 cortas y crecientes
con el tramo (§2.3). El tiempo total sube modestamente sobre el nominal al
sumar las transiciones — ver duda 2.

| vi | Origen | Texto | Z3 entregado | Total | Por qué ese salto |
|---|---|---|---|---|---|
| 1 | **GENERADO** | `18x500Z3 r=20"Z1` | 9000 m | ≈41'40" | pieza mínima de la familia (500 m), máxima fragmentación de la escalera |
| 2 | **GENERADO** | `15x600Z3 r=25"Z1` | 9000 m | ≈41'50" | +100 m de tramo, 3 reps menos que vi1 |
| 3 | **GENERADO** | `12x750Z3 r=30"Z1` | 9000 m | ≈41'30" | tramo a 750 m, cuarto de camino al km |
| 4 | **GENERADO** | `10x900Z3 r=35"Z1` | 9000 m | ≈41'15" | tramo roza el km; reps bajan a 10 |
| 5 | **GENERADO** | `9x1000Z3 r=40"Z1` | 9000 m | ≈41'20" | tramo redondo de 1000 m ("la milla" del reparto), 9 reps |
| 6 | **GENERADO** | `6x1500Z3 r=1’Z1` | 9000 m | ≈41'00" | salto a 1500 m; primer tramo >1 km, reps caen a 6 |
| 7 | **GENERADO** | `5x1800Z3 r=1’10"Z1` | 9000 m | ≈40'40" | 1800 m por tramo, ya cerca de un quinto del volumen en una sola pieza |
| 8 | **GENERADO** | `3x3000Z3 r=1’40"Z1` | 9000 m | ≈39'20" | 3x3000: el tramo iguala a un tercio del volumen completo |
| 9 | **GENERADO** | `2x4500Z3 r=2’20"Z1` | 9000 m | ≈38'20" | 2x4500: mitad y mitad, último peldaño antes del continuo |
| 10 | BORJA verbatim | `9000Z3` | 9000 m | 36'00" | — |

## Bloque 8 — carrera / Z3 / desarrollo_activar / N8 (ancla 19000 m, nominal 68' = 4080s)

**Revisado tras veredicto del juez** (v2 de esta tabla): la v1 usaba piezas
matemáticamente exactas pero irreales (760/950/2375/11500/7500 — nadie
prescribe eso). Regla nueva **solo para este bloque**: PIEZAS REDONDAS
(800/1000/1500/2000/2500/3000/4000… y partidos de miles redondos) con
**tolerancia ±3% sobre el ancla de 19000 m** — el desvío orgánico de Borja
(+2' a +6' en bl.10/20) es legítimo por ser SU estilo; la pieza rara no lo es.
Reparto: reps puras donde cuadran limpias (vi1, vi2); "Nx pieza + cierre
redondo" donde no (vi3-vi7, mismo patrón que el propio juez sugirió para
vi6); partidos de corte redondo en vi8-vi9. El reloj total sigue subiendo
sobre el nominal 68' por las transiciones cortas Z1 (misma lógica que el
resto del lote, no afectada por la regla de redondez):

| vi | Origen | Texto | Z3 entregado | Desvío | Total | Por qué ese salto |
|---|---|---|---|---|---|---|
| 1 | **GENERADO** | `24x800Z3 r=25"Z1` | 19200 m | +1,05% | ≈78'18" | pieza redonda mínima (800 m), 24 reps — el más fragmentado de la escalera |
| 2 | **GENERADO** | `19x1000Z3 r=30"Z1` | 19000 m | 0% | ≈77'00" | pieza redonda de 1000 m ("la milla"), 19 reps — ancla exacta |
| 3 | **GENERADO** | `12x1500+1000Z3 r=35"Z1` | 19000 m | 0% | ≈75'00" | tramo sube a 1500 m; 12 reps + 1000 m de cierre para cuadrar exacto |
| 4 | **GENERADO** | `9x2000+1000Z3 r=40"Z1` | 19000 m | 0% | ≈74'00" | tramo a 2000 m; 9 reps + 1000 m de cierre, ancla exacta |
| 5 | **GENERADO** | `7x2500+1500Z3 r=45"Z1` | 19000 m | 0% | ≈73'15" | tramo a 2500 m; 7 reps + 1500 m de cierre, ancla exacta |
| 6 | **GENERADO** | `6x3000+1000Z3 r=50"Z1` | 19000 m | 0% | ≈73'00" | tramo a 3000 m; 6 reps + 1000 m de cierre — patrón sugerido en la revisión |
| 7 | **GENERADO** | `4x4000+3000Z3 r=1’Z1` | 19000 m | 0% | ≈72'00" | tramo a 4000 m; 4 reps + 3000 m de cierre, ya solo 5 piezas |
| 8 | **GENERADO** | `10000+9000Z3 r=1’30"Z1` | 19000 m | 0% | ≈69'30" | asimétrico de corte redondo: la mitad grande roza el continuo |
| 9 | **GENERADO** | `12000+7000Z3 r=1’Z1` | 19000 m | 0% | ≈69'00" | asimétrico más desequilibrado que vi8; último peldaño antes del continuo |
| 10 | BORJA verbatim | `19000Z3` | 19000 m | 0% | 68'00" | — |

---

## Decisiones que tomé y dudas para el coach

1. **Bug de parser, no de Borja**: el `structure` jsonb de bl.10/20 vi5-vi6 ya
   en producción convierte mal la notación de unidad compartida al final
   (`10+8+6+4+2’Z3` → `distance_m:10,8,6,4` en vez de minutos; solo el último
   término con `’` explícito se convierte bien). Confirmado en
   `lib/workouts/parser.ts` (`parseLeaf` asume metros para números desnudos en
   carrera). Mi fuente de verdad para todo este lote son las DESCRIPCIONES de
   texto, no ese jsonb. Reparar el parser es un cambio aparte, no lo toco aquí.
2. **Invariante de duración**: en bl.20/10 (minutos) cuadré 40'/80' exactos en
   todo lo generado (Borja mismo se desvía +2' a +6' en vi5/vi6, ya así en BD).
   En bl.18/8 (metros) prioricé el ANCLA de metros exacta (regla más fuerte,
   "sumando siempre los metros del ancla") y dejé que el reloj total suba
   6-15% al meter transiciones Z1 cortas — mismo patrón de desvío orgánico que
   ya existe en bl.10/20.
3. **Revisión de estilo del juez en bl.8** (v2 de esa tabla): la v1 cuadraba
   el ancla al metro exacto pero con piezas irreales (760/950/2375 m, partido
   11500+7500 — matemática perfecta, nadie las prescribe). Regla nueva **solo
   para bl.8**: piezas redondas (800/1000/1500/2000/2500/3000/4000… y
   partidos de miles redondos como 10000+9000/12000+7000) con tolerancia
   ±3% sobre el ancla de 19000 m — el desvío orgánico de Borja (+2' a +6' en
   bl.10/20) es legítimo por ser su estilo; la pieza rara no lo es. Desvío
   real resultante: vi1 +1,05% (24x800=19200); vi2-vi10 cuadran exactos
   (0%) usando compuestos "Nx pieza + cierre redondo". Bl.18 NO se tocó
   (ya venía aprobado por el juez con el método v1).
4. Bl.8/18 no tenían NINGÚN precedente de fragmentación (solo `vi10`
   continuo): reps, tramos y fricción de descanso son propuesta mía al 100%.
   Confianza más baja que en bl.10/20, donde solo extrapolé un gradiente que
   Borja ya había dibujado en vi5-vi9.
5. Descansos de bl.8/18 los mantuve deliberadamente cortos (20"→2'20"),
   asumiendo "continuo con respiros de avituallamiento", no series con
   recuperación completa. El coach podría preferir aún más cortos, o ninguno.
6. El pace implícito difiere entre bl.18 (4'00"/km) y bl.8 (3'34,7"/km) al
   mismo nivel N8 — son familias independientes (`mantenimiento` vs
   `desarrollo_activar`), no los igualé entre sí.
7. Cero escritura en BD: no toqué `vi5-10` existentes de bl.10/20 ni el `vi10`
   de bl.8/18.
8. El orden vi1→vi4 (bl.10/20) y vi1→vi9 (bl.8/18) es monótono en densidad Z3
   como pide el encargo; comparado contra el vi5-vi9 real (que SÍ tiene
   "toque" no-monótono, ya documentado en el informe) puede leerse un pequeño
   escalón irregular al empalmar — es esperable, no un error mío.
9. Confianza global: **alta** en la mecánica de bl.10/20 (deriva directo de
   reglas que Borja ya usa en la misma familia); **media** en los valores
   exactos de fricción/descanso de bl.18 y **media-baja** en bl.8 v2 (piezas
   redondas nuevas, sin precedente propio, ajustadas a ciegas al veredicto
   del juez sin poder re-testear).

## Cómo se sembraría (sin ejecutar nada)

Por cada fila generada: un `INSERT INTO workouts (block_id, variation_index,
description, structure, structure_status, peldano_locked, source)`. El
`structure` **debe construirse a mano** (o con un parser corregido — ver duda
1), no pasando el texto por el parser actual, para no heredar el mismo bug que
ya corrompe bl.10/20 vi5-vi6. Dos ejemplos de `structure` correcto:

```jsonc
// bl.20 vi1 — 10x(1'Z3+3'Z1)
{ "steps": [{ "type": "repeat", "reps": 10, "children": [
    { "type": "interval", "target": { "zone": "Z3" }, "duration_s": 60 },
    { "type": "interval", "target": { "zone": "Z1" }, "duration_s": 180 }
]}], "version": 1 }

// bl.18 vi1 — 18x500Z3 r=20"Z1
{ "steps": [{ "type": "repeat", "reps": 18, "children": [
    { "type": "interval", "target": { "zone": "Z3" }, "distance_m": 500 },
    { "type": "rest", "target": { "zone": "Z1" }, "duration_s": 20 }
]}], "version": 1 }
```

`structure_status='parsed'` (verificado a mano), `peldano_locked=false`
(igual que el resto de la familia), `source` propongo un valor nuevo tipo
`'peldanista_pilot'` para poder auditar/filtrar este lote después, y
`parent_workout_id=null`. Antes de insertar: decidir si el `source` distinto
es señal suficiente para el coach al revisar, o si prefiere marcarlo de otra
forma (campo `notes` del bloque, por ejemplo).
