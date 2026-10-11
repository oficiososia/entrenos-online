# Arreglo del P0-1 — el descanso sin zona ya no suelda repeticiones

> Cierra el **P0-1** de [`revision-catalogo-2026-08-05.md`](../../../specs/autoria-directa-entrenador/revision-catalogo-2026-08-05.md):
> cuando el descanso no llevaba etiqueta de zona (send-off `c/…` de nado, `R=`/`R'` de
> carrera/bici con texto alrededor), la medida fundía las repeticiones en una sola pieza,
> la continuidad se iba a 1,000 y la BD afirmaba cosas fisiológicamente imposibles
> (`9x100 Z7 c/4'` = 900 m CONTINUOS a Z7). **101 peldaños afectados, 85 con dureza
> inflada ≥ 0,7. Curados: 88/101.** Los 13 restantes son texto roto de verdad y quedan
> flaggeados, no inventados.
>
> Ejecutado 2026-08-05. Código: `lib/workouts/hardness.ts` + `lib/workouts/parser.ts`.
> Suite completa 253 ficheros / 4944 tests en verde · `tsc --noEmit` limpio ·
> `verify-hardness-metrics` en sincro total (3326 workouts, 462 blocks).

## La causa era doble

1. **El send-off era invisible para la medida.** El parser YA guardaba `c/1'45`,
   `C/2'`, `c/2 Z8`, `c/1:45` como `send_off_s` del interval — con y sin zona, con y
   sin espacio antes. La convención del repo es que la salida **NO emite paso `rest`**
   (test «c/ (send_off) NO se confunde con /rest» en `parser.test.ts`; el publicador
   cuenta la salida, un rest extra doblaría el descanso al reloj). Pero
   `measureHardness` no sabía nada de `send_off_s`: los intervals quedaban adyacentes
   y `flatten` los fundía en un solo tramo. **El corte tenía que ocurrir en la medida,
   no en el árbol** — que es exactamente el arreglo (a) que proponía el informe del juez.
2. **Tres notaciones no parseaban y nunca-degradar congelaba espinas viejas.** `2x60"
   prog a Z8 R=3'` (progresión solo-destino), `10x2' PZ5 cuesta 5%. R':2' activo`
   (coletilla del descanso + punto tras el modificador) caían a `partial`; la guarda 3
   de `reparse-workout-structures.ts` (correcta) impedía re-aplicar sobre las espinas
   `parsed` heredadas de parser viejo/LLM, que tenían el `R=` FUERA del repeat — y
   fuera del repeat las N repes se funden igual.

## El arreglo

- **`lib/workouts/hardness.ts`** — un interval con `send_off_s > 0` corta el
  `currentBout` tras cada repetición. El descanso del send-off existe (se nada la
  pieza y se espera el arranque) pero no está cuantificado (depende del ritmo real
  del atleta): recibe el mismo tratamiento que la dosis en la otra unidad — no suma,
  corta la racha y deja `densityReliable=false` (la dureza se apoya solo en la
  continuidad, que es exacta).
- **`lib/workouts/parser.ts`** —
  - `prog a Zx` / `progresivo a PZx` **sin zona de origen**: no es rampa medible (falta
    el origen); el esfuerzo TERMINA en la zona de llegada y el coach lo archiva entero
    en ella. Se conserva el texto como `target.modifier` y la zona pasa al esfuerzo si
    no traía otra. La rampa completa `Zx a Zy` no cambia. Con el texto ya parseable, el
    convenio existente `repsWouldFuse` mete el `R=` DENTRO del repeat (mismo trato que
    `3x40"Z7 R':3'Z1`).
  - Coletilla **`activo`/`activa`** pegada al valor de la recuperación → nota del
    `rest` (`\b` estricto: `activación` no se traga).
  - **Puntuación colgante** (`.`/`,`) al final de un leaf se descarta: `cuesta 5%.`
    dejaba un punto que tapaba la zona.
- La zona del descanso sigue siendo **opcional** en toda la familia `r=/R=/r'/R'/r:/R:`
  (ya lo era: el paso `rest` sin zona corta racha igual); lo documenta ahora el
  comentario de `RECOVERY_RE`.

Qué NO se hizo, y por qué: el send-off NO emite paso `rest` en el parser. Lo impide
una convención grabada a propósito (test citado arriba) y el camino de publicación:
`send_off_s` es la representación canónica de la salida y el ICU la publica como tal.
Emitir un rest habría cambiado miles de espinas correctas y doblado el descanso al
atleta. El mandato «token de descanso → paso de descanso» queda cubierto por la familia
`r=/R=` (que ya lo hacía y ahora parsea también estos textos) y por el corte de racha
del send-off en la medida.

## Patrones, con antes/después medido (filas reales de la BD)

| Patrón | Ejemplo (id) | Antes | Después |
|---|---|---|---|
| `NxDIST Zk c/T` (zona pegada o con espacio, `z` minúscula) | `9x100 Z7 c/4'` (#647) | pz=1 · lb=900 · cont=1,000 · **h=1,000** | pz=9 · lb=100 · cont=0,111 · **h=0,111** |
| ídem, gemelos nado Z3 | `6x100Z3 c/2'` (#2688) | pz=1 · lb=600 · **h=1,000** | pz=6 · lb=100 · **h=0,167** |
| ídem | `8x100Z3 c/1'45"` (#2595) | pz=1 · lb=800 · **h=1,000** | pz=8 · lb=100 · **h=0,125** |
| ídem | `3x75z7 c/4'` (#49) | pz=1 · lb=225 · **h=1,000** | pz=3 · lb=75 · **h=0,333** |
| Zona DETRÁS del send-off desnudo | `3x50 c/2 Z8` (#213) | pz=1 · **h=1,000** | pz=3 · lb=50 · **h=0,333** |
| Send-off `M:SS` | `4x50 c/1:45 Z8` (#499) | pz=1 · **h=1,000** | pz=4 · lb=50 · **h=0,250** |
| Multi-serie con `C/` | `3x100Z6 C/2'15 + 12x25Z6 C/45"` (#6) | pz=1 · lb=600 · **h=1,000** | pz=15 · lb=100 · **h=0,167** |
| Multi-serie con `C/` + `R=` | `4x50Z6 C/1' R=150Z1 + 12x25Z6 C/30" R=100Z1 + 4x50Z5 C/1'` (#401) | pz=2 · lb=300 · h=0,578 | pz=16 · lb=50 · **h=0,100** |
| Send-off + `r=` en metros | `4x50 Z6 c/1'30 + 3x150 Z6 r=200 Z1` (#22) | pz=3 · lb=350 · h=0,533 | pz=7 · lb=150 · **h=0,231** |
| `prog a Z8` + `R=` sin zona | `2x60" prog a Z8 R=3'` (#2791) | pz=1 · lb=120 · **h=0,820** | pz=2 · lb=60 · **h=0,425** |
| ídem | `2x30" prog a Z8 R=3'` (#2737) | pz=1 · lb=60 · h=0,775 | pz=2 · lb=30 · **h=0,393** |
| ídem | `2x60" prog a Z8 R=6'` (#2776) | pz=1 · lb=120 · h=0,775 | pz=2 · lb=60 · **h=0,393** |
| `R':T' activo` + punto tras modificador | `10x2' PZ5 cuesta 5%. R':2' activo` (#1291) | pz=1 · lb=1200 · **h=0,973** | pz=10 · lb=120 · **h=0,220** |
| ídem | `7x3' PZ5 cuesta 5%. R':3' activo` (#1301) | pz=1 · lb=1260 · **h=0,962** | pz=7 · lb=180 · **h=0,250** |

Los dos canónicos del encargo, verificados en SQL tras la re-medición: **#647 dejó de
ser continuo** (continuity 1,000 → 0,111) y **#2791 mide 2 piezas de 60"**.

## Curados: 88 de 101

| Grupo | Filas | Mecanismo |
|---|---|---|
| Nado send-off (Z3 b512/524-532 · Z6 b105-108/115-124/142-144 · Z7 b195-214 · Z8 b261-266) | **74** | corte de racha en `hardness.ts` + re-medición (la espina ya era correcta) |
| Carrera Z8 `prog a Z8 R=` (b295-302) | **12** | parser + reparse (`R=` entra al repeat) + re-medición |
| Bici Z5 `R':… activo` (b83 vi4/vi5) | **2** | parser (`activo` + punto) + reparse + re-medición |

El detector del juez (Q7: `pieces < factor líder`) pasa de **101 → 13 filas**.

### Los 13 que NO, y por qué (texto roto de verdad → flag, no se inventa)

| Filas | Texto | Por qué no |
|---|---|---|
| 8 (b21) | `6x8' PZ4, subiendo puerto` (y variantes) | **No hay token de descanso en el texto.** El descanso real es la bajada del puerto, pero no está escrito: la métrica refleja el texto. Necesita re-notación del coach (p.ej. `r=bajada` o un `r=` cuantificado). |
| 2 (b83 vi6/vi7: #1311, #1321) | `5x4' PZ5 cuesta 5% alcanzando 95%fcmax en el ultimo minuto. R':3' activo` | Prosa libre irreducible en el esfuerzo; capturar «alcanzando 95%fcmax…» sería inventar gramática. Sigue `partial` con la espina LLM protegida (fusionada). |
| 1 (b164: #1294) | `10x2' progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` | El `r= bajada` SÍ produce paso de descanso (con nota `bajada`), pero no es cuantificable → `partial`; la guarda nunca-degradar no pisa la espina persistida. Candidata a re-notación. |
| 2 (b69: #386, #393) | `8x50/15" + 4x300 /100Z1 + …` | El disparo del detector es el `8x50` **sin zona** (trabajo que cuenta como recuperación): es el **P0-5** (re-notación), no un descanso sin paso. Los descansos de esas filas están bien parseados. |

## Onda expansiva, contada entera

- **Reparse**: 92 filas reescritas (backup completo en
  `C:\Users\migue\entrenos-backups\reparse-descansos-sin-zona.json`). Con el parser
  ANTERIOR el dry-run daba 0 — las 92 son onda de este cambio, auditadas una a una
  antes de aplicar: 12 curas de carrera Z8 + 2 de b83; 68 filas de carrera Z8 con
  métricas IDÉNTICAS que ganan el árbol determinista (`modifier: "prog a Z8"`) y 8 que
  suben `partial → parsed`; 10 filas de bici PZ4 `en llano. R':…PZ1` que suben
  `partial → parsed` por el punto colgante, métricas idénticas. **Nada degradó.**
- **Re-medición**: `backfill-hardness-metrics` reescribió **284 workouts** y la
  mecánica de **51 blocks**; `verify-hardness-metrics` en sincro total después.
- Ningún `zone_amount` cambió (el corte no toca la dosis): los canónicos de volumen
  sembrados esta mañana no quedan desfasados.

## Drift de linealidad (`progression_semantics`)

Para los **58 bloques** con semántica sembrada cuya espina cambió de métricas se
recalcularon las dos correlaciones en SQL y se hizo `jsonb_set` **solo** de
`linealidad` (+ `calculada_en: 2026-08-05`). Perilla/dirección/volumen_zona/origen/
flags intactos (verificado fila a fila en b142). `linealidad.volumen` **no se movió
en ningún bloque** (coherente: la dosis no cambió).

**Candidatos a re-lectura semántica (|Δ dureza| > 0,3): 21 celdas.**

| Celdas | dureza antes → después | Lectura |
|---|---|---|
| b105-108 (nado Z6 activar N1-4) | −0,614 → **+0,494** (Δ 1,11) | el `h_falsos_parser` sembrado ERA el parser: la señal invertida venía de v2/v4 soldados a h≈1,0 |
| b109-110 (N5-6) | −0,482 → +0,470 (Δ 0,95) | ídem |
| b111-114 (N7-10) | −0,25…−0,33 → +0,52…+0,58 (Δ 0,77-0,91) | ídem |
| b115-118, b121-124 (nado Z6 habilidad) | −0,32…+0,32 → +0,36…+0,74 (Δ 0,36-0,82) | la rotación ya no parece «bajar de dureza» |
| b142-144 (nado Z6 mant. N8-10) | −0,71…−0,82 → **+0,67…+0,75** (Δ 1,39-1,53) | **el flag `senal_contradice_lectura` deja de ser cierto**: la señal ahora acompaña a la lectura |

Además, en **10 celdas** de nado Z7 (b197-200, b205-210) `linealidad.dureza` colapsa
de 1,000 a **null**: sus 2 únicos medidos ahora empatan en dureza (varianza cero).
No es pérdida — con `medidos=2` aquel 1,000 era un espejismo; el flag
`sin_medir_parcial` sigue diciendo la verdad (el P0-5, re-notar la columna, sigue
pendiente y es lo que dará medidos=10). Bajo el umbral: b83 (Δ 0,21), b119-120
(Δ 0,27), b255-260 (Δ ≤ 0,15), b295-302 (Δ ≤ 0,08).

## Re-backfill de metros

Dry-run de `backfill-zone-volume-meters.ts` tras la re-medición: **0 candidatos
nuevos** (54 sin espina medible, 217 con dominancia < 60 % en metros, **102 retenidos
por el guard de volumen-no-constante** — la lección del P0-3 operando). Las 3
referencias del script salen «—» porque esas celdas YA tienen canónico desde el
backfill de la mañana (el assert compara contra candidatos, y una celda rellenada ya
no es candidata): en re-runs el assert es insatisfacible por diseño, no un fallo de
datos. **No se aplicó nada** (no había nada que aplicar). Ninguna celda antes
ilegible ganó lectura en metros con este arreglo: las que se volvieron medibles
(nado send-off) ya tenían canónico o no tienen semántica de metros pendiente.

## Verificación

1. `npx vitest run` — 253 ficheros / **4944 tests en verde** (incluidos 20 nuevos:
   fixtures E2E texto→medida de cada patrón, convenciones protegidas, y los rotos
   que deben seguir en `partial`).
2. `npx tsc --noEmit` — limpio.
3. `verify-hardness-metrics` — 3326/3326 workouts y 462/462 blocks en sincro.
4. SQL: canónicos #647 y #2791 (arriba) y detector Q7 en 13 filas, todas explicadas.

Backups: `C:\Users\migue\entrenos-backups\reparse-descansos-sin-zona.json` (92 filas,
todas las columnas). Rollback de espinas = restaurar `structure`/`structure_status`
de ahí + `backfill-hardness-metrics`.
