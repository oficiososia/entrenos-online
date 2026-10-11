# Backlog del motor de distancia (baseline macro v1)

> [!WARNING]
> **La batería que produjo este baseline ya no existe, y los dos enlaces de
> aquí abajo están rotos.** `scripts/eval/macro-quality-battery.ts` cayó el
> **2026-08-21** en `b4aa91a` (*«caen la batería vieja y los pipelines del
> wizard — 14.500 líneas, con luz verde del coach»*), y el alias
> `npm run eval:macro-quality` se retiró el **2026-08-29** en `c7b98fd`, cuando
> ya no quedaba fichero al que apuntar. El reporte
> `scripts/eval/_macro-quality-report.json` tampoco está: `scripts/eval/_*.json`
> está en `.gitignore` desde siempre, así que nunca se commiteó.
>
> **Las cifras de más abajo siguen siendo el baseline histórico del 2026-06-30 —
> lo que no se puede hoy es RE-MEDIR** para compararse con ellas, ni cumplir la
> instrucción de §«Tras cada cambio, re-correr…». **No hay reemplazo decidido**;
> elegirlo es decisión de producto, no de limpieza. Candidato *sin decidir*:
> `scripts/eval/build-plans-v2.ts` (viva y trackeada), que corre 12 escenarios
> por el camino de producción con los mismos gates — ver
> [`diff-baterias.md`](../../../specs/nucleo-rediseno/diff-baterias.md).

> Lista de trabajo PRIORIZADA derivada de correr
> `scripts/eval/macro-quality-battery.ts` (**demolida**, ver aviso de arriba)
> contra el motor actual. Rúbrica: [`rubrica-macro.md`](./rubrica-macro.md).
> Evidencia: [`evidencia.md`](../../../specs/motor-distancia-ironman/evidencia.md).
>
> Baseline tomado el 2026-06-30, 13 escenarios, juez LLM OFF (deterministas).
> Reporte completo: `scripts/eval/_macro-quality-report.json` (**no está en el
> repo**, ver aviso de arriba).
>
> Prioridad = severidad de CORRECCIÓN × frecuencia entre escenarios. Las
> oportunidades de VARIACIÓN van en sección aparte (no son bugs de corrección,
> son falta de individualización). Cero em-dashes a propósito.

---

## Score baseline

- **CORRECCIÓN media: 79/100** (13 escenarios).
- **DIVERSIDAD: 25/100** (1 PASS, 3 FAIL sobre D1-D4).

### Por escenario (eje CORRECCIÓN)

| Escenario | Distancia | Score | FAIL | WARN |
|---|---|---|---|---|
| S01 Ironman 24s polarized | larga | 79 | C6 | C3 |
| S02 Ironman 24s friel | larga | 86 | - | C3, C4 |
| S03 70.3 16s polarized | larga | 79 | C6 | C3 |
| S04 70.3 16s threshold | larga | 71 | C6 | C3, C4 |
| S05 Marathon 18s pfitzinger | larga | 79 | C6 | C3 |
| S06 Olímpico 16s polarized | corta | 93 | - | C3 |
| S07 Olímpico 16s pyramidal | corta | 93 | - | C3 |
| S08 Sprint 12s polarized | corta | 93 | - | C3 |
| S09 Sprint 12s threshold | corta | 86 | C6 | - |
| P10a 70.3 20s novato CTL bajo | larga | 57 | C4, C6 | C3, C8 |
| P10b 70.3 20s avanzado CTL alto | larga | 64 | C4, C6 | C3 |
| I11a Ironman 28s objetivo conservador | larga | 71 | C6 | C3, C4 |
| I11b Ironman 28s objetivo agresivo | larga | 71 | C6 | C3, C4 |

Patrón claro: la corta distancia ronda 86-93 (el motor está razonablemente
calibrado para eventos cortos); la larga distancia cae a 57-86 y arrastra
SIEMPRE C6, casi siempre C3, y a menudo C4. La larga distancia es donde está el
trabajo.

### FALLOS agregados por criterio

| Criterio | FAIL | WARN | de 13 |
|---|---|---|---|
| C6 intensidad por distancia | 6 | 1 | larga distancia entera |
| C4 cadencia de deload | 5 | 4 | planes largos |
| C3 magnitud del taper | 0 | 9 | casi todos |
| C8 rampa al inicio | 0 | 2 | CTL bajo |
| C1 proporción de fases | 0 | 1 | aislado |

---

## A) MUST-FIX correctness (eje CORRECCIÓN)

Ordenado por prioridad (severidad × frecuencia).

### A1 [P0] C6 — Intensidad NO específica por distancia (FAIL×6, toda la larga distancia)

- **Síntoma medido:** en larga distancia, `methodology_zone_templates` da
  `Z3 build = 2%` (NO sube respecto a `Z3 base = 2%`) y
  `Z5..Z8 build = 13%` (>= 12%). La fase específica de un Ironman carga zona
  muy alta y no enfatiza el ritmo de carrera sub-umbral.
- **Causa raíz:** `methodology_zone_templates` se indexa por
  `(methodology_id, phase_code, zone_code)` y **NO depende de la distancia del
  evento**. La misma metodología produce idéntica distribución de zonas para
  Ironman y para Sprint. El motor nunca usa la distancia para sesgar zonas.
- **Qué hay que hacer:** introducir una capa de especificidad por distancia que,
  en larga distancia, en build/peak: suba Z3 (tempo / ritmo IM) por encima de
  base y recorte Z5-Z8. Puede ser una tabla `(distance_band, phase, zone) ->
  ajuste` o un transform sobre la plantilla base. Para corta distancia, el signo
  se mantiene (zona alta permitida).
- **Confianza de la regla:** el principio "IM se compite sub-umbral, la
  específica replica ritmo de carrera" es Media-Alta (especificidad + datos de
  pacing). Los % exactos son DEFAULT-AJUSTABLE: parametrizar, no clavar números.
- **Criterio de salida:** C6 PASS en S01, S03, S04, S05, S09, P10a, P10b, I11a,
  I11b (Z3 build > Z3 base y Z5-Z8 build < 12% en larga).

### A2 [P0] C4 — Específico encadenado sin deload (FAIL×5, WARN×4)

- **Síntoma medido:** racha de hasta **7 semanas** consecutivas de CARGA/IMPACTO
  sin una semana REC en planes de larga distancia (P10a, P10b, S04). El brief
  reportó exactamente esto (7 semanas seguidas de específico).
- **Causa raíz:** el deload se computa POR mesociclo en `computePeakWeeks`. Si un
  mesociclo de build largo usa patrón `3+1` pero arranca con semanas extra de
  CARGA al final del ciclo, y el siguiente mesociclo arranca con CARGA, la racha
  cruza la frontera y se acumula sin REC. No hay un guardarraíl GLOBAL que mire
  la racha a través de mesociclos.
- **Qué hay que hacer:** guardarraíl de cadencia a nivel de plan completo: forzar
  una semana REC cuando la racha sin deload alcanza el límite (5-6 sem), aunque
  caiga a mitad de mesociclo. Cadencia más frecuente (2:1) para CTL bajo.
- **Confianza de la regla:** DEFAULT-AJUSTABLE. Bell 2023 avala la existencia del
  deload; la cadencia exacta es convención. Por eso el umbral duro es 7 (no 4).
- **Criterio de salida:** C4 sin ningún FAIL; racha máxima <= 6 en todos.

### A3 [P1] C3 — Taper vacía demasiado (WARN×9, casi todos)

- **Síntoma medido:** la última semana de taper tiene multiplicador 0.30, lo que
  da una reducción del **70%** respecto al pico (1.0). Fuera de la franja óptima
  41-60% del meta-análisis. No es un FAIL (no llega a 75%), pero es sistémico.
- **Causa raíz:** los multiplicadores de taper son constantes fijas en
  `macro-pipeline.ts` (`TAPER_INTENSITY = {3:[0.6,0.4,0.3], 2:[0.5,0.3], ...}`).
  El último escalón 0.3 implica 70% de reducción, por encima del 41-60%
  respaldado.
- **Qué hay que hacer:** recalibrar la última semana de taper hacia ~0.45-0.55
  (reducción 45-55%) para caer dentro de la franja del meta-análisis,
  manteniendo el descenso progresivo (no tocar la FORMA, solo la magnitud del
  último escalón). Dejarlo parametrizable.
- **Confianza de la regla:** CONSTANTE (Alta) para la franja 41-60% (Bosquet
  2007; Wang 2023).
- **Criterio de salida:** C3 PASS en la mayoría (reducción en [41,60]).

### A4 [P2] C8 — Arranque no se ajusta a CTL bajo (WARN×2)

- **Síntoma medido:** con CTL bajo (P10a, CTL=30) la semana 1 arranca en 0.70,
  cuando para CTL bajo se espera un arranque más conservador (0.5-0.65). No es
  FAIL (no llega a 0.85), pero el motor no individualiza el arranque por CTL.
- **Causa raíz:** el multiplicador de la semana 1 sale de `computePeakWeeks`
  (0.70 fijo para la primera CARGA del ciclo) y no se modula por CTL del atleta.
- **Qué hay que hacer:** modular el arranque de la primera semana de base según
  CTL relativo al objetivo (CTL bajo -> arranque 0.5-0.6). Guardarraíl ACWR como
  límite blando con aviso, no bloqueo.
- **Confianza de la regla:** principio Media; % exacto DEFAULT-AJUSTABLE (Baja).
- **Criterio de salida:** C8 PASS con CTL bajo (arranque <= 0.65).

### A5 [P3] C1 — Proporción de fases (WARN×1, aislado)

- **Síntoma medido:** un único WARN aislado de peak+taper fuera de [8,35]. Baja
  prioridad: no es sistémico.
- **Acción:** revisar el caso concreto al tocar A1/A2 (probablemente se reabsorbe
  al recalibrar fases). No requiere trabajo dedicado.

---

## B) Oportunidades de VARIACIÓN / individualización (eje DIVERSIDAD)

No son bugs de corrección: son falta de individualización. El motor saca planes
correctos pero demasiado parecidos entre atletas/intenciones distintos. Score
DIVERSIDAD 25/100.

### B1 [P0-div] D2 — Dos perfiles muy distintos dan casi el mismo plan (FAIL, distancia=0.013)

- **Síntoma medido:** novato CTL bajo (CTL 30, N3, 7h) vs avanzado CTL alto
  (CTL 80, N8, 14h), MISMO evento 70.3/20s, producen vectores de plan a
  distancia **0.013** (umbral FAIL < 0.05). Son casi idénticos. La única
  diferencia real es el ramp_rate; la estructura de fases, zonas y deload es la
  misma.
- **Causa raíz:** el macro solo usa CTL para el ramp y las horas para un factor
  que hoy ni se expone en `MesocyclePlan` (`phaseHoursTarget` se calcula y se
  descarta con `void`). El nivel del atleta no entra en la estructura macro.
- **Qué hay que hacer:** que el perfil module estructura: CTL bajo -> más base,
  cadencia 2:1, arranque menor; avanzado -> build más largo, 3:1. Exponer el
  reparto de horas por fase en el plan.
- **Hueco mayor declarado:** el macro NO acepta perfil multidisciplina
  (corredor-limitado vs nadador-fuerte) ni reparto por disciplina. Ese sub-caso
  es `NO_MEDIBLE` hoy. Si se quiere individualización real por punto débil del
  atleta, hay que llevar el perfil de disciplina al macro (cambio de modelo, no
  solo de umbrales).

### B2 [P1-div] D3 — La intención del coach apenas mueve el plan (FAIL, distancia=0.022)

- **Síntoma medido:** objetivo conservador (CTL 50->60) vs agresivo (50->85),
  MISMO atleta/evento Ironman/28s, producen vectores a distancia **0.022**
  (FAIL < 0.05). La ambición del coach casi no cambia la estructura, solo el TSS
  objetivo (que ni siquiera entra en el vector de fases).
- **Causa raíz:** el CTL objetivo solo afecta a `computeTssInverse` (carga
  global), no a la forma del plan. No existe dial volumen-vs-intensidad ni
  frontload-vs-backload.
- **Qué hay que hacer:** que la intención module forma: objetivo agresivo ->
  build más largo / más densidad; conservador -> más base. Añadir diales de
  intención (sesgo volumen/intensidad, frontload/backload).
- **Hueco declarado:** esos diales no existen hoy. Sub-casos que los requieran:
  `NO_MEDIBLE`, capturados aquí.

### B3 [P2-div] D1 — Dos metodologías colapsan (FAIL, par mínimo=0.050)

- **Síntoma medido:** sobre 6 metodologías en Ironman/24s, la divergencia media
  es 0.127 (aceptable) pero el par más cercano cae a **0.050** (justo en el
  umbral de FAIL). Dos metodologías producen estructuras casi idénticas (probable
  par friel / linear_matveyev, que comparten ratios muy parecidos en
  `propose-structure.ts`).
- **Qué hay que hacer:** diferenciar los RATIOS de las metodologías que hoy se
  solapan, o aceptar que algunas son legítimamente parecidas y subir el umbral
  con justificación. Decisión de producto, baja urgencia.

### B4 [OK] D4 — No homogeneización global: PASS

- 13/13 planes distinguibles (100%). El conjunto NO colapsa a un molde único
  globalmente. El problema de diversidad está localizado en los PARES controlados
  (perfil, intención), no en el conjunto entero. Mantener vigilado al tocar A1-A4
  para no homogeneizar al "arreglar".

---

## C) Declarados NO_MEDIBLE (no son PASS, son huecos del camino macro)

- **C7 sesión larga:** el macro no resuelve sesiones; la sesión larga vive en el
  micro. Para evaluarla hay que bajar al micro o exponer un marcador de
  `long_session_share` en el macro (heurística Baja, parametrizable).
- **D2 perfil multidisciplina y D3 diales de intención:** ver B1/B2. Requieren
  llevar nuevos inputs al macro, no solo recalibrar umbrales.

---

## Orden de ataque sugerido

1. **A1 (C6 intensidad por distancia)** y **A2 (C4 deload global)**: los dos P0
   de corrección, ambos exclusivos de larga distancia, donde está el dolor.
2. **A3 (C3 magnitud taper)**: recalibración de una constante, barato y de alta
   confianza.
3. **B1/B2 (individualización)**: subir DIVERSIDAD sin homogeneizar (vigilar D4).
4. **A4, A5, B3**: pulido.

Tras cada cambio, re-correr `npm run eval:macro-quality` y comparar
`avg_correction_score` y `diversity_score` contra este baseline (79 / 25).
