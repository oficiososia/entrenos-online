# Umbral en natación (Z4) — doctrina de contenido

**Ámbito:** contenido de la banda **Z4 = "Umbral"** de natación (la que en el motor va
de **94–105 %** del ritmo umbral, ver `zone_definitions`). Este documento NO es una
metodología de periodización (eso lo cubren `cejuela.md`, `polarized_80_20.md`,
`threshold_sweet_spot.md`); es la **doctrina de qué es un set de umbral de nado bien
hecho**, para tapar un hueco real del catálogo.

> **Motivación (verificada en BD, 2026-07).** El catálogo de natación tiene bloques en
> Z1 (20), Z2 (10), **Z3 (1)**, **Z4 (0)**, Z5 (30), Z6 (40), Z7 (20), Z8 (12). Es decir:
> **cero contenido de umbral y casi cero de tempo**, pero mucho VO2/velocidad. Cuando el
> motor prescribe un Z4 de nado, `resolveOrGenerate` (lib/periodization/
> resolve-catalog-workout.ts) no encuentra bloque y **cae a la zona adyacente más fácil
> (Z3, y solo hay 1)** → el estímulo de umbral se pierde. Esta doctrina define el
> contenido que debería llenar ese hueco.

> **Naturaleza de este documento.** La **DIRECCIÓN** (qué es umbral, formas de set,
> descansos, cómo se distingue de Z3/Z5) está anclada en literatura de entrenamiento de
> natación revisable (ver Fuentes). Las **MAGNITUDES** de la tabla de volumen por nivel
> son **ingeniería calibrada y conservadora** `[heuristica]`, coherentes con los rangos
> que aparecen en esa literatura pero no copiadas de una tabla única validada (no existe
> una tabla pública "metros de umbral por nivel N1–N10"). Ningún dato aquí está
> inventado: o está anclado en una fuente citada, o está marcado como convención/
> ingeniería.

---

## 1. Qué es el umbral en natación

El **umbral** en natación es el ritmo sostenible en un esfuerzo continuo largo (≈ 20–60
min), en el entorno del **máximo estado estable de lactato (MLSS)** / segundo umbral
(LT2). Operativamente se ancla en el **CSS (Critical Swim Speed)** o **T-pace (threshold
pace)**: el ritmo por 100 m que el nadador puede mantener en una prueba continua de
~1500 m / ~30 min.

- **CSS (Swim Smooth / velocidad crítica).** El CSS es la pendiente de la recta
  distancia-tiempo entre dos test máximos, clásicamente **400 m y 200 m**:

  ```
  CSS (m/s) = (400 − 200) / (T400_seg − T200_seg)
  ```

  Es la formalización práctica del concepto de **velocidad crítica de nado** (Wakayoshi
  et al., 1992), que se demostró muy próximo al umbral de lactato / MLSS. Swim Smooth lo
  usa como **ancla de ritmo** para las series de umbral y expresa las otras intensidades
  como "CSS ± segundos por 100 m".

- **T-pace / threshold (Maglischo).** En la taxonomía de *Swimming Fastest* el trabajo de
  resistencia se divide en **EN1 (aeróbico basal), EN2 (umbral anaeróbico) y EN3
  (sobrecarga / consumo)**. El umbral (EN2) se nada **al ritmo de umbral anaeróbico**,
  con repeticiones medias-largas y **descanso corto**, buscando acumular tiempo cerca del
  MLSS sin cruzarlo.

- **Ancla fisiológica (Cejuela, ya en el repo).** Para natación, Cejuela fija los
  umbrales **por lactato** con un test incremental de **7×200 m**: LT1 en **+0,5 mmol/L**
  y **LT2 en +1,0 mmol/L** sobre la línea base (`docs/metodologias/cejuela.md`,
  "Natación específica"). El Z4-umbral vive en el entorno de **LT2**. La natación se
  prescribe **por ritmo/CSS anclado en lactato, no por metros brutos**: dos series de la
  misma distancia con ritmos distintos tienen cargas opuestas.

**En una frase:** el umbral de nado es *"nadar fuerte pero controlado, al ritmo que
podrías sostener ~30 min, con descansos cortos que no dejan recuperar del todo"*.

---

## 2. Cómo se distingue de Z3 (tempo) y Z5 (VO2) — el error a evitar

El fallo más común (y el que provoca el fallback del catálogo) es que una serie
etiquetada "umbral" **derive** a tempo (más suave) o a VO2 (más rápida con más descanso).
Las tres bandas son cualitativamente distintas:

| Banda | Etiqueta (motor) | % ritmo umbral | Ritmo relativo al CSS | Descanso | Carácter |
|---|---|---|---|---|---|
| **Z3** | Tempo | 85–94 % | **CSS + 4–8"/100** (más lento) | corto-medio | Aeróbico medio, "cómodamente duro", mucho volumen |
| **Z4** | **Umbral** | **94–105 %** | **CSS ± 2"/100** (al CSS) | **corto (10–25")** | Al MLSS: sostenible pero incómodo, sin recuperar del todo |
| **Z5** | Sobre-umbral | 105–112 % | **CSS − 2 a −5"/100** (más rápido) | **medio-largo (20–45")** | Por encima del umbral, empieza VO2; menos volumen, más descanso |

Reglas prácticas para que Z4 **no derive**:

1. **Ritmo:** todo el *main* al ritmo de umbral (CSS). Si el nadador puede "apretar" en la
   última repe como si fuera un 100 suelto, **no era umbral, era Z5**. Si podría charlar,
   **era Z3**.
2. **Descanso corto y FIJO:** 10–25" (o send-off que deje ese resto). Un descanso largo
   convierte el umbral en trabajo de velocidad/VO2 (permite ir más rápido cada repe). Es
   la diferencia operativa clave con Z5.
3. **Densidad:** la relación trabajo:descanso del umbral es alta (≈ 4:1 a 6:1). En Z5 baja
   (≈ 2:1 a 3:1) porque cada repe es más rápida y necesita más recuperación.
4. **Sin "vaciarse":** el umbral se nada *dentro* de las posibilidades; se termina la
   serie con la sensación de "podría haber hecho 1–2 repes más", no fundido.

> **Por qué importa para el motor.** Si el LLM mezcla repes Z3 o Z5 dentro del *main*, la
> foto puntúa "Z4" pero el estímulo real es otro. En la generación (abajo) se mide el
> **volumen en Z4 exacto** y se penaliza el *main* que meta Z3/Z5.

---

## 3. Formas canónicas de set de umbral

Todas son **notación real de coach** (compatible con el parser: distancia+zona pegadas,
`c/` send-off, `r=` descanso intra, `R=` descanso de serie). El ritmo va al CSS.

- **Repeticiones largas, descanso corto** — el patrón nuclear del umbral:
  - `3–5x400 Z4 r=20–30"`  (o `c/` que deje ~20-30")
  - `6–8x200 Z4 r=15–20"`
  - `8–12x100 Z4 r=10–15"`
- **Umbral "roto" (broken threshold)** — misma distancia total, micro-pausas que permiten
  sostener el ritmo con algo más de calidad:
  - `4x(200+100) Z4 r=10"` con `R=20"` entre bloques
  - `3x(4x100 Z4 r=10") R=30"`
- **Series descendentes / negativas** (encaja con `desarrollo_progresion`): la serie
  **construye** hacia el ritmo, terminando al CSS o ligeramente por encima:
  - `6x200 Z4` progresivo (las 2 últimas al CSS estricto)
  - escalera `400/300/200/100 Z4 r=20"` bajando el ritmo por 100.
- **Threshold de 50s con descanso mínimo** — para nivel/tolerancia alta, mantiene el ritmo
  con densidad muy alta (ojo: descanso ≤10" para que NO se convierta en velocidad):
  - `20–30x50 Z4 r=5–10"`  (idealmente en bloques `Nx(Mx50) R=…`)
- **Continuo / test** — `1000–1500 Z4` continuo o `T30` (nadar 30' y medir): es el umbral
  "puro", útil como referencia de ritmo más que como sesión repetible.

**Material.** El umbral se nada mayoritariamente **a nado completo (crol)**. El material
se usa con mesura y con intención:
- **pull_buoy** (+ opcional **palas** suaves): sube ligeramente la eficiencia y permite
  sostener ritmo; útil para parte de la serie, no toda. `pull_buoy + palas` es legítimo.
- **snorkel:** para fijar técnica/respiración sin romper el ritmo.
- **Evitar** palas grandes agresivas y **aletas** en el *main* de umbral (las aletas
  cambian la velocidad y desvirtúan el ritmo CSS). Nada de material de carga en el
  calentamiento.

---

## 4. Volumen objetivo en Z4 por nivel (N1–N10)

**Volumen EN LA ZONA Z4** (solo el *main* de umbral; no cuenta calentamiento, pre-serie
ni vuelta a la calma). `[heuristica calibrada]` — dirección anclada en la literatura
(sets de umbral de 1–2,5 km de trabajo son el "pan de cada día" del entrenamiento de
resistencia de nado en Maglischo/Sweetenham/Swim Smooth), magnitudes conservadoras.

| Nivel | Z4 en zona (m) | Formas típicas del *main* | Sesión total ≈ |
|---|---|---|---|
| **N1** | 400–600 | `6–8x50`, `4x100 r=15"` | 1300–1600 |
| **N2** | 500–700 | `8x50`, `6x100 r=15"` | 1500–1800 |
| **N3** | **800–1000** | `8–10x100 r=15"`, `4x200 r=20"` | 1800–2100 |
| **N4** | 1000–1200 | `10–12x100 r=12"`, `5–6x200 r=20"` | 2100–2500 |
| **N5** | **1200–1500** | `6x200 r=15"`, `12–15x100 r=10"`, `3x400 r=25"` | 2500–2900 |
| **N6** | 1400–1700 | `7–8x200 r=15"`, `4x400 r=25"` | 2800–3200 |
| **N7** | **1600–2000** | `8–10x200 r=15"`, `4–5x400 r=20"`, `16–20x100 r=10"` | 3200–3700 |
| **N8** | 1800–2200 | `5x400 r=20"`, `10x200 r=15"`, broken 3x(3x200) | 3500–4000 |
| **N9** | 2000–2400 | `6x400 r=20"`, `20x100 r=10"` | 3800–4300 |
| **N10** | 2200–2600 | `5–6x400`, `2–3x800` roto, `25–30x100` | 4100–4600 |

Notas de dosificación:
- Los niveles en **negrita (N3/N5/N7)** son los que cubre el primer lote de generación.
- El **send-off** se aprieta con el nivel (menos descanso disponible a más nivel), no el
  ritmo (el ritmo es siempre el CSS del atleta). Un N7 hace `100 c/1'30`; un N3 el mismo
  `100` con `c/1'55–2'00`.
- El umbral es una **sesión de calidad**: 1–2 por semana y disciplina como mucho
  (`session-scheduler.ts` ya limita ≤1 dura/día y ≥48 h entre duras). No apilar.

---

## 5. Descansos, send-off y estructura de sesión

- **Descanso intra-serie (r=):** **10–25"** en repeticiones de 100–400; **5–10"** en 50s.
  Es corto **a propósito**: mantiene el lactato elevado y estable (estímulo de umbral). Si
  el descanso sube de ~30" la serie deriva a Z5.
- **Send-off (c/):** debe dejar ese resto corto → siempre **mayor que el tiempo de nado**.
  Regla de seguridad del parser/motor: un 50 nunca sale `c/0'20`. Para descansos fijos
  cortos es más limpio usar `r=` que `c/`.
- **Calentamiento:** **≥400–700 m** progresivos (Z1→Z2), con algo de técnica/drill; sin
  material de carga.
- **Pre-serie / priming (obligatoria antes de Z4):** una activación **ascendente** que
  toque el ritmo objetivo sin fatigar, p.ej. `4x50 Z2→Z3→Z4` progresivos o `100 build`.
  No se entra al umbral en frío desde el calentamiento suave.
- **Vuelta a la calma:** **≥300–400 m** muy suave (Z1) tras un *main* de alta intensidad
  (Z4+), para aclarar lactato (regla ya codificada en `cooldownRequirementForZone`).

Estructura recomendada: `calentamiento (Z1–Z2) → drill/pre-serie ascendente (→Z4) →
MAIN de umbral (Z4) → [opcional pull/kick suave] → vuelta a la calma (Z1)`.

---

## 6. Objetivos del catálogo y cómo se expresan en umbral

Los objetivos válidos de natación son `desarrollo_progresion`, `desarrollo_habilidad`,
`desarrollo_activar`, `mantenimiento`. En umbral se interpretan así:

- **`desarrollo_progresion`** — la serie **construye**: repeticiones/volumen crecientes,
  ritmo negativo o escalera que termina al CSS estricto. Se nota la progresión dentro de
  la sesión (y entre sesiones: más volumen o send-off más apretado semana a semana).
- **`desarrollo_habilidad`** — sostener el ritmo de umbral con **buena técnica y
  variedad** (partir la serie, alternar pull, cuidar el estilo bajo fatiga). Mantiene el
  volumen de la banda cambiando la forma respecto a mains recientes.
- **`desarrollo_activar` / `mantenimiento`** — dosis menores de umbral para tocar la banda
  sin acumular fatiga (menos volumen en Z4, más pre/técnica).

---

## 7. Fuentes

- **Maglischo EW (2003).** *Swimming Fastest.* Human Kinetics. — Taxonomía de
  entrenamiento de resistencia EN1/EN2/EN3; el trabajo de **umbral (EN2)** al ritmo de
  umbral anaeróbico con repeticiones medias-largas y descanso corto.
- **Newsome P, Young A (2012).** *Swim Smooth: The Complete Coaching System for Swimmers
  and Triathletes.* Wiley. — Método **CSS (Critical Swim Speed)**: test 400/200, cálculo
  del ritmo umbral y prescripción de series de umbral ancladas en CSS ± s/100.
- **Wakayoshi K, Ikuta K, Yoshida T, et al. (1992).** *A simple method for determining
  critical speed as swimming fatigue threshold in competitive swimming.* Int J Sports Med
  13(5):367–371. — Base científica de la **velocidad crítica de nado** ≈ umbral de
  lactato / MLSS (origen del concepto que Swim Smooth operacionaliza como CSS).
  https://pubmed.ncbi.nlm.nih.gov/1521954/
- **Olbrecht J (2000).** *The Science of Winning: Planning, Periodizing and Optimizing
  Swim Training.* — Distinción **capacidad aeróbica vs potencia aeróbica**; el trabajo de
  umbral como desarrollo de la capacidad/potencia aeróbica, dosificado por lactato.
- **Sweetenham B, Atkinson J (2003).** *Championship Swim Training.* Human Kinetics. —
  Clasificación de sets por sistema energético, incluyendo **umbral anaeróbico (AT)** con
  descansos cortos y objetivos de ritmo/pulso; contraste con sets de VO2.
- **Cejuela-Anta R, Esteve-Lanao J (2011)** y **González-Ravé JM et al. (2021)** — ver
  `docs/metodologias/cejuela.md` (test de lactato 7×200 para umbrales de nado; TID de
  natación piramidal por volumen). Anclan el umbral de nado en **LT2 (+1,0 mmol/L)** y la
  prescripción **por ritmo/CSS, no por metros brutos**.

> **Cautelas.** (1) La tabla de volumen por nivel (§4) es ingeniería calibrada, no una
> tabla validada — ajústese con feedback del coach. (2) La correspondencia exacta
> "% de CSS ↔ banda Z" (94–105 % para Z4) proviene de `zone_definitions` del propio motor,
> no de un autor concreto; es el ancla operativa del sistema. (3) El umbral de natación
> tiene menos literatura observacional fina que carrera/ciclismo (ver Huecos en
> `cejuela.md`): trátese la magnitud como convención revisable.
