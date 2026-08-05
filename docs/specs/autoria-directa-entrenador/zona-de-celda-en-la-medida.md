# La zona de la celda alimenta la medida — P0-5 cerrado

> Decisión del coach (2026-08-05, «pregunta uno sí»): **cuando una pieza de
> TRABAJO no lleva etiqueta de zona en el texto, la zona de la CELDA alimenta
> la medida**. Hasta hoy ese trabajo contaba como recuperación EN SILENCIO:
> nado Z7 estaba ciega al 80 % (160/200 sin medir — P0-5 de
> [`revision-catalogo-2026-08-05.md`](revision-catalogo-2026-08-05.md)) y los
> `4x25` sin zona del v8 de nado Z6 activar fabricaban picos falsos (flag
> `za_falsos_parser` en 10 celdas de
> [`semantica-catalogo-completo.md`](semantica-catalogo-completo.md)).
>
> Ejecutado 2026-08-05. Código: `lib/workouts/hardness.ts` (+ paso de la zona
> por todos los caminos de persistencia). **553 filas re-medidas (434 ganan
> medida, 119 corrigen la que tenían) · nado Z7 pasa de 40/200 a 200/200 ·
> bici Z8 de 0/200 a 200/200 · las 2 columnas de carrera Z3 sembradas ayer,
> INTACTAS por checksum.** Suite 5085+ tests en verde · `tsc` limpio ·
> `verify-hardness-metrics` en sincro total (3326/3326 workouts, 462/462
> blocks).

## El criterio de herencia, exacto

La herencia es **de MEDIDA, no de espina**: la `structure` del coach no se
reescribe (ni parser ni normalización — fabricarían etiquetas que él nunca
escribió). Vive en `measureHardness` (`lib/workouts/hardness.ts`), que es
donde se decide qué es trabajo:

1. **Solo pasos con forma de trabajo.** Un `rest` sigue siendo rest, lleve la
   zona que lleve — el arreglo de ayer
   ([`arreglo-descansos-sin-zona.md`](arreglo-descansos-sin-zona.md): el
   send-off y el descanso sin zona cortan la racha) no se toca. `crossUnit` y
   `densityReliable` tampoco cambian.
2. **"Sin zona" = `target.zone` ausente.** Un paso con `pct`/modificador pero
   sin zona (`5x6" al 100%` de bici Z8) es un paso mudo y hereda; un paso con
   OTRA zona explícita es intocable, y una zona irreconocible (`"suave"`)
   bloquea la herencia entera (no podemos verificar unanimidad).
3. **Guard de UNANIMIDAD, sobre el árbol entero.** Se hereda SOLO si todos
   los pasos no-rest que declaran zona declaran EXACTAMENTE la declarada por
   el caller (vacuamente cierto si ninguno declara). Un solo paso de trabajo
   con otra zona — los `4x300…Z6` en celda Z5 de b69, las rotaciones
   multi-zona de bici Z6 (b155-164) — y NO se hereda nada: ahí el texto
   demuestra que etiqueta lo que quiere etiquetar y el paso mudo es
   genuinamente ambiguo (¿técnica? ¿andamio? ¿la zona de la celda?).
   **Mejor sin medir que mal medido.** Global y no por grupo de hermanos: la
   ambigüedad no depende del nivel de anidamiento, y la regla global se
   audita en SQL con una consulta.
4. **Sin zona declarada por el caller NO hay herencia.** La inferencia sola no
   basta (sería fabricar medida de la nada): una llamada a secas mide
   exactamente igual que siempre. La zona entra por `opts.cellZone` (caminos
   de persistencia) o por el `opts.targetZone` ya existente (generador,
   alternativas, MCP — que ya median contra la zona de su celda).
5. **La celda NUNCA pisa la inferencia en el ranking.** `cellZone` completa
   (`targetZone impuesta ?? inferida ?? celda`): un entreno mixto se sigue
   midiendo contra su zona más alta (la doctrina medida de
   `DEFAULT_WORK_TOLERANCE`), y las 40 filas medidas cuya zona inferida ≠
   celda (nado Z5: 36, bici: 4) conservan su medida bit a bit.

Verificado contra el catálogo completo antes de escribir una línea (censo
SQL recursivo sobre las espinas): 434 filas mudas unánimes desbloqueadas, 46
ambiguas bloqueadas por el guard, 0 filas medidas con ranking alterado.

### Por dónde viaja la zona de la celda

| Camino | Cómo llega |
|---|---|
| `scripts/backfill-hardness-metrics.ts` · `verify-hardness-metrics.ts` | mapa `block→zones.code` al arrancar (espejo exacto, o el guard vería fantasmas) |
| `catalog-cell-core.ts` (upsert celda/lote/escalera, variación nueva) | `coord.zone_code` / `cell.zone_code` |
| `catalog-cell-core.ts` (aplicar variación referenciada) | lookup `fetchCellZoneOfBlock` (best-effort) |
| `propagate-family.ts` (peldaños derivados) | zona de la familia, una lectura por propagación |
| `save-block-actions.ts` (bloque desde segmento) | lookup de `zones.code` por `zone_id` del form |
| `proposals-actions.ts` (RPC + refresh de métricas) | embed `workout_blocks(zones(code))` |
| `assignment-structure-edit.ts` (copias del coach) | `cellZone` en los builders puros, aportado por el action |
| `alternative-tools.ts` · `mcp/workouts.ts` · `rung-generator.ts` | ya pasaban `targetZone` = zona de celda — sin cambios, ganan la herencia gratis |

## Antes / después

Números de BD, misma consulta antes y después de la re-medición.

### Nado Z7 (b195-214) — la columna ciega

| | Antes | Después |
|---|---|---|
| Medidos | **40 / 200** | **200 / 200** |
| `18x50 c/1'` (#498) | sin medir | za=900 · 18 piezas · h=0,056 |
| `20x50 c/1'` (#581) | sin medir | za=1000 · 20 piezas · h=0,050 |
| `2x(3x50 c/2') R';3' o 200Z1` (#5) | sin medir | za=300 · 6 piezas · h=0,167 (el «o 200Z1» es NOTA del descanso: no suma) |

### Nado Z6, los v8 de activar (b105-114) — los picos falsos

| Bloques | v8 antes | v8 después |
|---|---|---|
| b105-108 | **0,333** (pico) | **0,167** — cae EXACTO en la meseta 0,17 que la re-lectura describía |
| b109-110 | 0,167 | 0,111 |
| b111-112 | 0,111 | 0,083 |
| b113-114 | 0,083 | 0,067 |

La escalera de b105 queda vi1=0,067 · vi2-vi10=0,167: la meseta de rotación
pura, sin pico fabricado. El `za_falsos_parser` de b124 v4/v9 también sana:
za 1200 → **1800** («el volumen real es 1.800 clavado», decía el piloto — y
ahora la BD lo dice también).

### Carrera Z3, las 2 columnas de ayer — INTACTAS

```
md5(hardness ordenada de b1-9 + b11-19)
antes:   2313db4a47d0aae98571a073d4c44117
después: 2313db4a47d0aae98571a073d4c44117   ← idéntico
```

Cero filas de las columnas nuevas re-medidas (sus textos llevan zona en cada
pieza). **b10/b20 vi6** (`10+9+8+…+1' r=3'Z1`, las celdas N10 viejas) SÍ
ganan medida — h=0,328 con densidad FIABLE (todo en segundos) — y era
exactamente el caso que el juez señaló («un Z3 en el texto lo arregla»: la
celda lo arregla sin tocar el texto). Su flag `sin_medir_parcial` queda
obsoleto para el semantizador.

### La colateral que el encargo no pedía pero la decisión implica

La regla es del catálogo entero, no de nado. Ganan medida además:

| Columna | Antes → después | Qué era |
|---|---|---|
| **bici Z8 entera (b267-286)** | **0/200 → 200/200** | sprints `Nx6-30" al 100% R'=…` — pct sin zona |
| bici Z6 (fuera de b155-164) | +39 | multi-serie con piezas mudas |
| carrera Z4 | +18 (y 6 corrigen) | `2x(3'+2'+1' r=1'30) r=3'z1` y familia |
| nado Z8 | +12 (y 30 corrigen) | series mudas junto a etiquetadas |
| carrera Z5/Z8, bici Z7, nado Z5/Z6 | 119 corrigen en total | trabajo mudo que contaba como descanso (`2x(1000Z4 r=2'+3x500 r=1')`: za 2000→5000, h 0,5→0,2) |

Bloqueados por el guard (46 filas, se quedan como estaban a propósito):
b69-72 (nado Z5 con etiquetas Z6 — re-notación del coach pendiente),
b155-164 (bici Z6 habilidad multi-zona — los 10 únicos no-medibles que
quedan en la BD con espina), b255-260 (nado Z8). Total BD: **2.882 → 3.316
medidos** de 3.326.

## Canónicos de metros (paso 4)

`backfill-zone-volume-meters.ts` tras la re-medición: **7 celdas ganan
canónico** — carrera Z5 habilidad N1/N2/N3/N6/N7 (b534/540/546/564/570:
3000-7000 m, ahora que su volumen completo es visible y constante) y los N10
de nado Z6 activar (b114: 1500) y habilidad (b124: **1800**). Las 3
referencias del script validan ✓. Nado Z7 NO gana canónico: sus espinas son
de volumen creciente y el guard del P0-3 las retiene (95 bloques) — correcto,
no un fallo.

## Drift de linealidad (paso 5)

Para los **120 bloques con semántica** cuya espina cambió de métricas se
recalcularon las dos corr en SQL y se hizo `jsonb_set` SOLO de
`progression_semantics.linealidad` (+ `calculada_en: 2026-08-05`), guard
`origen<>'coach'` activo (0 encontrados). Perilla/dirección/flags/nota
intactos (verificado en b105). **53 bloques se mueven >0,3** (o pasan de
null a valor) — candidatos a re-lectura del semantizador, NO re-leídos aquí:

- **nado Z7 (b195-214, los 20)**: `medidos 2→10`. Los ±1,000 eran espejismos
  de 2 puntos; ahora hay señal real (b195 ld 1,000→0,611; b205-208
  null→0,221 con lv 0,646). El `sin_medir_parcial` de la columna queda
  obsoleto.
- **bici Z8 (b267-286, los 20)**: `medidos 0→10` — columna entera nace con
  señal. Ojo del semantizador: mantenimiento sale con **ld negativa**
  (b281-286: −0,72…−0,98) y lv +0,95 — la dureza BAJA por el índice mientras
  el volumen sube (más sprints = más piezas = menos continuidad). Es la firma
  esperable de columnas de sprints; que lo lea quien lee.
- **nado Z6**: b109/b110 (lv −0,15→+0,41), b114 (lv −0,29→null, za constante
  al sanar los mudos), b123 (lv 0,07→0,72), b124 (ld 0,49→0,39, lv→null).
  Los `za_falsos_parser` de b105-114 son ahora candidatos a retirada.
- **nado Z8**: b255-258 (lv −0,44→+0,11/0,18).
- **bici Z6**: b163/b164 (ld 0,25…0,30→−0,06…−0,13, medidos 5-6→9).
- **nado Z5**: b71 (ld 0,23→0,42, lv 0,52→−0,33).
- **carrera Z5**: b546 (lv 0,17→null — volumen constante al completarse).

Bajo el umbral: el resto hasta 120 (incluye b10/b20, b35-52, b105-108 con
Δld ≤ 0,03, b115-122, b142-143, b195-214 parciales, b215-224, b292-294,
b534/540/552/558/564/570).

## Verificación

1. `npx vitest run` — suite completa en verde (los 2 ficheros de test míos:
   19 fixtures nuevas E2E texto→medida con los textos literales de la BD +
   contra-fixtures de lo que NO debe cambiar). El único fichero rojo durante
   la pasada fue de la sesión concurrente de swim (pasa 49/49 en aislamiento).
2. `npx tsc --noEmit` — limpio (un error preexistente en
   `scripts/eval/_tmp-rag-inventory.ts`, fichero temporal sin trackear de la
   sesión concurrente, no de este cambio).
3. `verify-hardness-metrics` — 3326/3326 workouts y 462/462 blocks en sincro.
4. SQL: checksum carrera Z3 idéntico · nado Z7 200/200 · v8 en meseta ·
   canónicos #5/#36/#498/#596/#1386/#1565/#2315 clavados a las fixtures.

Backups en `~/entrenos-backups/`:
- `medida-zona-celda.2026-08-05T21-46-04-854Z.jsonl` (3788 líneas: las 9
  columnas de métrica de los 3326 workouts + mecánica y semántica de los 462
  blocks — rollback = UPDATE de esas columnas + re-backfill).
- `backfill-zone-volume-meters.2026-08-05T21-47-48-641Z.jsonl` (rollback a
  NULL de los 7 canónicos nuevos).

## Deuda conocida (documentada, no introducida)

- `alternative-tools.ts` persiste patches medidos con `targetZone` = celda
  (ranking celda-primero) mientras el backfill/verify miden con `cellZone`
  (ranking inferencia-primero). Para candidatos de una sola zona — todos los
  reales — es idéntico; divergiría solo en un candidato mixto con zonas por
  encima de su celda, que hoy no existe. Si aparece, decidir cuál de las dos
  posturas es la del catálogo.
- Los flags `za_falsos_parser` (b105-114) y `sin_medir_parcial` (b10/b20,
  b195-214) quedan OBSOLETOS en la semántica: los retira el semantizador en
  su re-lectura, no este arreglo.
