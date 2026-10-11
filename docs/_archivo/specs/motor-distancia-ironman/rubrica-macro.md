# Rúbrica de calidad MACRO de una periodización (v1)

> Volante de calidad del motor de periodización. Derivada del brief de evidencia
> [`evidencia.md`](../../../specs/motor-distancia-ironman/evidencia.md). Cada criterio lleva: umbral, severidad
> (PASS / WARN / FAIL), **eje** (CORRECCIÓN o DIVERSIDAD), **tipo**
> (INVARIANTE o DIAL) y **confianza** (constante de alta confianza vs default
> ajustable de baja confianza).
>
> Versión: v1 (2026-06-30). Cero em-dashes a propósito.

> [!WARNING]
> **La batería que implementaba esta rúbrica ya no existe.**
> `scripts/eval/macro-quality-battery.ts` — que ejecutaba los criterios
> deterministas de aquí abajo y añadía un juez LLM holístico — cayó el
> **2026-08-21** en `b4aa91a` (*«caen la batería vieja y los pipelines del
> wizard — 14.500 líneas, con luz verde del coach»*), y su alias
> `npm run eval:macro-quality` se retiró el **2026-08-29** en `c7b98fd`.
>
> **La rúbrica sigue siendo válida como criterio; lo que falta es el
> instrumento que la corría.** No hay reemplazo decidido: elegirlo es decisión
> de producto, no de limpieza. Candidato *sin decidir*:
> `scripts/eval/build-plans-v2.ts` (viva y trackeada) — ver
> [`diff-baterias.md`](../../../specs/nucleo-rediseno/diff-baterias.md).

---

## Cómo leer esta rúbrica: dos ejes y dos tipos

El motor no debe optimizarse hacia "un plan perfecto" repetido. Un plan
"muy IA" suele ser CORRECTO en lo básico pero idéntico para cualquier atleta:
homogéneo, sin la mano del coach. Por eso la rúbrica tiene **dos ejes**:

- **Eje CORRECCIÓN.** Invariantes de seguridad y forma. Definen el espacio de
  planes válidos. Un plan que los viola está mal, punto.
- **Eje DIVERSIDAD / INDIVIDUALIZACIÓN.** Mide que el motor NO colapse a un
  molde único: perfiles de atleta distintos e intenciones de coach distintas
  deben producir planes MEDIBLEMENTE diferentes. Un motor que saca el mismo
  plan para todos falla este eje aunque cada plan sea correcto.

Y cada criterio se etiqueta con un **tipo**:

- **INVARIANTE.** Regla dura. Acota el espacio de planes válidos. Su violación
  es siempre un defecto (eje CORRECCIÓN).
- **DIAL.** Variable que DEBE producir divergencia legítima entre escenarios.
  Si un dial no mueve nada entre escenarios donde debería, eso es un defecto de
  homogeneización (eje DIVERSIDAD), no de corrección.

Un buen gate premia planes **correctos Y distintos** a la vez.

### Convención de confianza (heredada del brief)

- **CONSTANTE (Alta).** Respaldado por meta-análisis o varios RCT. Se codifica
  como umbral fijo. Su incumplimiento es FAIL.
- **DEFAULT-AJUSTABLE (Baja/Media).** Práctica de entrenadores o extrapolación.
  Se codifica como umbral por defecto con nota; su incumplimiento es WARN, no
  FAIL, salvo casos extremos. No se inventan umbrales para lo no respaldado.

### Severidad agregada por plan

`score = media de (PASS=100, WARN=50, FAIL=0)` sobre los criterios aplicables,
reportada por separado para el eje CORRECCIÓN y el eje DIVERSIDAD. Un plan no
debe poder "comprar" corrección a costa de diversidad ni al revés: se reportan
los dos números, no uno solo.

---

## Qué mide cada cosa (alcance honesto del camino determinista)

El camino headless del macro que evalúa esta batería es
`distributeMesocycles` + `proposeMesocycleStructure` + `computePeakWeeks` +
`computeTssInverse` + `computeEventWindow`, más la distribución de zonas por
fase leída de `methodology_zone_templates`. Sus **inputs reales** son: semanas,
fechas, eventos objetivo (distancia + prioridad), edad, metodología, CTL actual
y objetivo, horas semanales objetivo.

Esto condiciona el eje de DIVERSIDAD y conviene decirlo sin maquillaje:

- El macro **no toma "perfil de atleta" multidisciplina** (corredor-limitado vs
  nadador-fuerte) como input. No hay reparto por disciplina en el macro. El
  criterio D2 (perfiles distintos) se mide sobre los diales que SÍ existen
  (CTL/ramp, distancia, horas) y declara explícitamente los que faltan.
- `methodology_zone_templates` **no varía por distancia ni por perfil**: la
  distribución de zonas por fase es idéntica para un Ironman y para un Sprint
  con la misma metodología. Esto es justamente el defecto "intensidad poco
  específica por distancia" del brief, y el criterio C6 lo destapa.
- La "intención de coach" en el macro hoy se expresa sobre todo vía
  **metodología**, **CTL objetivo** y **fechas/distancia del evento**. No hay un
  dial explícito volumen-vs-intensidad ni frontload-vs-backload. El criterio D3
  mide la divergencia con los diales existentes y marca el hueco.

Cuando un criterio no es medible con el camino actual, se reporta como
`NO_MEDIBLE` con motivo, nunca como PASS silencioso.

---

## EJE 1 — CORRECCIÓN

### C1 — Proporción de fases por metodología y distancia

- **Tipo:** DIAL (la mezcla base/build/peak/race debe variar por metodología y
  por distancia) con un suelo INVARIANTE (ninguna fase estructural puede
  desaparecer en un plan suficientemente largo).
- **Eje:** CORRECCIÓN.
- **Qué mide:** que exista una secuencia base -> build -> peak/taper coherente y
  que las proporciones se muevan con la metodología.
- **Umbrales:**
  - FAIL si en un plan de >= 12 semanas falta `base` o falta `build`, o si
    `base` < 20% o > 75% del total.
  - WARN si `peak`+`taper` juntos < 8% o > 35% del total.
  - PASS en otro caso.
- **Confianza:** DEFAULT-AJUSTABLE. Los ratios por metodología viven en
  `propose-structure.ts` (RATIOS) y son convención, no ley.

### C2 — Forma del taper (decreciente, no plano)

- **Tipo:** INVARIANTE.
- **Eje:** CORRECCIÓN.
- **Qué mide:** que el multiplicador de intensidad/volumen de las semanas de
  taper sea ESTRICTAMENTE DECRECIENTE hacia el evento (no escalón ni meseta).
  Se lee de `taper_week_overrides` del mesociclo de taper.
- **Umbrales:**
  - FAIL si hay >= 2 semanas de taper y la secuencia no es monótona decreciente
    (p.ej. [0.5, 0.5] plano, o sube).
  - WARN si solo hay 1 semana de taper para un evento A de larga distancia
    (70.3 / ironman / marathon / ultra), donde se esperan >= 2.
  - PASS si la secuencia es estrictamente decreciente.
- **Confianza:** CONSTANTE (Alta). Bosquet 2007 / Mujika-Padilla 2003 / Wang
  2023: descenso progresivo > escalón.

### C3 — Magnitud del taper (reducción de volumen vs pico)

- **Tipo:** INVARIANTE (con la franja exacta como DEFAULT-AJUSTABLE).
- **Eje:** CORRECCIÓN.
- **Qué mide:** la caída del multiplicador de la última semana de taper frente
  al multiplicador de pico (IMPACTO=1.0). reduction = 1 - last_taper_multiplier.
- **Umbrales:**
  - PASS si reduction en [0.41, 0.60] (franja del meta-análisis).
  - WARN si reduction en [0.30, 0.41) o (0.60, 0.75].
  - FAIL si reduction < 0.30 (taper insuficiente) o > 0.75 (vaciado excesivo).
- **Confianza:** CONSTANTE (Alta) para "hay que reducir de forma relevante";
  DEFAULT-AJUSTABLE para los límites exactos 41-60% (Bosquet 2007; Wang 2023).

### C4 — Cadencia de deload (no >5-6 semanas seguidas sin recuperación)

- **Tipo:** INVARIANTE.
- **Eje:** CORRECCIÓN.
- **Qué mide:** la mayor racha de semanas consecutivas de CARGA/IMPACTO sin una
  semana REC, recorriendo todo el plan (cruzando fronteras de mesociclo). Se
  deriva de `computePeakWeeks` por mesociclo, concatenado.
- **Umbrales:**
  - PASS si la racha máxima sin deload <= 5 semanas.
  - WARN si 6 semanas.
  - FAIL si >= 7 semanas seguidas sin REC.
- **Confianza:** DEFAULT-AJUSTABLE. Bell 2023 avala la EXISTENCIA del deload; la
  cadencia exacta (3:1 vs 2:1) es convención, no RCT. Por eso el umbral duro es
  generoso (7) y refleja "no encadenar específico sin recuperación", el defecto
  real observado (7 semanas seguidas).

### C5 — Rampa intra-fase (progresiva, no meseta)

- **Tipo:** INVARIANTE débil (presencia de rampa) + DIAL (magnitud).
- **Eje:** CORRECCIÓN.
- **Qué mide:** que dentro de cada mesociclo de carga el multiplicador semanal
  CREZCA hacia el IMPACTO en lugar de ser plano. Se evalúa la varianza de los
  multiplicadores de las semanas no-REC de cada mesociclo.
- **Umbrales:**
  - FAIL si algún mesociclo de >= 3 semanas tiene todas las semanas no-REC con
    el mismo multiplicador (meseta pura).
  - WARN si la rampa existe pero el primer escalón de carga arranca >= 0.85
    (poco margen de progresión, "arranque alto").
  - PASS si hay rampa creciente con arranque <= 0.7 en al menos el primer
    mesociclo de base.
- **Confianza:** DEFAULT-AJUSTABLE (Media para el principio; Baja para la
  magnitud). Bell 2023 / consenso de sobrecarga progresiva.

### C6 — Especificidad de intensidad por distancia

- **Tipo:** DIAL (la distribución por zona debe cambiar con la distancia) con un
  núcleo INVARIANTE para larga distancia.
- **Eje:** CORRECCIÓN.
- **Qué mide:** que para larga distancia (70.3 / ironman / marathon / ultra) la
  fase específica (build/peak) ENFATICE Z3 (tempo / ritmo de carrera,
  sub-umbral) y NO cargue Z5-Z8. Se lee de `methodology_zone_templates` por
  `phase_code`.
- **Umbrales (solo larga distancia):**
  - FAIL si en build/peak: Z3 <= Z3 de base (no sube el tempo en específico) O
    suma(Z5..Z8) >= 12% del tiempo (demasiada zona muy alta para larga).
  - WARN si Z3 en build < 10% (énfasis tempo insuficiente para ritmo IM).
  - PASS si Z3 sube en build respecto a base y suma(Z5..Z8) < 12%.
- **Para corta distancia (sprint / olympic / 5k / 10k):** se INVIERTE el signo.
  Se espera MÁS peso relativo de Z5+ y se penaliza un build sin nada de zona
  alta. Aquí Z3 alto no es exigible.
- **Confianza:** Principio "IM se compite sub-umbral, la específica replica
  ritmo de carrera": Media-Alta. Los % exactos por zona: DEFAULT-AJUSTABLE
  (Baja-Media, síntesis operativa). Por eso el FAIL se ata a relaciones
  (sube/baja) y no a números mágicos.
- **Nota de hallazgo:** hoy `methodology_zone_templates` NO depende de la
  distancia. La misma metodología da idéntica distribución para Ironman y
  Sprint. Este criterio FALLA deterministamente para larga distancia con el
  motor actual: es el defecto central del brief, no un falso positivo.

### C7 — Énfasis de sesión larga

- **Tipo:** DIAL.
- **Eje:** CORRECCIÓN.
- **Qué mide:** presencia de un marcador de sesión larga creciente en build para
  larga distancia.
- **Estado:** `NO_MEDIBLE` con el camino macro actual (el macro no resuelve
  sesiones; la sesión larga vive en el micro). Se deja declarado para que el
  backlog lo recoja, no se simula. Confianza del parámetro: Baja
  (`long_session_share` 0.25-0.35 es heurística de entrenador).

### C8 — Tasa de rampa al inicio (no arrancar al 85% en semana 1)

- **Tipo:** INVARIANTE (existencia de arranque suave) + DIAL (el valor exacto
  depende de CTL bajo vs alto).
- **Eje:** CORRECCIÓN.
- **Qué mide:** dos señales:
  1. el multiplicador de la semana 1 del primer mesociclo de base (arranque), y
  2. el `ramp_rate_diario` de `computeTssInverse` (TSS/día/sem).
- **Umbrales:**
  - FAIL si la semana 1 arranca con multiplicador >= 0.85 (salto directo a casi
    pico) O si `ramp_rate_diario` > 8 (overreaching, ya marcado por el motor).
  - WARN si arranque en [0.7, 0.85) con CTL bajo (se esperaba arranque más
    conservador 0.5-0.65 para CTL bajo).
  - PASS si arranque <= 0.7.
- **Confianza:** Principio "empieza bajo y sube gradual sin picos": Media. El %
  exacto de arranque (50-65% para CTL bajo): DEFAULT-AJUSTABLE (Baja). ACWR y
  regla del 10% se usan como guardarraíl blando con aviso, nunca como bloqueo.

---

## EJE 2 — DIVERSIDAD / INDIVIDUALIZACIÓN

> Estos criterios NO se evalúan por plan individual sino COMPARANDO planes entre
> sí. Cuantifican que el motor no colapse a un molde único. Se calcula una
> distancia entre los "vectores de plan" de dos escenarios:
>
> `vector_plan = [fracción de cada fase sobre el total, distribución por zona en
> build, nº de semanas de taper, racha máxima sin deload, ramp_rate]`
>
> La distancia es L1 normalizada (0 = idénticos, 1 = máximamente distintos).

### D1 — Divergencia por metodología (mismo atleta, distinta metodología)

- **Tipo:** DIAL.
- **Eje:** DIVERSIDAD.
- **Qué mide:** que cambiar la metodología (con todo lo demás fijo) mueva la
  estructura macro. Reusa el espíritu de `macro-structure.ts` (>= 4 de 6
  estructuras distintas), extendido al vector de plan completo.
- **Umbrales:**
  - FAIL si >= 2 metodologías distintas producen vectores con distancia < 0.05
    (colapso a la misma plantilla).
  - WARN si la divergencia media entre metodologías < 0.15.
  - PASS si hay divergencia clara (>= 0.15 de media y ningún par colapsado).
- **Confianza:** este es un objetivo de PRODUCTO, no un número de la literatura.
  Umbrales calibrables.

### D2 — Divergencia por perfil de atleta (misma metodología/evento, distinto atleta)

- **Tipo:** DIAL.
- **Eje:** DIVERSIDAD.
- **Qué mide:** que dos perfiles distintos den planes medibles distintos. Con
  los diales que el macro SÍ acepta hoy:
  - novato CTL bajo (p.ej. CTL 30, objetivo 55) vs avanzado CTL alto (CTL 80,
    objetivo 95): deben diferir en arranque, ramp_rate, cadencia de deload.
  - time-crunch (pocas horas) vs muchas horas: deben diferir en el vector de
    horas por fase.
- **Umbrales:**
  - FAIL si dos perfiles claramente distintos producen vectores con distancia
    < 0.05.
  - WARN si distancia en [0.05, 0.12).
  - PASS si distancia >= 0.12.
- **Hueco declarado:** el macro NO acepta perfil multidisciplina
  (corredor-limitado vs nadador-fuerte) ni reparto por disciplina. Ese sub-caso
  se reporta `NO_MEDIBLE` y va al backlog como falta de individualización, no
  como PASS.
- **Confianza:** objetivo de producto. Calibrable.

### D3 — Divergencia por intención de coach (mismo atleta, distinta intención)

- **Tipo:** DIAL.
- **Eje:** DIVERSIDAD.
- **Qué mide:** que la intención del coach mueva el plan. Hoy la intención se
  expresa con los diales existentes: CTL objetivo (más ambición = más carga),
  distancia/fecha del evento (base larga vs build largo según ventana), y
  metodología (sesgo volumen vs intensidad).
- **Umbrales:**
  - FAIL si variar la intención (p.ej. objetivo agresivo vs conservador, o
    evento lejano vs cercano) no mueve el vector (distancia < 0.05).
  - WARN si distancia en [0.05, 0.12).
  - PASS si distancia >= 0.12.
- **Hueco declarado:** no hay dial explícito volumen-vs-intensidad ni
  frontload-vs-backload en el macro. Sub-casos que lo requieran: `NO_MEDIBLE`,
  al backlog.
- **Confianza:** objetivo de producto. Calibrable.

### D4 — No homogeneización entre todos los escenarios

- **Tipo:** DIAL.
- **Eje:** DIVERSIDAD.
- **Qué mide:** que el conjunto completo de escenarios no colapse a unos pocos
  moldes. Se cuenta cuántos "vectores de plan" únicos (redondeados) hay frente
  al total de escenarios.
- **Umbrales:**
  - FAIL si nº de planes distintos <= 40% del nº de escenarios.
  - WARN si en (40%, 65%].
  - PASS si > 65% de los escenarios producen planes distinguibles.
- **Confianza:** objetivo de producto. Calibrable.

---

## Juez LLM (holístico, coach-grade vs muy-ia)

Además de los criterios deterministas, un juez LLM (modelo fuerte vía
`modelFor`, salida estructurada con zod) puntúa cada plan macro:

- `coach_grade` (1-10): se nota la mano de un entrenador vs plantilla genérica.
- `correccion` (1-10): respeta forma del taper, deload, especificidad.
- `individualizacion` (1-10): el plan parece hecho PARA ESTE atleta/evento, no
  reutilizable tal cual para otro.
- lista de `defectos` concretos (texto), y `veredicto` (coach_grade | mixto |
  muy_ia).

El juez es complementario: los deterministas atrapan lo objetivo; el juez
captura el "olor a plantilla" que ningún umbral coge solo.

### Seam de modelo configurable

El modelo de generación del motor (gpt-5-mini hoy) y el del juez se resuelven en
un único punto de la batería. El juez admite override por env var
`MACRO_JUDGE_MODEL`. Esto deja el SEAM listo para, en el futuro, correr la misma
batería comparando el motor con distintos modelos (gpt-5-mini vs Claude
Opus/Sonnet) sobre los mismos escenarios, sin reescribir la batería. No se
implementa la comparación multi-modelo completa en v1: solo el punto de
extensión.

---

## Resumen de etiquetas

| Criterio | Eje | Tipo | Confianza | Severidad máx |
|---|---|---|---|---|
| C1 proporción de fases | CORRECCIÓN | DIAL+suelo INVARIANTE | DEFAULT-AJUSTABLE | FAIL |
| C2 forma del taper | CORRECCIÓN | INVARIANTE | CONSTANTE (Alta) | FAIL |
| C3 magnitud del taper | CORRECCIÓN | INVARIANTE | CONSTANTE (Alta) / franja ajustable | FAIL |
| C4 cadencia de deload | CORRECCIÓN | INVARIANTE | DEFAULT-AJUSTABLE | FAIL |
| C5 rampa intra-fase | CORRECCIÓN | INVARIANTE+DIAL | DEFAULT-AJUSTABLE | FAIL |
| C6 intensidad por distancia | CORRECCIÓN | DIAL+núcleo INVARIANTE | Media-Alta / % ajustable | FAIL |
| C7 sesión larga | CORRECCIÓN | DIAL | DEFAULT-AJUSTABLE | NO_MEDIBLE |
| C8 rampa al inicio | CORRECCIÓN | INVARIANTE+DIAL | Media / % ajustable | FAIL |
| D1 divergencia metodología | DIVERSIDAD | DIAL | producto | FAIL |
| D2 divergencia perfil atleta | DIVERSIDAD | DIAL | producto | FAIL |
| D3 divergencia intención coach | DIVERSIDAD | DIAL | producto | FAIL |
| D4 no homogeneización | DIVERSIDAD | DIAL | producto | FAIL |
