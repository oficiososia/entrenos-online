# Diff de baterías: la vieja (siembra) vs la v2 (tu camino real)

> [!NOTE]
> **Documento histórico: la retirada YA se hizo.** `scripts/eval/build-plans.ts`
> y los pipelines del wizard cayeron en `b4aa91a`. Esto es el registro de la
> comparación que la justificó, no una tarea pendiente. En «Reproducir», la
> primera orden (`build-plans.ts`) ya NO se puede ejecutar; solo sigue viva la
> segunda, `scripts/eval/build-plans-v2.ts`.

> **Para qué es este documento.** Antes de retirar `scripts/eval/build-plans.ts` y los
> pipelines del wizard (~8.400 líneas), tienes que ver cuánto cambia el plan cuando la
> batería deja de medir una siembra artificial y pasa a medir EL CAMINO QUE TÚ EJECUTAS:
> `buildMesocycleStructure` → `createPeriodization` → paso /objetivos → «Rellenar foto».
> Ese es el candado de la fase 3 del plan de demolición (D4 §B.8, paso 9): **no se borra
> nada hasta que leas esto.**
>
> Corrida 2026-08-21, flags de horizonte y PATH B apagados, cero LLM. Las dos baterías
> corrieron enteras (13/13 — la rúbrica decía 12, pero `oly-modo-calidad` entró en it17).
> Datos completos: `diff-baterias-datos.json` (este directorio). Cómo reproducirla, al pie.

## El resumen en cuatro líneas

1. **El plan que te da el motor es esencialmente el mismo por los dos caminos** en horas,
   sesiones y reparto de zonas (±0,3 h de media, ±4 sesiones por plan, ≤1,2 puntos de
   zona a nivel de plan)… **salvo cuando mueves los DIALES** (hallazgo 1).
2. **La forma del macro sí cambia de raíz**: bloques largos por fase (cejuela) en vez del
   troceo de 4-5 semanas; sprint-novato GANA el bloque específico que la vieja omitía.
3. **La v2 caza 4 cosas de producción que la vieja no podía ver** — diales que apenas
   actúan, taper forzado en prioridad C, un deload torcido en bloques largos, y que
   regenerar no es idempotente. Ninguna es un fallo de la batería: son del motor real.
4. Gates: vieja 12/13 PASS · v2 9/13 PASS. Los 3 FAIL nuevos son exactamente los
   hallazgos 1-3. El 94,5/100 histórico no queda invalidado en contenido — queda
   invalidado en ALCANCE: certificaba un camino que tú no ejecutas.

## Los 4 hallazgos que solo la v2 ve (léelos antes de la tabla)

**H1 · Tus diales apenas mueven la zona por el camino real (oly-diales).**
La vieja pasaba los diales crudos a la siembra y el plan salía con Z5+Z6 = 8,0%. Por tu
camino real (`saveCoachDials` → `recomputeZoneTargetsForDials`) el mismo gesto deja el
plan casi como sin diales (Z5+Z6 = 5,1%, Z2 55,4 vs 49,3) — y como la intensidad no llega
a subir, el aviso `dial_fuera_doctrina` que esperabas **no se emite**. Las horas sí
responden igual en ambos. Queda por decidir si el recompute real es prudente a propósito
(clamp doctrinal) o está roto. **El camino de MODOS, en cambio, está sano**:
oly-modo-calidad da reparto de zonas IDÉNTICO al de la vieja (Δ 0,0 pt).

**H2 · En prioridad C, producción te fuerza 1 semana de descarga (diez-k).**
`taperWeeksForEvent` dice 0 (train-through, invariante A6), pero `resolveRaceWeeks`
(`lib/methodologies/propose-structure.ts:341-350`) hace `Math.max(1, …)`: el bloque race
siempre existe. Consecuencia doble: el 10k tier C llega con taper que no pediste, y el
aviso `sin_taper_train_through` desaparece (hay meso de descarga, así que el plan cree
que afila). La vieja, con `buildDefaultMacro`, sí respetaba el train-through.

**H3 · En bloques largos, el deload puede salir torcido (im-justo).**
El base de 6 semanas produce `CARGA CARGA CARGA IMPACTO IMPACTO REC` con la segunda
IMPACTO en 5,5 h — POR DEBAJO de la REC de cierre (6,1 h). Tipo y horas desincronizados
dentro del bloque (la invariante B8 en riesgo). El gate de deload lo caza. Con el troceo
de la vieja (bloques de 4-5) ese patrón no aparece.

**H4 · «Regenerar» no da siempre lo mismo por el camino real (im-ancla).**
Reproducido desde cero: en cada regeneración, dos semanas concretas (una IMPACTO y la REC
siguiente, en la frontera del bloque específico) intercambian una sesión por disciplina
entre Z1 y Z2. Contenido benigno (aeróbico), pero la invariante D4 (idempotencia) se
viola — y por el camino viejo NO se viola. Sospecha razonable, sin verificar: los hooks
de intención/modo por bloque que solo el camino real activa sobre la rejilla.

## Escenario a escenario

Leyenda del veredicto: **idéntico** · **difiere** (y por qué) · **solo-v2** (la vieja no
podía medirlo). «Horas» = media de semanas de trabajo / máximo semanal / ratio sobre tu
presupuesto. En los 13 escenarios la v2 añade lo que la vieja dejaba vacío: modo de
bloque PROPUESTO por el copiloto, intención por disciplina y tus pins de día — se listan
como filas «solo-v2».

### 1 · IM ancla (24s, 16 h, techo 19)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(5)>base(5)>esp(4)>esp(4)>pico(4)>desc(2) | base(10)>esp(8)>pico(4)>desc(2) | **difiere** — bloques largos únicos |
| Taper | 2 (doctrina: 2) | 2 (doctrina: 2) | idéntico |
| Tipos de semana | C:13 I:5 R:4 A:2 | C:13 I:5 R:4 A:2 | idéntico |
| Horas | 14,5 / 19 / 0,91 | 14,6 / 18,8 / 0,91 | **difiere** — décimas; ambos bajo tu techo |
| Sesiones (nat/bici/car) | 74/84/78 | 74/84/78 | idéntico |
| %zona (nivel plan) | Z2 52,8 · Z4 10,4 | Z2 51,9 · Z4 11,2 | idéntico (≤1,2 pt) |
| Avisos | 3 | 4 (+`calendario_ajustado`) | **difiere** — tus pins de día entran y el scheduler lo dice |
| Gates | PASS | PASS | idéntico |
| Regenerar idéntico | SÍ | **NO** | **solo-v2** — hallazgo H4 |
| Modos propuestos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 12 / 7 | **solo-v2** |

### 2 · IM ventana justa (16s, 11 h, 5 días)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>base(4)>esp(3)>pico(3)>desc(2) | base(6)>esp(5)>pico(3)>desc(2) | **difiere** |
| Tipos | C:7 I:4 R:3 A:2 | C:8 I:4 R:2 A:2 | **difiere** — cadencia distinta en bloques largos |
| Horas | 9,6 / 11,7 / 0,87 | 9,3 / 11,7 / 0,85 | **difiere** — décimas |
| Sesiones | 42/52/49 | 43/51/52 | **difiere** — ±3 |
| Avisos | 7 | 8 (+`calendario_ajustado`) | **difiere** |
| Gates | PASS | **FAIL deload=1** | **solo-v2** — hallazgo H3 (IMPACTO 5,5 h < REC 6,1 h) |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 12 / 7 | **solo-v2** |

### 3 · 70.3 limitador natación (20s, 13 h)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | 6 bloques troceados | base(8)>esp(7)>pico(3)>desc(2) | **difiere** |
| Taper / tipos / gates | 2 · C:9 I:5 R:4 A:2 · PASS | 2 · idénticos · PASS | idéntico |
| Sesiones | 79 nat / 61 bici / 64 car | 79/61/64 | idéntico — **tu sesgo del limitador se conserva EXACTO** |
| Horas | 11,8 / 16,1 / 0,91 | 11,9 / 15,9 / 0,92 | **difiere** — décimas |
| Avisos | 3 | 4 (+`calendario_ajustado`) | **difiere** |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 12 / 7 | **solo-v2** |

### 4 · Olímpico diales a intensidad (12s)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>esp(4)>pico(3)>desc(1) | base(5)>esp(4)>pico(2)>desc(1) | **difiere** |
| Horas | 8,4 / 10,8 / 0,84 | 8,3 / 10,8 / 0,83 | idéntico — el acople dial→horas funciona igual |
| %zona (nivel plan) | Z2 49,3 · Z4 10,3 · Z5+Z6 8,0 | Z2 55,4 · Z4 7,4 · Z5+Z6 5,1 | **solo-v2** — hallazgo H1: tus diales apenas actúan |
| Avisos | 4 (con `dial_fuera_doctrina`) | 4 (SIN él; +`calendario_ajustado`) | **solo-v2** — H1: el aviso no llega a dispararse |
| Gates | PASS | **FAIL avisosFaltantes=1** | **solo-v2** |
| Modos / intents / pins / diales | — / 0 / 0 / a mano | propuestos / 12 / 7 / 2 filas vía `saveCoachDials` | **solo-v2** |

### 5 · Olímpico modo CALIDAD (12s)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>esp(4)>pico(3)>desc(1) | base(5)>esp(4)>pico(2)>desc(1) | **difiere** |
| %zona | (referencia) | **Δmáx 0,0 pt** | **idéntico** — el camino real de MODOS reproduce la vieja al punto |
| Horas / sesiones / tipos / gates | 9,2 · 33/33/33 · C:6 I:3 R:2 A:1 · PASS | 9,1 · idénticos · PASS | idéntico |
| Avisos | 3 | 4 (+`calendario_ajustado`) | **difiere** |
| Modos / intents / pins | inyectado a mano / 0 / 0 | calidad×4 persistido por `saveBlockIntents` / 12 / 7 | **solo-v2** |

### 6 · Sprint principiante 4 días (10s, 8 h)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(5)>pico(4)>desc(1) — **sin bloque específico** | base(4)>esp(3)>pico(2)>desc(1) | **difiere** — la v2 restituye la forma de 4 fases |
| Tipos | C:6 I:2 R:1 A:1 | C:4 I:3 R:2 A:1 | **difiere** |
| Horas | 7 / 8,5 / 0,88 | 7,3 / 9,4 / 0,91 | **difiere** |
| Sesiones | 55 | 52 | **difiere** |
| %zona (nivel plan) | Z2 54,8 | Z2 55,1 | idéntico (los Δ50pt por fase son artefacto: la vieja no TIENE fase específica) |
| Gates | PASS | PASS | idéntico |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 12 / 7 | **solo-v2** |

### 7 · Maratón tier B (16s run)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>base(4)>esp(4)>pico(3)>desc(1) | base(7)>esp(6)>pico(2)>desc(1) | **difiere** |
| Taper | 1 (doctrina B: 1) | 1 (doctrina B: 1) | idéntico — prioridad B respetada por ambos |
| Tipos | C:8 I:4 R:3 A:1 | C:6 I:5 R:4 A:1 | **difiere** |
| Horas / sesiones / avisos / gates | 8,1 · 83 · 2 · PASS | 8,2 · 83 · 2 · PASS | idéntico (horas a décimas) |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 4 / 3 | **solo-v2** |

### 8 · 10k tier C train-through (10s run)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>esp(3)>pico(3) — SIN taper | base(4)>esp(3)>pico(2)>**desc(1)** | **solo-v2** — hallazgo H2: producción fuerza el taper |
| Taper | 0 (doctrina C: 0) | **1** (doctrina C: 0) | **solo-v2** — A6 violada por el camino real |
| Avisos | con `sin_taper_train_through` | **sin él** | **solo-v2** — la honestidad del train-through se pierde |
| Gates | PASS | **FAIL avisosFaltantes=1** | **solo-v2** |
| Horas | 5,4 / 7,1 / 0,9 | 5,4 / 7,1 / 0,9 | idéntico |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 4 / 3 | **solo-v2** |

### 9 · Fondo bici custom (16s)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>esp(4)>esp(4)>pico(3)>desc(1) | base(7)>esp(6)>pico(2)>desc(1) | **difiere** |
| Tipos | C:8 I:4 R:3 A:1 | C:6 I:5 R:4 A:1 | **difiere** |
| Horas / sesiones | 11,3 · 71 | 11 · 67 | **difiere** |
| Gates | FAIL recConHIT=**1** | FAIL recConHIT=**2** | **difiere** — la violación B6 (REC con Z5+ en la rejilla) que ya conocías se amplía con más semanas REC |
| Avisos | 3 | 3 | idéntico |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 4 / 3 | **solo-v2** |

### 10 · Duatlón sprint (12s)

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>esp(4)>pico(3)>desc(1) | base(5)>esp(4)>pico(2)>desc(1) | **difiere** |
| Sesiones | 52 bici / 40 car — sin natación fantasma | 51/39 — sin natación fantasma | **difiere** (±1; lo importante: ambos limpios) |
| Tipos / gates | C:6 I:3 R:2 A:1 · PASS | idénticos · PASS | idéntico |
| Avisos | 3 | 4 (+`calendario_ajustado`) | **difiere** |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 8 / 6 | **solo-v2** |

### 11 · EDGE IM a 8 semanas

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(3)>pico(3)>desc(2) | base(3)>esp(2)>pico(1)>desc(2) | **difiere** — v2 mete específico incluso comprimido |
| Taper | 2 (doctrina: 2) | 2 (doctrina: 2) | idéntico — el suelo de carga se respeta |
| `ventana_insuficiente` | presente | presente | idéntico — la honestidad del edge sobrevive |
| Tipos / horas / sesiones | C:3 I:2 R:1 A:2 · 10,6 · 69 | C:1 I:3 R:2 A:2 · 10,8 · 70 | **difiere** |
| Gates | PASS | PASS | idéntico |
| Modos / intents / pins | — / 0 / 0 | base>calidad>calidad>afinamiento / 12 / 7 | **solo-v2** |

### 12 · EDGE atleta sin datos

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | base(4)>esp(4)>pico(3)>desc(1) | base(5)>esp(4)>pico(2)>desc(1) | **difiere** |
| Avisos de honestidad | `horas_asumidas`+`nivel_asumido`+`dias_asumidos` | los tres presentes | idéntico — la degradación honesta se conserva |
| Horas / tipos / gates | 6,4 · C:6 I:3 R:2 A:1 · PASS | idénticos · PASS | idéntico |
| Modos / intents / pins | — / 0 / 0 | propone incluso sin datos / 12 / 7 | **solo-v2** |

### 13 · EDGE mantenimiento sin evento

| Campo | Vieja | V2 | Veredicto |
|---|---|---|---|
| Estructura | mantenimiento(4)×3 | mantenimiento(4)×3 | idéntico |
| Horas (ratio 0,6: mantener mantiene) / sesiones / `sin_evento` / gates | idénticos | idénticos | idéntico |
| %zona | (referencia) | Δmáx 1,5 pt | **difiere** — roce de redondeo, sin lectura doctrinal |
| Modos / intents / pins | — / 0 / 0 | base>base>base / 9 / 7 | **solo-v2** |

## Qué cambia DE VERDAD al entrar el paso /objetivos

1. **El plan nace con intención**: modo de bloque propuesto por fase
   (base>calidad>calidad>afinamiento en A; base×N en mantenimiento), intención por
   disciplina (4-12 filas) y tus pins de día (3-7) — tablas que la vieja dejaba a cero
   porque la RPC del wizard no las escribía. Nada de eso rompe el reparto: con modo
   explícito el resultado es EXACTO al de la vieja (escenario 5).
2. **El calendario obedece tus pins y te lo dice**: `calendario_ajustado` aparece en 8
   escenarios v2. No es un fallo nuevo — es el scheduler respetando tu semana tipo y
   reportando el ajuste (E8+G1). La vieja no tenía pins que respetar.
3. **El taper pasa a salir de la distancia y la prioridad** (`taperWeeksForEvent`) y
   coincide con la doctrina en 12 de 13; el 13º es el hallazgo H2 (tier C forzado a 1).
4. **Los diales son el único mando cuyo efecto cambia de verdad** entre lo certificado
   (94,5) y lo real: H1. Modos, limitador, horas, defaults honestos y edges se conservan.
5. **La forma del macro es otra** (bloques largos), con consecuencias medibles: más
   IMPACTO+REC y menos CARGA en planes de 16s, el específico restituido en sprint, y los
   dos defectos de forma nuevos (H3 deload, H4 idempotencia) que la vieja no podía generar.

## Mi recomendación sobre retirar la vieja

**Retírala — después de este diff, y solo ella.** La v2 cubre todo lo que la vieja medía
(mismos 13 fixtures, mismos gates calcados 1:1, cross-check de contadores contra el JSON
de la vieja: cero discrepancias) y añade la capa que nunca se había evaluado. Los cuatro
hallazgos H1-H4 NO son motivo para conservarla: son defectos/decisiones de producción que
la vieja enmascaraba y que la v2 seguirá midiendo en cada iteración. Con ella pueden caer
`buildDefaultMacro` (su último llamante) y el último uso de `orchestrate_macro_materialize`
(D4 §B.8 pasos 10-11). Lo que SÍ te pido antes de borrar: decide qué hacer con H1 y H2 —
son comportamiento visible de tu app hoy, con o sin baterías.

---

### Reproducir

```
# (retirada en b4aa91a — se conserva por procedencia, ya no ejecuta)
# ITER=v1diff npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/build-plans.ts
ITER=01 OLD_ITER=v1diff npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.v2.json scripts/eval/build-plans-v2.ts
```

La v2 vive en `scripts/eval/build-plans-v2.ts` (+ shims `next-cache`/`next-navigation` y
`scripts/eval/tsconfig.v2.json`); crea atletas `(batería v2)` con `is_test`, limpia solo
los suyos, aborta si los flags de horizonte/PATH B están encendidos, y no toca ni a la
batería vieja ni al atleta real. Los planes de ambas corridas siguen en la app para que
los mires (atletas «(batería)» y «(batería v2)»).
