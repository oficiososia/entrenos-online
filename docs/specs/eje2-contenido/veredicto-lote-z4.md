# Veredicto — Lote de UMBRAL (Z4) de natación · JUEZ entrenador

> Evaluado sobre `lote-z4-natacion.md` + `lote-z4-natacion.json` (8 sesiones,
> `generateSwimSession`, gpt-5-mini, metodología cejuela) contra la doctrina
> `docs/metodologias/umbral-natacion-z4.md`. Ninguna sesión sembrada en BD.
> Fecha del juicio: 2026-07-14.

## Nota global: **70 / 100**

**Dictamen: NO usable tal cual (hay 1 P0 + 2 P1).** Pero el lote es **separable**:
el DISEÑO de las 7 sesiones que parsean es de entrenador de verdad (umbral real,
volumen en zona clavado por nivel, sin deriva Z3/Z5, descansos realistas, variedad
genuina). El problema no es el criterio del modelo, es la **robustez de la notación**:
1 sesión colapsa entera y una 2ª pierde un segmento en silencio. **6/8 se pueden
sembrar ya (con matices), 1 necesita una edición de 2 min y 1 hay que regenerarla.**

| Dimensión (lente de coach) | Nota | Comentario |
|---|---|---|
| ¿Umbral real (no Z3/Z5 disfrazado)? | 9/10 | Los 7 mains parseados son Z4 puro, r=10-25", sin deriva. Textbook CSS. |
| Volumen Z4 por nivel | 9/10 | N3 900-950 · N5 1350-1400 · N7 1800-2000. Clavado en la tabla §4. |
| Series de umbral reales (formas/descansos) | 8.5/10 | 6x200 r=15", 9x100 r=12", 4x400 r=25", escalera 7x200. Correcto. |
| Calentamiento / vuelta a la calma | 7.5/10 | Cooldowns 400 Z1 (bien para Z4+). Pero el **priming no toca Z4** en 4/8. |
| Notación parseable | **5.5/10** | 6/8 limpias, 1 pierde un kick (S4), **1 catastrófica (S3)**. Eslabón débil. |
| Variedad entre sesiones | 8.5/10 | No son clones: 100/200/400/50, pull/espalda/palas, escaleras. |
| Material con sentido | 7.5/10 | pull_buoy en parte del main = bien. Palas en un main Z4 (S8) = contra doctrina. |

Media de las 7 sesiones que parsean ≈ **7.7/10** de contenido; la nota de lote baja
a 70 por el fallo bloqueante de S3, el segmento perdido de S4 y el priming sistemático.

---

## Clasificación por sesión (qué hacer con cada una)

| # | Sesión | Coach | Estado | Qué falla / qué destacar |
|---|---|---|---|---|
| S2 | prog · N5 · 25m | 9.0 | ✅ Sembrar ya | 6x200 r=15" R=100Z1 + 3x50 r=10". Priming `4x(25Z2+25Z4)` toca Z4. Impecable. |
| S6 | hab · N7 · 25m | 8.5 | ✅ Sembrar ya | 4x400 + 4x50. **Único priming ascendente bien hecho** (2x50Z2→1x50Z3→1x50Z4). |
| S7 | prog · N5 · 50m | 8.0 | ✅ Sembrar ya | Escalera de descanso 20"→15"→12" en 7x200 = progresión legítima. Priming solo Z3. |
| S5 | hab · N5 · 25m | 7.5 | ✅ Sembrar ya | 3x200 + 2x200 pull + 7x50. Calentamiento fragmentado; priming solo Z3. |
| S1 | prog · N3 · 25m | 7.5 | ⚠️ Sembrar con nota | 9x100 r=12" (roto 3x3), sólido. Pero **priming máximo Z2** → entra al umbral algo en frío. |
| S4 | hab · N3 · 25m | 7.0 | ⚠️ Sembrar con nota | 5x100 + 4x100 pull, buena. **Perdió en silencio un kick 4x50** (warning parser). |
| S8 | hab · N7 · 50m | 6.5 | 🔧 Editar antes | **600 m de umbral a ESPALDA** (baja especificidad triatlón) + **palas en el bloque final del main** (§3 lo desaconseja). |
| S3 | prog · N7 · 25m | 1.0 | ❌ REGENERAR | **Sesión rota**: main + preset + pull no parsean → **0 m en Z4**. Queda calentamiento+drill braza+cooldown = 1000 m sin serie principal. |

---

## Hallazgo raíz (por qué falla S3 y S4): dos modos de fallo del parser

Ambos vienen de escribir en `text` cosas que el parser determinista no traga, y el
ensamblador (swim-generator.ts:378-405) **descarta el segmento entero** y sigue.
`normalizeNotation` (línea 278) arregla comillas/espacios/`C/`/`x`, pero **no cubre
ninguno de estos dos casos**:

1. **Falta el `+` entre sub-bloques concatenados** (S3 preset y S3 main):
   `"2x200Z4 r=15" R=100Z1 2x300Z4 r=20" R=100Z1 2x400Z4 r=25""` → sin `+` entre
   `R=100Z1` y `2x300Z4`, el parser no separa los bloques y **rechaza todo el main**.
   El diseño era una escalera 2x200/2x300/2x400 (1800 m Z4) preciosa: se perdió por
   una coma que faltaba, no por criterio.
2. **Palabra de material metida en `text`** (S3 pull `"4x50Z2 pull_buoy c/1'05"`,
   S4 kick `"4x50Z2 tabla r=20""`): `pull_buoy`/`tabla` deberían ir en el campo
   `equipment`, no en la notación. El token rompe el parseo y el segmento **desaparece
   sin que el coach lo vea** (solo aparece en `warnings`). En S3 desaparecieron los 3
   segmentos con carga → sesión destruida. En S4 solo cayó un kick auxiliar → sobrevivió.

**El aviso "kick no parseable" que menciona el brief es REAL** y está en S4:
`Segmento "kick" no parseable: "4x50Z2 tabla r=20""`. No es falso positivo — es la
palabra `tabla` incrustada en `text`. La consecuencia (perder 200 m de patada Z2) es
menor porque era accesorio, pero es EXACTAMENTE la misma clase de bug que revienta S3.

> Nota de proceso: `generateWithRetries` (swim-z4-batch.ts:203) reintenta por calidad
> y guarda el mejor intento por metros Z4. Las 8 filas traen `attempts: 1` (incl. la
> rota), así que **el reintento no llegó a dispararse en esta corrida** (RETRIES=1 o
> equivalente). Aun con reintentos, si el modelo repite el mismo olvido de `+`, se
> obtiene otra sesión rota → la solución robusta es **reparar la notación de forma
> determinista**, no solo reintentar.

---

## Backlog priorizado

### P0 — bloqueante (arreglar antes de sembrar nada afectado)

**P0-1 · S3 rota + red de seguridad del motor.**
- *Qué*: S3 sale como 1000 m sin serie principal (0 m Z4). Inaceptable para el coach.
- *Arreglo inmediato*: **regenerar S3** (con la escalera 2x200/2x300/2x400 que el
  rationale ya describía, uniendo bloques con `+`).
- *Arreglo de fondo (motor)*: `generateSwimSession` debe tratar "el segmento **main**
  no parseó" o "`main_zone_volume_m === 0` cuando se pidió un main Z4" como **fallo
  BLOQUEANTE** (throw / flag), no como `warning` no bloqueante (hoy: líneas 776-778
  solo hacen `warnings.push`). Así el harness (bloque `catch`/reintento) nunca vuelca
  a fichero una sesión con el main desaparecido. Regla: *una sesión cuyo main se
  descarta NO es una sesión.*

### P1 — degradan calidad o esconden contenido

**P1-1 · Reparar notación determinista en `normalizeNotation` (swim-generator.ts:278).**
Cerraría S3 y S4 de raíz (y el patrón para todo el catálogo de nado). Añadir dos reglas:
- **Hoistear/limpiar palabras de material y modo de `text`**: barrer los tokens
  conocidos (`palas`, `pull_buoy`, `pullbuoy`, `aletas`, `tabla`, `banda`, `snorkel`,
  `paracaidas`, y modos `nado`/`patada`/`brazada`/`tecnica`/`drill`) y (a) volcarlos
  al campo `equipment`/`mode` si están vacíos, o como mínimo (b) **borrarlos de `text`**
  para que la notación numérica parse. Barato y sin riesgo.
- **Insertar `+` entre bloques adyacentes sin separador**: cuando un cierre de bloque
  (`"`, `Zd`, `)`) va seguido de espacio y un nuevo `\d+x`/`\d+Zd`, meter ` + `. Riesgo
  medio; si se prefiere no tocar el string, alternativa: **rechazar y reintentar
  alimentando al modelo el error concreto** ("tu main no parseó; une los sub-bloques
  con `+`"). Dado que gpt-5-mini reincide, la reparación determinista es más fiable.

**P1-2 · Priming que TOQUE Z4 de verdad (prompt / expresividad de notación).**
El priming no llega a Z4 en S1 (máx Z2), S5 (Z3), S7 (Z3): el modelo escribe
`"4x50Z2"` con una `note` que dice "progresivos Z2→Z3→Z4", pero **la estructura
codificada es Z2 plano** — un progresivo dentro de un mismo largo no es codificable,
así que lo deja en prosa. La doctrina §5 exige tocar el ritmo objetivo antes del main.
- *Arreglo*: en `SWIM_SYSTEM` (línea 663) y en `z4Notes` (swim-z4-batch.ts:81), pedir
  el priming como **reps explícitas que alcancen Z4**, p.ej. `4x(25Z3+25Z4)` o
  `50Z2+50Z3+2x50Z4`, y **prohibir** `"Nx50 progresivo"` en una sola zona. S2/S6/S8 ya
  lo hacen bien: usar su forma como ejemplo canónico en el prompt.
- *Beneficio colateral*: elimina el desajuste **note↔estructura** (la card deja de
  afirmar progresiones/zonas que los datos no respaldan).

### P2 — pulido

- **P2-1 · S8: 600 m de umbral a espalda.** Baja especificidad para triatlón (el
  umbral es "mayoritariamente a nado completo/crol", §3). En `z4Notes` acotar el
  trabajo no-crol del main de umbral (p.ej. ≤25 % del main), o sesgar la "variedad"
  de habilidad hacia pull/series rotas en crol, no hacia estilos completos a umbral.
- **P2-2 · S8: palas en el bloque final del main (`3x100Z4 palas`).** §3 desaconseja
  palas/aletas en el main de umbral (desvirtúan el ritmo CSS y, en fatiga, riesgo de
  hombro). `z4Notes` no lo prohíbe hoy → añadir: "material del main: crol a nado;
  pull_buoy opcional en PARTE; evita palas/aletas en el main".
- **P2-3 · La métrica `z4Vol` cuenta el priming Z4 hacia el objetivo del main.**
  `main_zone_volume_m = zoneVolume(structure, "Z4")` suma TODO el Z4 (incluye el
  priming): S2 reporta 1450 (main 1350 + 100 de `4x(25+25Z4)`), S8 2000 (main 1800 +
  200). La doctrina §4 define el objetivo "solo el main". Medir el Z4 de rol `main`
  aparte del Z4 de priming para no auto-inflar el check.
- **P2-4 · Desajuste note↔estructura** (se resuelve con P1-2): varias `note` describen
  progresiones/zonas que la estructura no codifica; el coach que lee la card ve
  afirmaciones que el dato no respalda.

---

## Qué se puede sembrar hoy (resumen operativo)

- **Sembrar ya (4):** S2, S6, S7, S5 — umbral real, volumen clavado, notación limpia.
- **Sembrar con nota (2):** S1 (priming frío, aceptable en un primer relleno) y
  S4 (perdió un kick accesorio; la sesión es coherente sin él).
- **Editar antes (1):** S8 — quitar/acotar la espalda a umbral y las palas del bloque
  final (edición de coach de 2 min) o regenerar.
- **Regenerar (1):** S3 — no hay serie principal.

**Bar "usable por coach (0 P0/P1)": NO se cumple a nivel de lote** por P0-1 (S3) y los
dos P1. Pero 6 de 8 sesiones son individualmente sembrables ahora. Con P0-1 + P1-1
resueltos (regenerar S3 y endurecer `normalizeNotation`) el lote pasa a limpio; P1-2
sube la calidad del priming en toda la familia Z4.

---
---

# Ronda 2 — RE-JUICIO tras las correcciones

> Re-evaluado sobre el lote REGENERADO `lote-z4-natacion.md` + `.json`
> (mismas 8 coordenadas, `generateSwimSession`, gpt-5-mini, cejuela).
> Verificado contra el código (`lib/ai/swim-generator.ts`) y con repro empírico,
> no solo contra el markdown. Fecha del re-juicio: 2026-07-14. Nada sembrado en BD.

## Nota global ronda 2: **90 / 100** (era 70)

**Dictamen: el MOTOR es usable — 0 P0 y 0 P1 abiertos, con las tres causas raíz de
la ronda 1 cerradas y verificadas.** Salvedad operativa (no es un bug vivo): **el
render que se me entregó está 3 minutos "stale"** respecto al último fix del motor,
así que TODAVÍA muestra rota la S2 (prog·N5·25m, sin calentamiento). Un `regen` del
lote (sin tocar código) cierra la S2 — lo he probado. Tras el regen: **8/8 sembrables**.

| Verificación pedida | Resultado | Evidencia |
|---|---|---|
| **1. ¿P0 (S3) CERRADO?** | ✅ **SÍ** | S3 (prog·N7·25m) trae main `3x200Z4 R=100Z1 3x400Z4` → **1800 m Z4 exactos**, warmup 600, cooldown 400, `warnings:[]`, `noDrift`, `attempts:2` (reintentó por calidad). El guard `mainZone===0` (swim-generator.ts:808-816) LANZA si el main sale a 0 → ninguna de las 8 se volcó sin serie principal (todos los `main_zone_volume_m` > 0). |
| **2. ¿P1-1 (segmentos descartados) desapareció?** | ⚠️ **SÍ en el motor; NO en este render** | 7/8 sin avisos. Queda 1 aviso en S2 (warmup `400Z1 4x50Z2 r=15" 4x25Z2 r=10"` descartado → **0 m de calentamiento**). PERO es un **artefacto stale**: el fix que lo repara (`0ad7ed5`) aterrizó **3 min después** de generarse el lote. HEAD actual lo parsea (repro ✓). |
| **3. ¿P1-2 (priming toca Z4)?** | ✅ **SÍ, resuelto** | **Las 8** sesiones tienen priming con reps EXPLÍCITAS que codifican Z4 (`4x/6x(25Z3+25Z4)`), 100–150 m Z4 reales en la estructura. Desaparece el desajuste note↔estructura (viejo P2-4). |
| **4. ¿P2 abiertos o nuevos?** | 🟡 **4 P2 menores** | z4Vol sigue contando el priming (P2-3, cosmético); send-off imposible `c/0'20` en S4 aceptado sin aviso; doble-descanso `c/ + r=` en S6; 25 m en piscina de 50 m (priming S7/S8). Ver backlog. |

## Hallazgo clave: el render entregado va 3 minutos por detrás del motor

La cronología de git lo explica todo (no es criterio del modelo, es un artefacto de tiempo):

| Hora | Commit / evento | Efecto |
|---|---|---|
| 21:15:35 | `81744f5` endurece notación (repair `"` y `R=`) + guard main + reintento | Cierra P0: S3 repara `R=100Z1 3x400`; ningún main a 0. |
| **21:22:44** | **se genera el lote** (`lote-z4-natacion.json`, mtime) | Tiene 81744f5 pero **no** el siguiente commit. |
| 21:25:42 | `0ad7ed5` añade la regla `400Z1 4x50Z2` → `400Z1 + 4x50Z2` (swim-generator.ts:319) | Es **justo** la regla que faltaba para el warmup de S2. |

Con 81744f5 pero sin 0ad7ed5, el warmup de S2 repara el gap de la comilla
(`r=15" 4x25` → `+ 4x25`) pero **no** el gap distancia-base→reps (`400Z1 4x50`) →
sigue sin parsear → warmup descartado. Repro empírico sobre HEAD actual
(`assembleSwimStructure` con el texto exacto de S2, incl. comillas escapadas/primas):
**PARSEA ✓, accepted=1, warnings=0.** Es decir: **el motor ya arregla S2; este render
no lo refleja porque se generó 3 min antes del merge.** Acción = regenerar, no tocar código.

Consecuencia real en el artefacto entregado (S2 tal cual): 0 m de calentamiento,
arranca con `8x25 palas+pull_buoy` **en frío** y 500 m por debajo del objetivo
(2200 vs 2700). El **main de S2 está intacto** (3x150+3x200+300 = 1350 Z4, sin deriva):
al regenerar solo se le añade el calentamiento que faltaba.

## Estado por sesión (ronda 2)

| # | Sesión | Estado | Nota |
|---|---|---|---|
| S1 | prog · N3 · 25m | ✅ Sembrar ya | main 9x100Z4 (900) en 3 bloques r=15/12/10; **priming ahora TOCA Z4** (era el fallo P1-2 en ronda 1). Textbook. |
| S2 | prog · N5 · 25m | 🔧 **Regenerar** (o añadir warmup) | Único defecto del lote: warmup descartado (stale). Main perfecto. Al regen → limpia. |
| S3 | prog · N7 · 25m | ✅ Sembrar ya | **Resucitada**: era el P0. 1800 Z4 en escalera 3x200→3x400 con R=100Z1. Sin avisos. |
| S4 | hab · N3 · 25m | ✅ Sembrar ya | 9x100Z4 (4 nado + 5 pull). **Ya no pierde el kick.** Nit: send-off `c/0'20` imposible en un drill del warmup (P2). |
| S5 | hab · N5 · 25m | ✅ Sembrar ya | 3x200 pull + 3x200 + 3x50 = 1350 Z4; priming toca Z4. Limpia. |
| S6 | hab · N7 · 25m | ✅ Sembrar ya | 6x200 + 6x100 = 1800 Z4, warmup rico (crol/espalda/braza). Nit: doble-descanso `c/ + r=` confuso (P2). |
| S7 | prog · N5 · 50m | ✅ Sembrar ya | 3x200 r=20 + 4x200 r=15 = 1400 Z4. Nit: priming en 25 dentro de piscina de 50 (P2). |
| S8 | hab · N7 · 50m | ✅ Sembrar ya | **P2 de ronda 1 CERRADOS**: main 100% crol (adiós 600 m de espalda a umbral) y **sin palas en el main** (pull_buoy en un bloque). 1800 Z4. |

## Re-score de dimensiones (lente de coach)

| Dimensión | R1 | R2 | Por qué sube |
|---|---|---|---|
| ¿Umbral real (no Z3/Z5)? | 9 | **9.5** | 8/8 mains Z4 puro, sin deriva, todos parsean (S3 incluido). |
| Volumen Z4 por nivel | 9 | **9.5** | Main clavado 900/1350/1800 en las 8. |
| Series de umbral (formas/descansos) | 8.5 | **8.5** | Formas variadas y descansos correctos; frenan el send-off `c/0'20` (S4) y el doble-descanso (S6). |
| Calentamiento / vuelta a la calma | 7.5 | **8.5** | Cooldowns 300-400 ✓ y **priming toca Z4 en las 8** (gran salto). Baja lo justo por el warmup stale de S2. |
| Notación parseable | 5.5 | **8.5** | Causas raíz cerradas; el único aviso es render stale ya arreglado en HEAD (verificado). |
| Variedad | 8.5 | **8.5** | Sigue sin clones: distancias, estilos, material con criterio. |
| Material con sentido | 7.5 | **8.5** | Sin palas en ningún main; pull→pull_buoy, patada→tabla; sin palas+snorkel. |

## Backlog restante (todo P2 — pulido, ninguno bloquea)

**P2-1 · Regenerar el lote para reflejar `0ad7ed5`.** El único "fallo" visible (S2)
es un render 3 min stale. `SWIM_EVAL_N`/batch de nuevo → 8/8 esperadas limpias. Sin código.

**P2-2 · Guard de segmentos no-main (defensa en profundidad).** Hoy solo el MAIN
lanza si sale a 0 (swim-generator.ts:808). Un warmup/cooldown/priming descartado
**se vuelca en silencio** (solo `warning`) — S2 es el ejemplo vivo. Sugerencia: en
la retry de calidad del batch (`generateWithRetries`) rechazar también
"warmup=0 m" o "cualquier `warnings` de parseo", para que un caso borde nunca
siembre una sesión sin calentamiento aunque el main esté bien.

**P2-3 · Send-offs imposibles aceptados sin aviso.** `4x50Z2 c/0'20` (S4) codifica
`send_off_s:20` para un 50 m (más rápido que el récord del mundo). Poner un suelo
de plausibilidad: si `send_off_s` < tiempo mínimo creíble para la distancia/zona,
tratarlo como descanso o avisar. Barato y sube realismo.

**P2-4 · Doble-descanso `c/ + r=` en la misma repe.** `2x200Z4 c/3'00 r=15"` (S6)
codifica send-off Y rest a la vez → el nadador no sabe cuál manda. En `SWIM_SYSTEM`:
"o send-off (`c/`) o descanso (`r=`), no ambos en la misma serie".

**P2-5 · z4Vol cuenta el priming hacia el objetivo del main** (P2-3 de ronda 1, sigue).
La card dice "Z4 1050 (objetivo 900) ✓" cuando el main son 900 exactos y los 150
extra son priming. Medir el Z4 de rol `main` aparte del Z4 de priming.

**P2-6 · Piscina de 50 m: priming en 25.** S7/S8 hacen `6x(25Z3+25Z4)` en piscina
de 50 m (te quedas a mitad de calle). Adaptar la distancia del priming a la piscina
(50s en piscina de 50) o avisar.

## Resumen operativo ronda 2

- **Motor: LISTO (0 P0 / 0 P1).** Las 3 causas raíz de la ronda 1 están cerradas y
  verificadas contra el código: guard de main-vacío (S3), reparación de sub-series
  sin `+` incl. distancia-base (S2, commit `0ad7ed5`), y priming que codifica Z4 (las 8).
- **Artefacto entregado: 7/8 sembrables ya; la 8ª (S2) es un render stale** — regenerar
  el lote (P2-1, sin código) y esperar 8/8 limpias.
- **Antes de sembrar:** regen + una pasada de coach de 1 min por los P2 cosméticos
  (send-off `c/0'20` de S4, doble-descanso de S6). Nada de esto bloquea.
- **Salto real vs ronda 1:** de "1 sesión destruida + priming sistemáticamente flojo +
  S8 contra doctrina" (70) a "diseño de entrenador, volúmenes clavados, priming que
  toca umbral en todas y material correcto" (90). Iteración limpia.
