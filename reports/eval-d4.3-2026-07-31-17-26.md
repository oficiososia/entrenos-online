# Eval D4.3 — 2026-07-31 17:26

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **12/17** (71%)
- Judge overall promedio: **3.4/10** (16 evaluados)
- Latencia total: **1021.6s**
- Tokens totales: **29.411 in / 34.851 out**

**Top issues detectados (hard checks):**
- DUPLICATE_DATES (5x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | FAIL (1) | 2.5/10 | 82.7s | 5873 | micro, carga, happy-path |
| S2 | micro | FAIL (1) | 3/10 | 82.8s | 6092 | micro, carga, variacion |
| S3 | micro | PASS | 3/10 | 93.0s | 9952 | micro, rec, edge |
| S4 | micro | FAIL (1) | 2.5/10 | 86.0s | 6712 | micro, impacto |
| S5 | micro | FAIL (1) | 3/10 | 75.8s | 6393 | micro, carga, alternativo |
| S14 | micro | FAIL (1) | 3/10 | 79.4s | 6383 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | 4.25/10 | 37.8s | 921 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | 4/10 | 44.8s | 1064 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | 5/10 | 41.9s | 1396 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | 3.5/10 | 54.0s | 3103 | macro, ironman, 24-semanas |
| S10 | macro | PASS | 3/10 | 59.9s | 2527 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | 3/10 | 65.1s | 3092 | macro, running, 10k |
| S12 | macro | PASS | 4/10 | 57.0s | 2992 | macro, multi-evento, olympic |
| S13 | macro | PASS | 3/10 | 46.0s | 2541 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.4s | 0 | macro, error, rango-corto |
| S16 | macro | PASS | 3/10 | 57.4s | 2724 | macro, quality-gate, warning |
| S_CASCADE | macro | PASS | 4/10 | 56.4s | 2497 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 82.7s | **Tokens**: 2899in / 2974out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "d4396de9-c6cd-44ca-a76c-a20cae962d10",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "d4396de9-c6cd-44ca-a76c-a20cae962d10",
  "proposal_id": null,
  "assignments": [
    {
      "id": "181174a4-c690-45e4-a470-9f3f44b1213e",
      "scheduled_date": "2026-08-07",
      "workout_id": 417,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "668814b0-641d-400a-8e01-64b2dc66ae37",
      "scheduled_date": "2026-08-08",
      "workout_id": 449,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "35dfe0d1-e552-44a7-9f1d-6d93e4662e69",
      "scheduled_date": "2026-08-08",
      "workout_id": 1160,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    },
    {
      "id": "7357f23c-0e90-4997-9cb0-e8197cc469cf",
      "scheduled_date": "2026-08-09",
      "workout_id": 432,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "f2
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-08-08]`

**Judge**:
- Coherencia: **3/10** — "El plan es internamente inconsistente. Hay un día duplicado con dos sesiones el 2026-08-08 (natación Z7 TSS=50 + ciclismo Z6 TSS=64) señaladas en 'Hard checks' como DUPLICATE_DATES y en warnings como 'double_high_intensity'. La razón aporta que la mayoría de nados son fáciles (Z1) pero las asignaciones muestran 6 sesiones de natación en Z7–Z8 (6x50 TSS = 300 TSS de natación) y 2 sesiones de ciclismo Z6 (2x64 = 128 TSS). Suma total semanal = 428 TSS distribuida 300/128 entre natación/ciclismo; no hay carrera. También aparece current_ctl=0 en warnings, lo que sugiere cálculo desde 0 y puede distorsionar progresiones. En conjunto: la secuencia de sesiones, las zonas efectivas y la justificación no coinciden."
- Metodología: **2/10** — "No respeta 80/20 polarizado. El output tiene 0% en Z1/Z2 según warnings y >60% en Z7 y 25% en Z6, es decir predominio de intensidad alta. Para un microciclo polarizado ~80% del volumen debería ser Z1–Z2 y ~20% Z4+. Aquí la práctica es la inversa. Además las zonas altas están muy concentradas en natación (Z7/Z8) en lugar de distribuir intensidad entre disciplinas. El warning 'zone_distribution' muestra desviaciones enormes (p. ej. Z1 desvío 2000%, Z2 7000%)."
- Apropiado: **2/10** — "No es adecuado para un triatleta con niveles natación 8, ciclismo 8, carrera 6. Falta total de sesiones de carrera y desequilibrio de volumen: 6 sesiones de natación en una semana no son realistas para un microciclo estándar y pueden generar fatiga específica. Las dos sesiones de calidad en ciclismo (08-08 y 08-11) están bien separadas (>48 h), pero el 08-08 acumula dos sesiones de alta intensidad el mismo día (riesgo de sobrecarga). Ramp rate reportado (9.5 TSS/día/sem) y warnings indican riesgo de overreaching. En conjunto la progresión no es segura ni realista."
- Rationale: **3/10** — "La justificación es vaga y, lo más importante, contradictoria con las asignaciones: dice 'sesiones fáciles de natación (opción Z1)' pero las sesiones vienen etiquetadas como Z7/Z8. Menciona 'exactamente dos sesiones de calidad en ciclismo' (cierto) y separación >48 h (cierto), pero no explica por qué no hay carrera, por qué tanto volumen en natación, ni cómo se llegó a la suma de TSS ni al control del ramp rate. Falta especificidad operacional (umbral de zona, límites por día, mínimo de sesiones por disciplina)."
- **Overall: 2.5/10**
- Punto fuerte: Incluye dos sesiones de calidad en ciclismo separadas temporalmente (>48 h) y el pipeline detecta y reporta problemas (warnings y quality_breakdown), lo que facilita identificar errores operativos.
- Punto débil: Distribución de zonas completamente invertida respecto al 80/20 (casi no hay Z1/Z2), ausencia total de carrera, duplicado de fecha con doble sesión de alta intensidad y contradicción evidente entre rationale y asignaciones.
- **Qué pulir**: Cambiar el prompt / lógica del orquestador para incluir validaciones y reglas claras: 1) aplicar la regla polarizada al microciclo entero (objetivo % volumen Z1/Z2 vs Z4+ con tolerancia), y validar la distribución antes de confirmar la propuesta; 2) prohibir más de una sesión Z4+ en el mismo día salvo condición explícita del coach; 3) exigir un mínimo de sesiones por disciplina para triatlón (p.ej. al menos 2 natación, 2 ciclismo, 2 carrera/semana o reglas configurables por fase), y validar que no se genere 0 sesiones en una disciplina esperada; 4) impedir duplicados de fecha/ID (validación de calendario); 5) mapear explícitamente workout_id → zone_code y comprobar coherencia entre el texto explicativo (rationale) y las asignaciones reales; 6) no calcular progresión desde CTL=0 sin confirmar o usar un fallback realista (o requerir CTL actual en input); 7) añadir umbrales de ramp rate y TSS diarios semanales que generen warnings y bloqueen propuestas que superen límites seguros; 8) requerir que la rationale incluya métricas numeradas (p.ej. total TSS semanal, % volumen por zona y por disciplina) y justifique decisiones claves (por qué volumen en natación, por qué ausencia de carrera).

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 82.8s | **Tokens**: 2899in / 3193out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "8040b206-e110-4a79-93a2-9275a09790c9",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "8040b206-e110-4a79-93a2-9275a09790c9",
  "proposal_id": null,
  "assignments": [
    {
      "id": "b4cc4dc5-68cf-4034-8160-f5aac0744667",
      "scheduled_date": "2026-08-21",
      "workout_id": 417,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "df849d38-62c5-4468-9b76-3c7696dd77d3",
      "scheduled_date": "2026-08-22",
      "workout_id": 474,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "a3ca6cb6-c67a-4d2e-801c-eb6d1da5107d",
      "scheduled_date": "2026-08-22",
      "workout_id": 1160,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    },
    {
      "id": "8d0fc336-f726-4482-9040-7325def98cf6",
      "scheduled_date": "2026-08-23",
      "workout_id": 449,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "ee
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-08-22]`

**Judge**:
- Coherencia: **4/10** — "Hay elementos internamente consistentes (el TSS total suma 378 y cae dentro del rango declarado 357–462), pero hay inconsistencias importantes: 1) fecha duplicada 2026-08-22 (doble asignación detectada por el validador). 2) La 'rationale' afirma mayoría de sesiones de baja intensidad, pero las 7 sesiones programadas son Z6–Z8 (ninguna Z1–Z2) — contradicción clara. 3) Distribución diaria: doble el 22/08 con un trabajo de natación Z8 (TSS 50) y bici Z6 (TSS 64) sin marcar como AM/PM ni comprobar recuperación. Resultado: coherencia interna parcial pero con fallos graves que impiden ejecución segura y clara."
- Metodología: **2/10** — "Viola el principio 80/20 polarizado en la práctica. El pipeline generó 0% TSS en Z1–Z2 y ~72% en Z6–Z8 según warnings (Z6 29%, Z7 43%, Z8 29% sumando >100% indica asignación por sesión y no por TSS, pero claramente sobrerrepresenta intensidad alta). El 80/20 requiere aproximadamente 80% del tiempo/TSS en zonas bajas (Z1–Z2) y ~20% en intensidad; aquí es prácticamente invertido. Además no hay sesiones claramente Z3–Z4 para umbral/moderado según objetivo polarizado. Puntuación baja por ignorar la distribución objetivo."
- Apropiado: **3/10** — "Para un triatleta con niveles {natacion:8,ciclismo:8,carrera:6} el plan sobrecarga natación (5 sesiones) y ciclismo (2 sesiones) y omite completamente la carrera — poco apropiado para triatlón. Las intensidades son altas (Z6–Z8) en casi todas las sesiones; riesgo de fatiga/lesión especialmente si CTL real no es 0. El ramp rate advertido (8.4 TSS/día/sem) y la falta de Z1–Z2 hacen la progresión poco segura. Útil si era una microcarga específica de VO2 para nadadores/ciclistas, pero no está justificado ni alineado con la metodología ni con la necesidad de mantener la carrera."
- Rationale: **2/10** — "La explicación es genérica y contradictoria con el plan: afirma 'mayoría de sesiones de intensidad baja (variantes Z1)' cuando el plan usa Z6–Z8. No justifica por qué la carrera fue excluida, no relaciona TSS por zona, ni explica elección de 7 sesiones o la duplicación del 22/08. La justificación no aporta parámetros numéricos (p.ej. %TSS por zona) ni criterios de seguridad (recuperación, límites diarios), por lo que no es útil para un coach."
- **Overall: 3/10**
- Punto fuerte: TSS total (378) está dentro del rango de carga objetivo declarado y las dos sesiones de ciclismo están separadas >48 h, lo que demuestra consideración básica de periodización de esfuerzos duros.
- Punto débil: Distribución de zonas completamente desalineada con 80/20 (falta total de Z1–Z2), ausencia de sesiones de carrera para triatlón, y fecha duplicada 2026-08-22; la 'rationale' no refleja la realidad del plan.
- **Qué pulir**: Ajustes recomendados en prompt / orquestador:

1) Forzar evaluación y cumplimiento de la regla 80/20 sobre TSS (no sobre número de sesiones). Implementar un chequeo que calcule %TSS por zonas y rehaga la propuesta si la desviación de objetivo >20%.  
2) Añadir mapeo claro de zone_code -> intensidad (Z1/Z2 = baja, Z3–Z4 = umbral/moderado, Z5–Z8 = alta) y usarlo para distribuir TSS.  
3) Evitar generar solo sesiones de alta intensidad: imponer mínimo de X% TSS en Z1–Z2 (p.ej. 70–85% para metodologías polarizadas).  
4) Incluir reglas de disciplina para triatlón: garantizar presencia mínima de carrera en microciclo salvo justificación explícita; usar niveles del atleta para priorizar equilibrio entre disciplinas.  
5) Validación de calendario: bloquear duplicados de date+athlete y exigir AM/PM o etiquetado si se propone doble sesión en uno mismo día; prohibir dos sesiones intensas en <48 h si riesgo de sobrecarga.  
6) Incorporar CTL/ATL actuales reales en la lógica de ramp rate; si CTL desconocido, pedir valor al usuario o aplicar conservador (suponer fitness >0) para evitar subestimación de carga.  
7) Hacer que la 'rationale' incluya desglose cuantitativo (TSS total, %TSS por zona, razones para distribución, control de recuperación) y una verificación automática que la compare con las asignaciones antes de aceptar el texto.  
8) Añadir reglas de plausibilidad para TSS por sesión (ej. natación típicamente 20–80 TSS; bici sesión alta 60–150 TSS) y alertar si muchas sesiones rozan máximos simultáneamente.

Implementando esos filtros y reintentos automáticos se evitarían las contradicciones (p.ej. afirmar Z1 pero proponer Z7/Z8) y se alinearía la salida con 80/20 polarizado y las necesidades de un triatleta.

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 93.0s | **Tokens**: 5976in / 3976out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "ff3c7873-8551-42f8-bde6-f5886dfd7242",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "ff3c7873-8551-42f8-bde6-f5886dfd7242",
  "proposal_id": null,
  "assignments": [
    {
      "id": "484311fb-98c5-44cf-9a41-4a8024d50fae",
      "scheduled_date": "2026-09-05",
      "workout_id": 478,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "db6371cd-fd4f-4bfe-b29e-edcfabd9c305",
      "scheduled_date": "2026-09-08",
      "workout_id": 1160,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    }
  ],
  "quality_score": 82,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 70,
    "zone_distribution": 13,
    "event_proximity": 100,
    "catalog_match": 100
  },
  "rationale": "Semana REC: mantengo 2 sesiones de calidad para conservar el estímulo (Z6 en agua y bici) y recorto volumen global, quedando en 114 TSS dentro del rango 72–117. Separa ≥48h entre intensidades y evito impacto de carre
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**:
- Coherencia: **6/10** — "El plan es parcialmente coherente: las dos sesiones propuestas están espaciadas (05/09 y 08/09 ≥48h) y los TSS suman 114 (50+64), que coincide con la racionalización del pipeline. También hay consistencia entre el objetivo declarado de mantener 2 sesiones de calidad y la cantidad de sesiones (2). Sin embargo hay incoherencia entre la etiqueta metodológica (Semana REC / «mantengo 2 sesiones de calidad» + “manteniendo la polarización”) y la asignación real de zonas: ambas sesiones están en Z6 — eso rompe la lógica interna del ciclo (una semana de descarga rara vez consiste en solo intensidades máximas). Además el warning current_ctl=0 indica que la progresión puede estar calculada desde un CTL erróneo, lo que afecta la coherencia práctica del plan."
- Metodología: **2/10** — "La metodología declarada es 80/20 polarizada, que exige ~80% de tiempo en Z1–Z2 y ~20% en Z3+ (con la mayor parte del 20% concentrada en sesiones cortas e intensas). Aquí el breakdown muestra 100% en Z6 y 0% en Z1–Z2; las advertencias lo confirman (Z1: 0% real vs 2000% objetivo, Z2: 0% vs 7000% objetivo, Z6: 100% real vs 300% objetivo). Eso es una violación flagrante del principio 80/20. Puntuación muy baja por ignorar la distribución de zonas requerida."
- Apropiado: **3/10** — "No es apropiado para este atleta/triatleta en microciclo de REC: eliminar completamente sesiones de baja intensidad (Z1–Z2) es peligroso para recuperación y mantenimiento aeróbico. Para un triatleta con niveles natación/ciclismo 8 y carrera 6, esperaría conservar 1–3 sesiones de bajo esfuerzo en cada disciplina o al menos cubrir las tres disciplinas con trabajo aeróbico ligero; aquí falta por completo la carrera y todo es Z6. Las sesiones Z6 en semana de descarga (TSS total 114) son excesivas e inconsistentes con la fase REC. Además el aviso current_ctl=0 sugiere que la dosis relativa puede ser errónea para el nivel real del atleta."
- Rationale: **3/10** — "La justificación incluida existe pero es engañosa y poco específica: dice "mantengo 2 sesiones de calidad... y manteniendo la polarización" pero no explica por qué esas sesiones son exclusívamente Z6 ni cómo 114 TSS en esas zonas cumple 80/20. No hay detalle sobre porcentajes objetivo por zona, ni reglas concretas aplicadas para una semana de descarga (por ejemplo: reducción % volumen respecto a la semana previa, límite de sesiones Z6, inclusión de sesiones Z1/Z2). Además la nota sobre separación ≥48h es útil, pero la explicación falla en justificar la ausencia de sesiones de base aeróbica."
- **Overall: 3/10**
- Punto fuerte: Mantiene coherencia básica en TSS total (50+64=114) y separación temporal entre sesiones (≥48 h). El pipeline detectó y reportó problemas (warnings), lo que facilita correcciones.
- Punto débil: Ignora la distribución de zonas del 80/20 polarizado: programa exclusivamente Z6 y elimina completamente Z1–Z2 y la carrera; la "racionalización" no coincide con los workouts asignados, lo que puede perjudicar recuperación y adaptación.
- **Qué pulir**: Cambiar la lógica del orquestador/prompt de forma explícita para que: 1) cuando la metodología = polarized_80_20 y la fase = REC, forzar una distribución de zonas objetivo (ej. 80±5% Z1–Z2, 15±5% Z3–Z5, ≤5% Z6–Z7) y comprobar incumplimientos antes de aceptar la propuesta; 2) añadir una regla que limite el % de TSS en Z6 por microciclo a ≤20% (o ≤5% en semanas de descarga) y que convierta sesiones demasiado intensas en versiones de baja intensidad (Z2) o en series más cortas/menos repetidas; 3) requerir cobertura mínima de disciplinas para triatlón (al menos 1 sesión aeróbica por disciplina por microciclo a baja intensidad salvo contraindicación explícita); 4) si CTL desconocido (current_ctl=0), usar un valor por defecto conservador basado en los niveles del atleta o pedir confirmación, evitando calcular rampas desde 0; 5) validar que la racional (texto) refleje exactamente la distribución de zonas y TSS (rechazar propuestas donde la narrativa afirma polarización pero la distribución real no la cumple). Implementar estos cambios en el prompt/orquestador reducirá errores como el 100% Z6 en una semana de recuperación.

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 86.0s | **Tokens**: 2916in / 3796out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "e8b7bae5-b86e-4eac-b931-7deb8266bc50",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "e8b7bae5-b86e-4eac-b931-7deb8266bc50",
  "proposal_id": null,
  "assignments": [
    {
      "id": "869c8d6a-a3a7-4de2-af66-2cfcd1de0836",
      "scheduled_date": "2026-09-18",
      "workout_id": 417,
      "planned_tss": 45,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "70963734-2d76-4075-891b-01ad3808a357",
      "scheduled_date": "2026-09-19",
      "workout_id": 474,
      "planned_tss": 45,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "fd63db42-b0e9-480e-8828-47b67b8f86ad",
      "scheduled_date": "2026-09-19",
      "workout_id": 449,
      "planned_tss": 45,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "ddc854ce-f6f4-490c-94e8-e995995fca1c",
      "scheduled_date": "2026-09-20",
      "workout_id": 1167,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    },
    {
      "id": "5f
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-09-19, 2026-09-23, 2026-09-24]`

**Judge**:
- Coherencia: **3/10** — "El plan tiene incoherencias claras: la 'rationale' afirma mayoría de nados en variante fácil (Z1) y un total de 495 TSS, pero las asignaciones muestran 0 sesiones en Z1/Z2, abundantes Z6–Z8 y un total real de 540 TSS. Hay fechas duplicadas detectadas (2026-09-19, 2026-09-23, 2026-09-24) y varias jornadas con dos sesiones de intensidad alta el mismo día (warnings para 23 y 24/09). La progresión también reporta ramp_rate elevado (11 TSS/día/sem) partiendo de current_ctl=0, otro indicador de inconsistencia."
- Metodología: **2/10** — "No respeta 80/20 polarizado: los avisos de zone_distribution muestran Z1=0% y Z2=0% (objetivo muy alto) mientras Z6–Z8 concentran ~100% del plan. Un plan polarizado debería tener ≈80% TSS en Z1–Z2 y ≤20% en Z3+. Aquí la distribución está invertida y además hay exceso de sesiones Z6–Z8 (Z8 incluso con objetivo 0%)."
- Apropiado: **3/10** — "El atleta es triatleta con nivel natación/ciclismo 8 y carrera 6. El microciclo propuesto está sobrecargado en natación y con demasiado trabajo muy intenso (varias Z7–Z8 en natación), lo que no cuadra con la necesidad de preservar piernas para ciclismo/carrera y con la metodología polarizada. Además, la semana suma 540 TSS (no 495), lo que, junto al ramp_rate alto y duplicados de fecha, puede ser imposible/arriesgado para el nivel indicado."
- Rationale: **2/10** — "La justificación es genérica y contradictoria: dice 'mayoría de sesiones de nado en variante fácil (Z1)' pero el plan no tiene Z1; afirma 'máximo 3 sesiones de alta intensidad' pero se programan múltiples sesiones Z6–Z8 y dobles intensas el mismo día. No explica por qué se prioriza la natación en cantidad frente a ciclismo/carrera ni muestra cálculos (por ejemplo, reparto TSS por disciplina, % en Z1–Z2)."
- **Overall: 2.5/10**
- Punto fuerte: El pipeline detectó varias comprobaciones (catalog_match, event_proximity, warnings) y algunas sesiones de calidad en ciclismo (dos Z6) que podrían ser útiles si se reequilibran correctamente.
- Punto débil: Distribución de zonas totalmente incoherente con 80/20 polarizado, múltiples duplicados de fecha y discrepancia entre rationale y datos (TSS y zonas).
- **Qué pulir**: 1) En el prompt/orquestador: imponer una regla fuerte para 'polarized_80_20' que obligue ≥75–85% TSS en Z1–Z2 y ≤25% en Z3+ (con tolerancia explícita). 2) Añadir validación que compare la 'rationale' textual con los datos calculados (suma TSS, % por zona) y rechace propuestas que discrepen >5%. 3) Bloquear duplicados de fecha (no permitir más de una sesión por disciplina en la misma fecha sin intención explícita) y prohibir >1 sesión Z4+ en 48–72 h (cross-discipline incluido). 4) Forzar límite máximo de sesiones de alta intensidad por microciclo (p. ej. 2–3 totales) y asegurar al menos 2–3 sesiones de Z1–Z2 por disciplina/semana para cumplir polarizado. 5) Requerir input de CTL/últimas 4 semanas; si CTL desconocido, pedir un baseline o reducir TSS objetivo y rampa. 6) Añadir chequeos que verifiquen que la suma de planned_tss coincide con el total declarado en rationale y que los % por zona aparecen en el informe.

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 75.8s | **Tokens**: 2899in / 3494out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "ea85487a-4314-41a4-af94-8f717fb2c35f",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "ea85487a-4314-41a4-af94-8f717fb2c35f",
  "proposal_id": null,
  "assignments": [
    {
      "id": "0c8ff8ed-190c-4e90-9195-74ed31e37dc4",
      "scheduled_date": "2026-10-02",
      "workout_id": 440,
      "planned_tss": 40,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "9654576f-c4af-4665-b9aa-dcf35386b044",
      "scheduled_date": "2026-10-03",
      "workout_id": 465,
      "planned_tss": 40,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "5c48762f-7829-44a3-bcde-c42f8d52cebe",
      "scheduled_date": "2026-10-03",
      "workout_id": 1160,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    },
    {
      "id": "21c3f2c5-fb66-4441-871c-c0796096e009",
      "scheduled_date": "2026-10-04",
      "workout_id": 449,
      "planned_tss": 48,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "d6
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-10-03]`

**Judge**:
- Coherencia: **3/10** — "El plan suma TSS = 340 (40+40+64+48+52+48+48) y el número de sesiones (7) está dentro del rango esperado, pero es internamente inconsistente: casi todas las sesiones de natación están etiquetadas Z7 (02/10, 03/10, 04/10, 07/10, 08/10) mientras que la justificación menciona variantes fáciles ('200 Z1'). Además hay fechas duplicadas (2026-10-03) con dos sesiones de alta intensidad el mismo día (natación Z7 y bici Z6). La secuenciación de intensidades y la etiqueta de zonas no concuerdan con la lógica declarada en el rationale."
- Metodología: **2/10** — "La metodología 80/20 polarizada queda claramente incumplida: las advertencias muestran 0% en Z1/Z2/Z3 y elevados desvíos en Z4–Z6. El plan concentra la mayoría del tiempo en Z7/Z6 (sesiones repetidas de alta intensidad) en vez de ~80% en zonas bajas. No hay distribución clara de sesiones fáciles vs. duras que cumpla 80/20."
- Apropiado: **3/10** — "Para un triatleta con niveles natación 8, ciclismo 8, carrera 6 el plan está demasiado centrado en natación (5/7 sesiones) y desequilibrado en volumen por disciplina. Además hay riesgo práctico: doble alta intensidad el 03/10 (bici Z6 + natación Z7) y múltiples Z7 consecutivas que no son realistas ni seguros. El CTL=0 indicado sugiere que la progresión partió de 0, lo que puede hacer la carga no representativa del nivel real del atleta."
- Rationale: **2/10** — "La explicación afirma respetar 80/20 y usar natación fácil como recuperación, pero esto contradice los zone_code asignados (Z7 en la natación). La justificación es genérica y contiene afirmaciones erróneas (p.ej. 'solo dos sesiones de calidad' cuando múltiples sesiones están marcadas Z6/Z7). Falta evidencia específica sobre por qué la distribución por disciplina y TSS fueron elegidas."
- **Overall: 3/10**
- Punto fuerte: TSS total razonable para una semana de carga (340) y número de sesiones entre 5–9; además las dos sesiones de mayor calidad (bici 03/10 y carrera 06/10) quedan separadas por ≥48 h, lo que es correcto en principio.
- Punto débil: Fuerte incoherencia entre la metodología declarada (80/20) y la realidad del plan: exceso de sesiones de alta intensidad (Z6–Z7), natación sobrerreprentada y etiquetado de zonas contradictorio con el rationale; además existe una duplicación de fecha con doble sesión intensa el mismo día.
- **Qué pulir**: Modificar el prompt / lógica del orquestador para: 1) imponer explícitamente la distribución 80/20 cuantificada (ej. ≥75–85% TSS en Z1–Z2 y ≤25% en Z3+ por microciclo) y validar la salida contra ella; 2) mapear plantillas de workout a zone_code coherentes (evitar que una 'opción 200 Z1' salga etiquetada Z7); 3) limitar a 1–2 sesiones Z6/Z7 por semana y garantizar ≥48 h entre sesiones de alta intensidad, prohibiendo dos sesiones Z4+ el mismo día; 4) equilibrar volumen entre disciplinas según niveles del atleta (por ejemplo 30–40% bici, 25–35% natación, 25–35% carrera para triatlón, ajustable por fortalezas); 5) detectar y bloquear fechas duplicadas; 6) considerar CTL/ATL de entrada (si no hay dato, pedir estimado) para calcular ramp rates realistas y evitar ramp > ~10–15% por semana; 7) añadir una validación post-propuesta que compruebe coherencia entre rationale textual y las zonas/tipos asignados, y que devuelva mensajes claros de ajuste si hay contradicción.

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 79.4s | **Tokens**: 2899in / 3484out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "f7b31ea2-92d0-463f-b94d-a581ecfc4c7d",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "f7b31ea2-92d0-463f-b94d-a581ecfc4c7d",
  "proposal_id": null,
  "assignments": [
    {
      "id": "2c9a93d1-ac41-4c66-b712-5fbddfd09e7c",
      "scheduled_date": "2026-10-16",
      "workout_id": 417,
      "planned_tss": 45,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "c4bf6aca-ce9e-4fb2-af14-985752d4e94f",
      "scheduled_date": "2026-10-17",
      "workout_id": 1160,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    },
    {
      "id": "c62da67e-1478-406f-b8e1-2b9a09735c91",
      "scheduled_date": "2026-10-17",
      "workout_id": 474,
      "planned_tss": 45,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "9509dc9c-ad1d-45c1-86df-77a26a7a9b17",
      "scheduled_date": "2026-10-18",
      "workout_id": 449,
      "planned_tss": 45,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "c8
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-10-17, 2026-10-20]`

**Judge**:
- Coherencia: **3/10** — "El plan es internamente inconsistente: hay duplicado de fechas (2026-10-17 y 2026-10-20) y varios días con dos sesiones de alta intensidad el mismo día (p. ej. 17/10: ciclismo Z6 TSS64 + natación Z8 TSS45; 20/10: carrera Z7 TSS52 + natación Z7 TSS45). Además la secuencia de natación es 7 sesiones consecutivas (16→22/10), la mayoría en Z7–Z8, lo que es poco realista y tiene alto riesgo de acumulación de fatiga. TSS total de la microciclo = 431 TSS (media ≈61.6 TSS/día), que con current_ctl=0 y ramp indicadas es una progresión agresiva. Estas incoherencias bajan mucho la puntuación."
- Metodología: **2/10** — "Se declara 80/20 polarizada pero la distribución real falla totalmente: warnings muestran Z1:0%, Z2:0%, Z6:11%, Z7:67%, Z8:22%. Es prácticamente todo trabajo de alta intensidad. La metodología polarizada exige ~80% Z1–Z2 (por tiempo/TSS) y ~20% Z3+, aquí ocurre lo opuesto. También se ignoran límites prácticos (máx sesiones Z4+ por semana/día)."
- Apropiado: **2/10** — "No encaja con el atleta: aunque Miguel tiene natación/ciclismo 8 y carrera 6, el plan sobrecarga la natación con alta intensidad diaria y somete al corredor a un día con doble Z7 el 20/10. Riesgo de lesión/overreaching alto. El volumen y la intensidad no se adaptan al supuesto principio de progresión segura (ramp_rate warnings: 9.6 TSS/día/sem y current_ctl=0). Además las duplicidades de fecha pueden causar conflictos operativos."
- Rationale: **3/10** — "La justificación dada es genérica y contradictoria con el contenido: afirma 'sesiones fáciles de natación' y 'solo dos sesiones de alta intensidad', cuando el plan tiene 7 sesiones de natación, muchas en Z7–Z8, y múltiples sesiones Z4+ (varias Z7/Z8). No explica elección de TSS totales (431) ni la razón de duplicar sesiones el mismo día. Falta detalle cuantitativo (porcentaje TSS por zona, límites por día/semana, criterios de recuperación)."
- **Overall: 3/10**
- Punto fuerte: El pipeline detectó y reportó varios issues útiles (warnings detalladas, calidad por ejes y detección de duplicados) y algunos workouts coinciden con catálogo (catalog_match 100%).
- Punto débil: La ejecución práctica del plan contradice la metodología declarada (80/20) y produce secuencias de alto riesgo (doble intensidad el mismo día, 7 sesiones de natación consecutivas en zonas altas).
- **Qué pulir**: Cambiar la lógica del orquestador y prompt para imponer restricciones hard/soft antes de generar la microciclo: 1) Validación previa que evite duplicar fechas por athlete (rechazar o reubicar sesiones si fecha ya tiene >1 sesión planificada). 2) Forzar distribución de zonas coherente con metodología: para polarized_80_20 exigir >=75% TSS en Z1–Z2 y <=25% TSS en Z3+ (o configurable), y rechazar propuestas que no cumplan. 3) Límite por día: máximo 1 sesión Z4+ por día y máximo 2 sesiones Z4+ separadas >=48h; si se proponen 2 sesiones en el mismo día, exigir que al menos una sea Z1–Z2. 4) Límite por disciplina: máximo 4 sesiones de natación/sem si no se especifica bloque intensivo; priorizar Z1–Z2 en la mayoría. 5) Incorporar current_ctl real (no asumir 0) en el cálculo de ramp_rate y caps de TSS; si current_ctl ausente, usar heurística conservadora. 6) Hacer que la sección de 'rationale' sea derivada automáticamente de las métricas claves (porcentaje TSS por zona, TSS total, sesiones Z4+ por semana/día, duplicados) para evitar contradicciones manuales. 7) Añadir regla para evitar secuencias de >2 días consecutivos de sesiones Z6+ sin recuperación activa en Z1. Con esos cambios el orquestador generará microciclos coherentes con 80/20 y operativamente ejecutables.

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 37.8s | **Tokens**: 461in / 460out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "6544ad63-f19f-4ea7-846e-2e6cea8071a5",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "loading_pattern": "3+1"
}
```

**Output** (compacto):
```json
{
  "mode": "meso",
  "proposal_id": "34828825-9166-401a-8add-208c89f02810",
  "mesocycle_id": "6544ad63-f19f-4ea7-846e-2e6cea8071a5",
  "microcycle_ids": [],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "",
      "type": "CARGA",
      "target_tss": 386,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "",
      "type": "CARGA",
      "target_tss": 469,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "",
      "type": "IMPACTO",
      "target_tss": 551,
      "intensity_multiplier": 1
    },
    {
      "week_number": 4,
      "microcycle_id": "",
      "type": "REC",
      "target_tss": 276,
      "intensity_multiplier": 0.5
    }
  ],
  "rationale": "El patrón 3+1 es idóneo en fase general porque permite acumulación progresiva de carga y estímulo metabólico durante tres semanas seguido de una descarga para consolidar adaptaciones y prevenir fatiga acumulada. Las dos 
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**:
- Coherencia: **6/10** — "El plan es internamente consistente en cuanto a la progresión de cargas: semanas 1→2→3 suben (386 → 469 → 551) y la semana 4 es descarga (276). Los intensity_multipliers (0.7, 0.85, 1, 0.5) siguen la misma lógica. Sin embargo falta información sobre qué representan exactamente esos multiplicadores (¿% de volumen vs referencia semanal?), no hay microciclos ni sesiones detalladas y la media semanal resultante (~420 TSS) no se vincula explícitamente al CTL actual (65) ni a la fórmula usada para estimar evolución de CTL. Esto reduce la coherencia práctica del plan."
- Metodología: **3/10** — "La metodología declarada es 80/20 polarizada pero el output no muestra ninguna distribución por zonas ni porcentaje de TSS en Z1/Z2 vs Z3+. No hay sesiones ni bloques que respalden el 80/20 (por ejemplo sesiones largas en Z1-Z2 vs esfuerzos cortos intensos). Por tanto la metodología está, en la práctica, ignorada."
- Apropiado: **4/10** — "El patrón 3+1 es apropiado para fase general, pero los números específicos son problemáticos frente al contexto del atleta: CTL actual 65 implica un TSS semanal medio aproximado de 65*7 = 455 TSS; la semana objetivo de impacto 551 es un incremento notable y se produce solo una semana alta dentro del mesociclo, lo que probablemente no aumente el CTL de 65 a 75 de forma sostenida en 4 semanas. Tampoco hay adaptación al perfil del atleta (fortalezas en natación y ciclismo, debilidad en carrera), ni distribución de TSS por disciplina ni límites de incremento semanal (por ejemplo +10–15% máximo recomendado)."
- Rationale: **4/10** — "La justificación es genérica: explica por qué usar 3+1 (acumulación y descarga) pero no cuantifica cómo esto acercará al atleta a CTL=75, ni cómo se mantendrá la regla 80/20, ni cómo se repartirá la carga entre swim/bike/run según los niveles ({"natacion":8,"ciclismo":8,"carrera":6}). Tampoco justifica el porqué exactamente esos TSS (386/469/551/276) ni el origen de los multiplicadores."
- **Overall: 4.25/10**
- Punto fuerte: Estructura clara 3+1 con progresión de TSS (386 → 469 → 551 → 276) y la inclusión de multiplicadores de intensidad, lo que facilita ajustar cargas relativas.
- Punto débil: Ausencia total de distribución por zonas (80/20 polarizada) y falta de desglose por disciplina/microciclos; además no hay cálculo o proyección explícita de cómo la mesociclo llevará el CTL de 65 a 75.
- **Qué pulir**: Ajustar el orquestador/prompt para que el output incluya: 1) reparto semanal de TSS por zonas (80% Z1-Z2 vs 20% Z3+), con números absolutos y ejemplos de sesiones; 2) desglose por disciplina (natación/ciclismo/carrera) respetando los niveles del atleta y mostrando % del TSS semanal para cada deporte; 3) microciclos con sesiones claves, días de descanso y alternancia; 4) cálculo de proyección de CTL (fórmula y supuestos) que muestre si con ese mesociclo se alcanza CTL=75 o cuántas semanas se necesitan; 5) límites de aumento de carga (p.ej. no >10–15% semana a semana salvo justificación) y verificación de seguridad ante picos (551 TSS) — si se mantiene, explicar adaptación y mitigación del riesgo; 6) aclarar el significado de intensity_multiplier y la referencia usada (¿multiplicador sobre TSS objetivo base?), y retornar microcycle_ids vacíos o con plantillas reales. Con esos cambios el plan sería ejecutable y alineado con 80/20.

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 44.8s | **Tokens**: 545in / 519out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "3eccc4cd-3aea-4f02-bc1b-ac964ba57260",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 70,
  "ctl_objetivo": 85,
  "loading_pattern": "4+1"
}
```

**Output** (compacto):
```json
{
  "mode": "meso",
  "proposal_id": "b79acae3-e1b9-46e7-9476-125e55dcc9e1",
  "mesocycle_id": "3eccc4cd-3aea-4f02-bc1b-ac964ba57260",
  "microcycle_ids": [],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "",
      "type": "CARGA",
      "target_tss": 437,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 4,
      "microcycle_id": "",
      "type": "IMPACTO",
      "target_tss": 625,
      "intensity_multiplier": 1
    },
    {
      "week_number": 5,
      "microcycle_id": "",
      "type": "REC",
      "target_tss": 312,
      "intensity_multiplier": 0.5
    },
    {
      "week_number": 6,
      "microcycle_id": "",
      "type": "CARGA",
      "target
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**:
- Coherencia: **4/10** — "La estructura básica del bloque 4+1 está presente (semanas de carga crecientes, semana de impacto y recuperación), y se entregan TSS semana a semana. Sin embargo hay inconsistencias importantes: el racional afirma un 'promedio semanal de 624.75 TSS' cuando la suma de las 8 semanas (437+531+531+625+312+437+531+531 = 3935) da un promedio real de 491.875 TSS/semana. Además faltan microcycle_ids (vacíos) y el segundo bloque (semanas 6-8) no incluye la semana de IMPACTO ni la de RECUPERACIÓN completa para repetir el patrón 4+1, lo que rompe la repetición anunciada. El campo intensity_multiplier no se explica cómo se aplica para obtener el TSS objetivo. Estos errores impiden confiar plenamente en la coherencia del plan."
- Metodología: **3/10** — "La metodología declarada es 80/20 polarizada, pero el output no incluye ninguna distribución de zonas (Z1/Z2 vs Z3+) ni split por disciplina (natación/bici/carrera). Sin información de zonas no se puede verificar si ~80% del TSS es de baja intensidad. Las semanas con intensity_multiplier 0.85 y 1.0 sugieren mayor intensidad, pero sin desglose no hay evidencia de cumplimiento del 80/20. Por tanto la metodología queda ignorada en la práctica."
- Apropiado: **4/10** — "El atleta tiene CTL actual 70 y objetivo 85; el plan propone semanas con TSS altos (p. ej. 625 en semana 4) y una media real ~492 TSS/semana: sin proyección de CTL ni distribución por disciplinas es imposible verificar seguridad y realismo. Además el atleta es más débil en carrera (nivel 6) y no hay ajuste para priorizar sesiones de carrera progresivas ni manejo del riesgo de lesión. La progresión de carga es lógica a nivel macro, pero la magnitud, la falta de zonificación y la ausencia de microciclos hacen que la adecuación al deportista y al objetivo final sea discutible."
- Rationale: **3/10** — "El razonamiento entregado es genérico y contiene un error numérico importante (promedio semanal mal calculado). Explica la intención del patrón 4+1 pero no justifica por qué los TSS semanales escogidos (437/531/625...) son apropiados para subir CTL de 70 a 85, ni cómo se preserva el 80/20. Falta explicación sobre reparto por disciplinas, intensidad concreta de la semana de impacto, y criterios para elegir multipliers (0.7/0.85/1/0.5)."
- **Overall: 4/10**
- Punto fuerte: Implementación clara del patrón 4+1 con un pico (IMPACTO) seguido de una semana de recuperación; se proporcionan TSS objetivos por semana y multiplicadores de intensidad que permiten escalar carga.
- Punto débil: Errores de cálculo (promedio equivocado), ausencia de microciclos y, sobre todo, falta total de distribución por zonas y por disciplina, lo que rompe la metodología 80/20 y evita evaluar seguridad y efectividad.
- **Qué pulir**: Cambiar la lógica del orquestador y el prompt para exigir: 1) cálculo automático y verificado de suma/avg/CTL proyectado (usar modelo CTL con constante 42 días) y ajuste iterativo de TSS hasta alcanzar CTL objetivo; 2) inclusión obligatoria de microcycle_ids y de la microestructura de cada semana (sesiones diarias o al menos reparto por deporte y por zona); 3) output explícito de distribución zonal semanal (TSS Z1-2 vs Z3+) que cumpla la regla 80/20 ± tolerancia; 4) mapping claro de intensity_multiplier a zonas y ejemplos (p.ej. 0.7 → 90% Z1-2, 10% Z3; 1.0 → mayor proporción de Z3/Z4 según objetivo de impacto); 5) validar que los bloques 4+1 se repiten completos (impacto + recuperación) o documentar por qué no; 6) comprobar coherencia numérica del rationale (promedios y medias) y exigir explicación de por qué los TSS elegidos son adecuados para la entrada (CTL 70, niveles de natación/ciclismo/carrera). Implementando estas reglas en el prompt/orquestador se evitarían errores numéricos y se garantizaría cumplimiento del 80/20 y la adecuación al atleta.

---

### S8 — Meso 3 semanas 2+1 — ciclo corto edge case

**Tags**: meso, 3-semanas, 2+1, edge
**Modo**: meso | **Latencia**: 41.9s | **Tokens**: 440in / 956out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "8dcdce66-c0b1-470c-975c-e5d9cf4c89a3",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "loading_pattern": "2+1"
}
```

**Output** (compacto):
```json
{
  "mode": "meso",
  "proposal_id": "5474c8de-7b1a-4a06-8b35-fc999192e034",
  "mesocycle_id": "8dcdce66-c0b1-470c-975c-e5d9cf4c89a3",
  "microcycle_ids": [],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "",
      "type": "CARGA",
      "target_tss": 334,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "",
      "type": "IMPACTO",
      "target_tss": 478,
      "intensity_multiplier": 1
    },
    {
      "week_number": 3,
      "microcycle_id": "",
      "type": "REC",
      "target_tss": 239,
      "intensity_multiplier": 0.5
    }
  ],
  "rationale": "El patrón 2+1 en fase general permite acumular estímulo y volumen durante dos semanas consecutivas (CARGA + IMPACTO) para favorecer adaptaciones metabólicas y neuromusculares, seguido de una semana de REC para consolidar y reducir fatiga. Al combinar un pico de IMPACTO (478 TSS) con una CARGA moderada (334 TSS) y una REC baja (239 TSS), se controla el estrés acumul
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**:
- Coherencia: **6/10** — "El plan tiene una estructura 2+1 clara (334 → 478 → 239 TSS) y los multiplicadores (0.7 / 1 / 0.5) siguen la lógica de aumentar-fallar-recuperar, pero faltan detalles críticos: los microcycle_ids están vacíos, no hay calendarización (fechas) ni desglose por disciplina o sesiones, y no se define exactamente a qué se aplica el intensity_multiplier. La relación entre estos TSS y cómo se traducen en sesiones reales (nº de sesiones/día, duración por deporte) no está especificada, lo que dificulta ejecución práctica."
- Metodología: **3/10** — "Se declara 80/20 (polarizada) pero no hay ninguna evidencia de distribución por zonas ni comprobación del 80/20 en cada semana. No hay desglose de TSS en Z1/Z2 vs Z3+ (o Z4+), ni ejemplos de sesiones de baja vs alta intensidad. Sin esa comprobación la metodología declarada queda ignorada."
- Apropiado: **5/10** — "Los volúmenes semanales (≈334/478/239 TSS) son plausibles para un atleta con CTL 60 que busca subir a 65, y el patrón 2+1 es razonable. No obstante: 1) no se muestra proyección de CTL (imposible verificar si +5 en 3 semanas es realista); 2) no hay ajuste por perfil del atleta (natación 8, ciclismo 8, carrera 6) — debería priorizarse mejora en carrera; 3) la semana de 'REC' con 239 TSS es solo 50% de la semana de impacto (aceptable) pero quizá aún alta para una recuperación efectiva si la semana de impacto contiene mucho trabajo de alta intensidad."
- Rationale: **4/10** — "La explicación es correcta a alto nivel (2 semanas de estímulo + 1 de recuperación) pero demasiado genérica. No aborda por qué los TSS han sido fijados en esos valores concretos, no conecta el 80/20 polarizado con la distribución semanal, ni justifica cómo esto atiende la debilidad relativa en carrera. Tampoco incluye métricas predictivas (p. ej. proyección CTL/ATL/Fitness) ni reglas de seguridad (máximo aumento de carga aguda relativa)."
- **Overall: 5/10**
- Punto fuerte: Estructura macro clara y coherente con el patrón 2+1: progresión CARGA → IMPACTO → REC con TSS diferenciados y multiplicadores consistentes (0.7/1/0.5).
- Punto débil: Falta desagregación por zonas y disciplinas, lo que incumple la metodología 80/20; además faltan microciclos, sesiones concretas y simulación de CTL que permitan validar si el objetivo (+5 CTL) es alcanzable y seguro.
- **Qué pulir**: Cambiar el prompt/orquestador para exigir: 1) desglose por disciplina (natación/ciclismo/carrera) y por zona de intensidad (Z1/Z2 vs Z3+) para cada semana, con comprobación automática del 80/20; 2) definición clara de 'intensity_multiplier' (p. ej. multiplicador sobre TSS objetivo base o sobre duración); 3) generación de microcycle_ids y calendario (fechas) y ejemplo mínimo de sesiones por semana (n° sesiones por deporte + duración aproximada); 4) simulación de CTL/ATL/Fitness (modelo 42 días) que proyecte si CTL 60 → 65 en X semanas es plausible y que alerte si la subida es demasiado rápida; 5) reglas de seguridad (máximo aumento sem. de TSS o de carga aguda) y recomendación de % de reducción para semana REC (sugerir 40–60% de la semana pico); 6) asignación de prioridad por debilidades del atleta (aumentar % de TSS orientado a carrera dado su nivel 6) y comprobar reparto disciplina/entrenamiento coherente con triatlón.

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 54.0s | **Tokens**: 1347in / 1756out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S9-Ironman-24w",
  "start_date": "2026-08-07",
  "end_date": "2027-01-22",
  "ctl_actual": 65,
  "ctl_objetivo": 90,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000000901",
      "event_date": "2027-01-15",
      "priority": "A",
      "distance": "ironman"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "6c002030-b21d-4d50-9083-6ebc1e52e604"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "a2bccbac-408d-4b08-bebc-640ec2a4d875",
  "periodization_id": "6c002030-b21d-4d50-9083-6ebc1e52e604",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2026-08-10",
      "end_date": "2026-10-18",
      "duration_weeks": 10,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2026-10-19",
      "end_date": "2026-12-13",
      "duration_weeks": 8,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2026-12-14",
      "end_date": "2027-01-10",
      "duration_weeks": 4,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-01-11",
      "end_date": "2027-01-24",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 95,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 78,
    "zone_distribution": 0,
    "eve
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **5/10** — "La macroestructura es lógica: 24 semanas distribuidas en base (10w), build (8w), peak (4w) y taper (2w) que corresponde al horizonte hasta el Ironman. Los patrones 4+1 → 3+1 → 2+1 son coherentes con progresión de carga. Sin embargo hay inconsistencias prácticas importantes: el taper (2027-01-11 → 2027-01-24) incluye la fecha del evento (2027-01-15) y termina después del día de la carrera, lo cual es incorrecto; además múltiples avisos muestran picos y deloads faltantes (p. ej. semanas 14, 15, 19, 20, 24 con desvíos y deloads ausentes) que rompen la coherencia de la progresión de carga. También hay una pequeña desalineación entre start_date del pipeline (2026-08-07) y la primera semana propuesta (2026-08-10)."
- Metodología: **2/10** — "El plan declara 80/20 polarizado, pero la evaluación indica 'zone_distribution: 0' y la advertencia explícita 'Ninguna sesión tiene zona identificable', lo que impide verificar cualquier cumplimiento del 80/20. Por tanto la metodología declarada no se puede confirmar ni aplicar. Adicionalmente, los múltiples 'catalog_match: critical' (bloques fuera del catálogo para prácticamente todas las semanas: block_id 100,200,...,203) indican que las unidades de entrenamiento no están validadas ni estandarizadas, lo que vulnera la implementación práctica del enfoque polarizado."
- Apropiado: **4/10** — "La duración total (24 semanas) y el objetivo de subir CTL de 65→90 son plausibles para un Ironman A. Las fases y patrones permiten adaptaciones aeróbicas y especificidad. No obstante, la ausencia de zonas y de bloques válidos hace el plan no ejecutable; los avisos muestran semanas con picos inesperados y deloads faltantes que pueden sobrecargar al atleta. Además no hay evidencia de ajuste por perfil: el atleta tiene natación y ciclismo 8 y carrera 6, pero no se especifican medidas para priorizar trabajo de carrera progresivo ni distribución disciplinar (volumen por deporte), lo que reduce la adecuación."
- Rationale: **3/10** — "La justificación incluida es genérica: menciona base larga, patrones 4+1 y compatibilidad con 80/20, pero no aporta cifras ni decisiones concretas (p. ej. TSS objetivo semanal y su progresión, % de volumen por zona y por disciplina, puntos clave de trabajo específico, marcadores de éxito ni plan para remediar desviaciones señaladas). Además el rationale afirma cumplimiento de 80/20 mientras el análisis muestra ausencia de zonas, lo que contradice y debilita la justificación."
- **Overall: 3.5/10**
- Punto fuerte: Estructura macro clara y realista en duración (24 semanas) y fases (base/build/peak/taper) con patrones de carga progresivos (4+1, 3+1, 2+1) y un objetivo CTL ambicioso pero alcanzable (65→90).
- Punto débil: Falta total de información de zonas e identificación de sesiones (zone_distribution=0) y numerosos bloques referenciados que no existen en el catálogo (múltiples 'catalog_match: critical'), lo que hace el plan inejecutable y contradice la metodología 80/20.
- **Qué pulir**: Cambios concretos en el prompt / lógica del orquestador para mejorar esta salida:

1) Validación obligatoria de zonas: exigir que cada sesión tenga zona/intensidad (Z1-Z5 o equivalentes) antes de aceptar la propuesta; si faltan, rechazar la propuesta y pedir reasignación. Incluir plantilla obligatoria de distribución 80/20 por semana (porcentaje y minutos/TSS en Z1-Z2 vs Z3+).

2) Forzar mapeo a catálogo: antes de escribir la propuesta, validar que todos los block_id referenciados existan en el catálogo; si no, reemplazar por bloques equivalentes o marcar error crítico y no publicar la propuesta. Añadir lógica de fallback que genere bloques estándar si faltan en catálogo.

3) Taper vs fecha de evento: imponer regla que el taper termine en la fecha del evento (o el día anterior) y no lo incluya después del evento. Ajustar la generación de fechas para que la última semana de taper finalice el día del Ironman (2027-01-15) y que el periodo post-evento sea separado (recovery).

4) Deloads y ramp-rate: integrar reglas explícitas de ramp rate y deloads según el loading_pattern (p. ej. 4+1 → asegurarse de que la semana 5 sea deload con TSS objetivo ~50% de la media de las 4 semanas previas). Rechazar o marcar como alto riesgo propuestas que no cumplan estas comprobaciones (semanas 14,15,19,20,24 muestran problemas).

5) Proyecciones numéricas y por disciplina: requerir tabla de TSS/horas por semana y por disciplina (natación, ciclismo, carrera) y proyección de CTL/TSB semanal hasta la fecha objetivo. Esto permitirá verificar que 65→90 es alcanzable con el ramp rate definido y ajustar la carga de carrera (nivel 6) para proteger progressión de la carrera.

6) Rationale ampliado: pedir justificación basada en datos (p. ej. semana X = TSS Y para lograr +Z CTL en N semanas; distribución 80/20 = X minutos en Z1/Z2, Y minutos en Z3+; sesiones clave por disciplina). Requerir mención de mitigaciones ante warnings detectados.

7) Control de calidad estricto: si quality_breakdown muestra zone_distribution == 0 o catalog_match con críticos, bajar automáticamente la quality_score y bloquear la propuesta hasta correcciones.

Implementando estas reglas en el orquestador/prompt se evitarían propuestas no ejecutables (falta de zonas, bloques no existentes) y se mejoraría la trazabilidad y justificación del plan.

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 59.9s | **Tokens**: 1077in / 1450out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S10-703-12w",
  "start_date": "2027-02-16",
  "end_date": "2027-05-11",
  "ctl_actual": 75,
  "ctl_objetivo": 88,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001001",
      "event_date": "2027-05-04",
      "priority": "A",
      "distance": "70.3"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "b65b3b7e-b0a1-4fdc-abea-35b3063b2a73"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "ce135600-692e-43c1-a43f-9f7594de7f32",
  "periodization_id": "b65b3b7e-b0a1-4fdc-abea-35b3063b2a73",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2027-02-22",
      "end_date": "2027-03-28",
      "duration_weeks": 5,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2027-03-29",
      "end_date": "2027-04-18",
      "duration_weeks": 3,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2027-04-19",
      "end_date": "2027-05-02",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-05-03",
      "end_date": "2027-05-16",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 96,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 80,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **4/10** — "Hay incoherencias prácticas importantes: las mesociclos propuestos comienzan el 2027-02-22 aunque el período solicitado arranca 2027-02-16 (pérdida de 6 días), y el taper termina el 2027-05-16 cuando el evento principal es el 2027-05-04 (taper debería culminar en la fecha de la carrera). Además hay múltiples warnings de desviación de carga (semanas 8, 9, 10, 12) y errores críticos de catalog_match para todos los bloques asignados, lo que impide ejecutar el plan. La ausencia de sesiones con zonas identificables (warning de zone_distribution) también rompe la trazabilidad de la carga. En conjunto, la progresión existe a nivel macro pero los errores de fechas, catálogo y ausencia de zonificación la hacen poco coherente y ejecutable."
- Metodología: **2/10** — "El plan declara 80/20 polarizado pero no hay sesiones con zonas identificables (quality_breakdown.zone_distribution = 0 y warning: "Ninguna sesión tiene zona identificable; no se puede evaluar distribución"). Sin zonificación no se puede comprobar cumplimiento del 80/20; además hay warnings de picos y deloads faltantes (semana 9 y 10) que contradicen un progreso polarizado y controlado. Por tanto la metodología está, en el mejor de los casos, sólo declarativa y no aplicada ni verificable."
- Apropiado: **4/10** — "La estructura macro (base 5w, build 3w, peak 2w, taper 2w) es razonable para un 70.3 dado el CTL actual de 75 y objetivo 88, y respeta la prioridad A del evento. Sin embargo: el mesociclo de base empieza tarde respecto al periodo, el pico/taper está demasiado cercano al evento (taper finaliza después del evento) y el bloque de build/peak es bastante corto para aumentar CTL +13 en ~10–11 semanas útiles. Los warnings sobre falta de deload (Semana 10) y picos inesperados también sugieren riesgo de sobrecarga para un atleta con carrera más débil (carrera nivel 6). Además, la falta de bloques válidos (catalog_match crítico) impide traducir la propuesta a sesiones concretas adaptadas a sus niveles (natación/ciclismo fuertes, carrera más débil)."
- Rationale: **3/10** — "La justificación incluida es genérica: habla de priorizar base aeróbica y un pico corto para afinar carrera, pero no aporta números concretos (TSS semanales, progresión de CTL semana a semana, % de tiempo en Z1/Z2 vs Z3+), ni explica decisiones detectadas en los warnings (por qué hay un pico en la semana 9 o por qué falta deload en la semana 10). Además no aborda la incompatibilidad de fechas ni los errores de catálogo. Falta detalle operativo útil para un coach."
- **Overall: 3/10**
- Punto fuerte: La arquitectura macro (bloques: base → build → peak → taper) y la intención de priorizar una base aeróbica para un 70.3 son coherentes con una metodología polarizada y con el objetivo de subir CTL de 75 a 88.
- Punto débil: Fallas de ejecución: mesociclos con fechas que no encajan con el periodo solicitado, taper que termina después de la carrera, ausencia de zonificación en sesiones (imposibilita 80/20) y errores críticos en la asignación de bloques al catálogo — el plan no es ejecutable tal como está.
- **Qué pulir**: Cambiar la lógica del orquestador / prompt para exigir validaciones concretas y salidas obligatorias: 1) Forzar que el conjunto de mesociclos cubra exactamente (o comience no después) del start_date y termine en o antes del end_date; exigir que la fase de taper termine en event_date si hay un evento prioritario. 2) Exigir lista de sesiones con zonificación por sesión (Z1,Z2,Z3,Z4...) y un resumen semanal TSS + % del TSS en Z1-2 vs Z3+ para poder evaluar 80/20. 3) Requerir que todos los block_id referenciados existan en el catálogo (o devolver error y sugerir blocks alternativos) antes de aceptar la propuesta; no generar proposals con catalog_match crítico. 4) Solicitar progresión de CTL/TSS esperada por semana (tabla) y reglas de ramp rate máximas (por ejemplo +8–10% CTL por 2 semanas) para evitar picos; marcar deloads programados explícitamente (1 semana de descarga cada 3–4 de carga según patrón). 5) Incluir comprobaciones automáticas que produzcan warnings accionables traducidos en cambios (p.ej. si taper_end > event_date => ajustar taper automáticamente). 6) Pedir una racionalización numérica: objetivo de CTL intermedio por mesociclo y cómo se alcanzará (TSS medio semanal). Implementando estas restricciones en el prompt/orquestador se evitarían las principales fallas detectadas en este caso.

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 65.1s | **Tokens**: 977in / 2115out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S11-10k-8w",
  "start_date": "2027-09-04",
  "end_date": "2027-10-30",
  "ctl_actual": 55,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001101",
      "event_date": "2027-10-23",
      "priority": "A",
      "distance": "10k"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "93f1ce4c-5dd9-4889-9323-34b13d7684b9"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "7b102b80-b1b6-480e-8b92-0adcc3fd79e8",
  "periodization_id": "93f1ce4c-5dd9-4889-9323-34b13d7684b9",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2027-09-06",
      "end_date": "2027-10-10",
      "duration_weeks": 5,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2027-10-11",
      "end_date": "2027-10-17",
      "duration_weeks": 1,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2027-10-18",
      "end_date": "2027-10-24",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-10-25",
      "end_date": "2027-10-31",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 98,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 90,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **3/10** — "Hay incoherencias concretas: el 'taper' está fechado 2027-10-25—10-31, es posterior al evento (23/10/2027), lo que sugiere error en la secuencia fase→evento. El mesociclo 'build' y 'peak' duran 1 semana cada uno (11–17/10 y 18–24/10), demasiado cortos para una transición específica hacia una 10k y para consolidar adaptación; la base de 5 semanas (06/09–10/10) es larga y concentra la carga sin detalles de distribución por semana. Hay warnings de desvío de carga en semanas 7 (15%) y 8 (35%) que indican falta de control de progresión. Además existe un desfase entre start_date del pipeline (04/09) y primer bloque (06/09). Finalmente, múltiples block_id fuera de catálogo (100–500, 101–103) y ausencia completa de zonas ('zone_distribution': 0) hacen que la propuesta no sea internamente ejecutable tal como está."
- Metodología: **2/10** — "Declara 80/20 polarizada pero no hay sesiones con zonas identificables ('Ninguna sesión tiene zona identificable'), por lo que no se puede verificar cumplimiento. El plan no aporta porcentajes de Z1/Z2 vs Z3+ ni TSS por zona. La estructura de fases (larga base + 1 semana build/peak) no demuestra implementación del principio polarizado (p.ej. volumen mayor en Z1–Z2 y sesiones de alta intensidad limitadas). Resultado: metodología declarada ignorada en la salida concreta."
- Apropiado: **3/10** — "El objetivo es un 10k (23/10) y el atleta tiene nivel de carrera más bajo (6) frente a natación/ciclismo 8/8; el plan no muestra foco suficiente en carrera específica ni aumento progresivo de intensidad de carrera. Subir CTL de 55 a 65 en ~8 semanas es plausible, pero no se muestran estimaciones semanales de TSS/CTL ni sesiones específicas para la mejora de VO2/UM/ritmo de 10k. Además la ventana de 'peak'/taper es incorrecta (taper posterior al evento) y las semanas de build/peak son demasiado cortas para un triatleta que debe priorizar carrera específica."
- Rationale: **3/10** — "La justificación es genérica: habla de 'base prolongada', 'progresión sostenida' y compatibilidad con 80/20 pero no cuantifica: no indica % de volumen en Z1–Z2, TSS objetivo semanal, distribución por disciplina, ni por qué 5 semanas de base + 1 semana build + 1 week peak son la mejor opción para este atleta. No aborda las advertencias generadas (catalog_match, ausencia de zonas, desvíos de carga)."
- **Overall: 3/10**
- Punto fuerte: Existe una estructura temporal clara con fases (base → build → peak → taper) y patrones de carga 4+1 / 3+1 que muestran intención de periodizar carga/recuperación; la propuesta ubica el pico próximo al evento para llegar fresco (aunque las fechas del taper están equivocadas).
- Punto débil: Falta total de información de zonas y TSS, bloques no validados contra catálogo (múltiples block_id fuera del catálogo), y el taper está posicionado después de la carrera — errores que impiden aplicar el plan.
- **Qué pulir**: Cambiar la lógica del orquestador y el prompt para exigir: 1) Validación previa de block_id contra el catálogo antes de generar la propuesta (rechazar o reemplazar blocks no válidos). 2) Output obligatorio de: calendario semanal con TSS por sesión y por semana, proyección semanal de CTL, y zonas (Z1–Z5) etiquetadas en cada sesión. 3) Reglas de coherencia temporal: el taper debe terminar en o antes de la fecha del evento; marcar como error si una fase 'taper' comienza tras el evento. 4) Reglas metodológicas explícitas: para 'polarized_80_20' exigir % semanal por zonas (ej. ≥75–85% en Z1–Z2, ≤25% en Z3–Z5) por disciplina y por semana; generar un resumen de cumplimiento. 5) Forzar al menos 2 semanas combinadas de build+peak (preferible 3) con sesiones de carrera específicas (intervals VO2, tempo, test de 5k/10k) para un atleta con carrera=6. 6) Emitir avisos calculados para ramp_rate (>10% cambio TSS/sem) y para desviaciones >10% de la carga planeada en semanas críticas (7–8). 7) Alinear fechas de inicio con pipeline.start_date o justificar el desfase. Con estos cambios el orquestador podrá producir propuestas ejecutables, verificables y fieles a 80/20.

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 57.0s | **Tokens**: 1156in / 1836out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S12-Olympic-5k-16w",
  "start_date": "2028-03-22",
  "end_date": "2028-07-12",
  "ctl_actual": 70,
  "ctl_objetivo": 82,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001201",
      "event_date": "2028-05-17",
      "priority": "B",
      "distance": "5k"
    },
    {
      "id": "00000000-0000-4000-a000-000000001202",
      "event_date": "2028-07-05",
      "priority": "A",
      "distance": "olympic"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "2053ae9e-7b6e-4231-a656-22896b4718ae",
  "periodization_id": "0de7ff0e-7acc-4fea-95ae-8604c3bb6f3d",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2028-03-27",
      "end_date": "2028-04-30",
      "duration_weeks": 5,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2028-05-01",
      "end_date": "2028-06-25",
      "duration_weeks": 8,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2028-06-26",
      "end_date": "2028-07-02",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2028-07-03",
      "end_date": "2028-07-09",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 95,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 77,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **4/10** — "La propuesta tiene una estructura macro coherente (base 5 sem., build 8 sem., pico 1 sem., taper 1 sem.) que encaja temporalmente con los eventos (5k el 17/05 en el bloque de build; olímpico 05/07 en taper). Sin embargo hay inconsistencias claras: el pipeline de entrada indica start_date 2028-03-22 pero los mesociclos empiezan 2028-03-27 (desajuste de 5 días). El quality_score=95 es contradictorio frente a múltiples advertencias críticas (catalog_match) y a zone_distribution=0. Las alertas sobre ratio TSS y deloads faltantes (p.ej. Semana 9 TSS ratio 50% vs esperado ~100%; Semana 10 deload faltante TSS ratio 70% vs esperado ~50%) indican irregularidades en la progresión de carga. Además los numerosos block_id fuera de catálogo (100,200,300,...,103) comprometen la ejecutabilidad. En conjunto, estructura macro aceptable pero ejecución y coherencia detallada deficientes."
- Metodología: **3/10** — "Se declara 80/20 polarizada pero no hay sesiones con zonas identificables (quality_breakdown: zone_distribution = 0 y warning: 'Ninguna sesión tiene zona identificable'), por lo que no puede verificarse cumplimiento del 80/20. El plan usa loading_patterns 4+1 / 3+1 que pueden ser compatibles con polarizado, pero las advertencias de carga (picos con TSS ratio 50–70% y deloads faltantes) sugieren que la distribución de intensidad no fue controlada. Sin trazabilidad de sesiones por zona no se puede confirmar la proporción ~80% Z1–Z2 vs ~20% Z3+. Evaluación metodológica: insuficiente por falta de datos de zonas y control TSS."
- Apropiado: **6/10** — "A nivel macro el plan encaja con el atleta (CTL 70 -> objetivo 82 en ~15 semanas es realista) y la colocación del 5k (B) dentro del build es adecuada como estímulo. Los niveles del atleta (natación 8, ciclismo 8, carrera 6) requieren atención en más trabajo de carrera específico; la propuesta no detalla ese énfasis. El taper de 1 semana para el olímpico (prioridad A, 05/07) es probablemente corto: con CTL objetivo alto suele recomendarse 10–14 días de taper progresivo o al menos 2 semanas reduciendo carga para maximizar frescura. También preocupan los desvíos señalados en semanas 8–16 y la ausencia de deloads correctos (p.ej. Semana 10). En resumen, la macroestructura es adecuada pero la ejecución práctica (taper muy corto para A-race, control de deloads, falta de énfasis en carrera) necesita ajustes."
- Rationale: **4/10** — "El texto justificatorio es correcto a nivel narrativo (base para capacidad aeróbica, build para aumentar CTL, pico y taper para la A-race), pero es genérico y no aporta datos cuantificados ni decisiones operativas: no indica objetivos semanales de TSS, no explica por qué la ventana de peak es de 1 semana ni justifica el taper de 1 semana frente a la prioridad A, no aclara distribución 80/20 en valores concretos ni cómo se protegerá la debilidad relativa en carrera (nivel 6). Tampoco aborda las advertencias críticas del informe (bloques fuera de catálogo, ausencia de zonas). La justificación resulta incompleta para un coach que deba ejecutar o revisar el plan."
- **Overall: 4/10**
- Punto fuerte: Estructura macro clara con mesociclos alineados a las fechas de competición y un objetivo CTL plausible.
- Punto débil: Falta total de asignación de zonas en sesiones y múltiples bloques referenciados fuera del catálogo; además el taper para la A-race aparece demasiado corto y hay irregularidades en deloads/TSS.
- **Qué pulir**: Cambios concretos en el prompt / orquestador para mejorar resultados:
- Requerir validación de catálogo: antes de aceptar una asignación, confirmar que cada block_id exista; si no existe, devolver error o proponer blocks alternativos del catálogo.
- Exigir zona por sesión y desglose semanal de TSS: el output debe incluir por semana TSS total y % por zonas (Z1/Z2 vs Z3+), para poder verificar 80/20. Rechazar propuestas con zone_distribution=0.
- Forzar alineación de fechas: el mesociclo debe empezar en o después de start_date del input; si hay un desfase, explicar y justificar el offset en el rationale.
- Reglas de taper según prioridad: para prioridad A con CTL objetivo >=80 exigir al menos 10–14 días de taper o justificar por qué 7 días son suficientes; incluir reducción progresiva de TSS y un objetivo de frescura (ATL/CTL ratio o forma relativa).
- Reglas de deload/ondas: imponer deload cada 3–4 semanas y validar TSS ratios en semanas de pico vs deload (expectativas numéricas). Si el loading_pattern es 4+1 o 3+1, el pipeline debe comprobar que existan semanas de descarga con TSS ≈50% ±15% según política.
- Añadir checks automáticos de progresión de CTL: simular CTL semanal con la curva propuesta y comprobar que la rampa total es realista (p.ej. incrementos sostenibles <0.8–1.2 CTL/sem en atletas entrenados) y reportar si no se alcanza el objetivo.
- En el prompt pedir concreción en el rationale: obligar a justificar con cifras (TSS semanales, % zonas, duración de taper en días) y a explicar adaptación para debilidades específicas (aquí, carrera nivel 6).
Implementando estos requisitos en la lógica del orquestador se evitarían outputs con zone_distribution=0, blocks fuera del catálogo y rationale genérica.

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 46.0s | **Tokens**: 970in / 1571out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S13-offseason",
  "start_date": "2028-10-08",
  "end_date": "2028-12-17",
  "ctl_actual": 80,
  "ctl_objetivo": 50,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001301",
      "event_date": "2028-12-10",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 40,
  "periodization_id": "11c92f0c-915e-4394-9f23-901d614f1c21"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "d8258b2e-aec4-40ca-92eb-b092eaa2faa8",
  "periodization_id": "11c92f0c-915e-4394-9f23-901d614f1c21",
  "proposed_mesocycles": [
    {
      "phase_label": "maintenance",
      "start_date": "2028-10-08",
      "end_date": "2028-12-09",
      "duration_weeks": 9,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2028-12-10",
      "end_date": "2028-12-16",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 98,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 92,
    "zone_distribution": 0,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El mesociclo de nueve semanas en fase maintenance usa un patrón 3+1 para reducir la carga de forma progresiva y llevar el CTL hacia el objetivo sin generar fatiga acumulada, manteniendo estímulos clave en una estructura 80/20 polarizada. La semana final es un tap
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **3/10** — "La estructura macro (maintenance 9 semanas + taper 1 semana) es lógica para un periodo de offseason, pero hay errores graves de coherencia operativa: el taper comienza el 2028-12-10 (mismo día del evento) y termina el 2028-12-16, es decir el taper está pospuesto DESPUÉS de la carrera del 2028-12-10 — esto es incorrecto y evita que la fase de frescura preceda al objetivo. Además hay inconsistencias en métricas/units: el warning 'Ramp rate negativo (-3.00 TSS/día/sem)' mezcla unidades y es confuso. Finalmente, múltiples errores críticos de catalog_match (block_id 100..900,101) indican que el plan no puede materializarse en bloques de entrenamiento válidos."
- Metodología: **2/10** — "Aunque la narrativa afirma 80/20 polarizada y recomienda ≥1 sesión de alta intensidad/semana, el breakdown muestra 'zone_distribution': 0 y el warning explícito '[quality:zone_distribution:warning] Ninguna sesión tiene zona identificable'. Sin zonas ni sesiones etiquetadas no se puede verificar ni aplicar 80/20 — por lo tanto la metodología declarada no está implementada ni comprobable en el plan."
- Apropiado: **3/10** — "Contexto atleta: CTL actual 80, objetivo 50, evento sprint Prioridad A (2028-12-10). Reducir CTL desde 80 a 50 en las semanas pre-competencia puede estar justificado sólo si el objetivo es detraining controlado, pero es inusual para una carrera A; el plan no explica por qué bajar tanto el CTL antes de un objetivo A. Además, la ausencia de bloques válidos (catalog_match críticos) y la falta de zonas hacen el plan no ejecutable. La duración (9 semanas maintenance) podría mantener capacidades, pero mal aplicada al objetivo A y con taper mal colocado."
- Rationale: **4/10** — "La justificación incluye ideas razonables (patrón 3+1 para control de carga, mantener estímulos aeróbicos y añadir HI por semana), pero es genérica (referencia a Friel ATP) y no aborda varias decisiones clave: por qué bajar CTL a 50 para un evento A, por qué el taper es una semana que comienza el día del evento, ni cómo se distribuyen las sesiones por deporte ni zonas. Además no atiende los problemas técnicos (bloques fuera de catálogo, ausencia de zonas)."
- **Overall: 3/10**
- Punto fuerte: Propuesta macro clara: fase de maintenance larga (9 semanas) con patrón 3+1 y un intento de taper breve. El pipeline detectó intención de detraining y calculó ramp rate negativo, lo cual muestra análisis de carga temporal.
- Punto débil: Errores críticos de ejecución: taper posicionado después del evento; ninguna sesión con zonas (imposible validar 80/20); todos los bloques asignados están fuera del catálogo (catalog_match crítico) — el plan no es desplegable ni metodológicamente verificable.
- **Qué pulir**: 1) Validación de fechas: forzar que el mesociclo de taper termine en la fecha del evento (o en el día anterior si se incluye día de competición) y que el taper comience antes del evento. Añadir regla: taper_start <= event_date && taper_end == event_date (o event_date-0).
2) Zonas obligatorias: exigir generación/etiquetado de zonas por sesión cuando la metodología declarada es 80/20; si no hay zonas, marcar calidad 0 y bloquear la propuesta. Implementar cálculo automático de %TSS por zona y comprobación 80/20.
3) Catálogo de bloques: antes de aceptar una asignación, validar que block_id exista en catálogo; si no existe, fallback a bloques plantilla compatibles (ej. mantenimiento aeróbico Z1/Z2, 1 HI por semana) o generar bloques nuevos. No reportar plan como viable si > X% de bloques no coinciden.
4) Coherencia CTL vs prioridad: añadir regla de negocio que valide ctl_objetivo frente a ctl_actual y prioridad del evento (p.ej. para prioridad A no reducir CTL drásticamente sin justificación explícita). Si ctl_objetivo << ctl_actual para un evento A, exigir explicación o retro-propuesta.
5) Mensajes técnicos claros: normalizar unidades de 'ramp rate' (p.ej. TSS/sem) y mostrar signos coherentes; separar métricas por día/semana. 6) Añadir chequeo final ejecutable: si quality_breakdown tiene items críticos (catalog_match, zone_distribution), marcar proposal como 'no ejecutable' y requerir corrección antes de accept.

---

### S15 — Rango muy corto < 4 semanas — debe lanzar 422

**Tags**: macro, error, rango-corto, 422
**Modo**: macro | **Latencia**: 0.4s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S15-too-short",
  "start_date": "2029-04-26",
  "end_date": "2029-05-16",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001501",
      "event_date": "2029-05-14",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "4cc48712-1b4e-4a52-9ca1-fc58de1be878"
}
```

**Output** (compacto):
```json
(no output)
```

**Hard checks**:
- PASS — error esperado recibido correctamente


---

### S16 — quality_threshold = 95 — quality gate no bloquea, genera con warning

**Tags**: macro, quality-gate, warning, edge
**Modo**: macro | **Latencia**: 57.4s | **Tokens**: 975in / 1749out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S16-quality-gate",
  "start_date": "2029-08-04",
  "end_date": "2029-09-29",
  "ctl_actual": 60,
  "ctl_objetivo": 70,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001601",
      "event_date": "2029-09-22",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 95,
  "periodization_id": "e63c1d9e-ea6d-4e69-bf21-b318d653cef3"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "918655d7-0ca7-4737-a37b-81064dfd5c5b",
  "periodization_id": "e63c1d9e-ea6d-4e69-bf21-b318d653cef3",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2029-08-06",
      "end_date": "2029-09-09",
      "duration_weeks": 5,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2029-09-10",
      "end_date": "2029-09-16",
      "duration_weeks": 1,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2029-09-17",
      "end_date": "2029-09-23",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2029-09-24",
      "end_date": "2029-09-30",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 98,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 90,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **4/10** — "La propuesta tiene una estructura base→build→peak→taper clara y coloca la carrera del 22/09 dentro del bloque 'peak' (17–23/09). Sin embargo hay incoherencias prácticas: el 'taper' comienza el 24/09 (después de la carrera) en lugar de concluir en la fecha de competición; el periodo solicitado empieza el 04/08 pero el primer mesociclo inicia el 06/08 (desfase menor pero hay inconsistencia de fechas). Además aparecen alertas de desviación de carga (Semana 7: 15%, Semana 8: 35%) y múltiples bloques (block_id 100–500, 101–103) fuera del catálogo, lo que hace la planificación no ejecutable. En conjunto, la progresión existe pero contiene errores operativos críticos."
- Metodología: **3/10** — "Se declara 80/20 polarizada pero no hay ninguna sesión con zonas identificadas (quality_breakdown zona = 0 y warning explícito), por lo que no es posible verificar ni confirmar la distribución 80/20. El loading_pattern (4+1 → 3+1 → 2+1) es coherente con alternancia carga/recuperación, pero la ausencia de zonificación y la breve longitud del bloque de 'build' (1 semana) contradicen una implementación sólida de una periodización polarizada orientada a aumentar CTL de 60 a 70."
- Apropiado: **3/10** — "El objetivo de CTL de +10 (60→70) en el horizonte del 04/08–22/09 (~7 semanas efectivas hasta la carrera) puede ser factible sólo con un aumento sostenido de TSS y sesiones bien definidas; aquí no hay TSS semanales ni cargas por disciplina, y los bloques no están enlazados al catálogo (bloques fuera del catálogo). Además, el atleta tiene niveles dispares (natación 8, ciclismo 8, carrera 6): la planificación no muestra compensaciones específicas (p. ej. trabajo de carrera focalizado y sesiones brick). La ubicación del taper después del evento también hace la propuesta inapropiada para preparar la carrera."
- Rationale: **3/10** — "La justificación suministrada es genérica y contiene afirmaciones contradictorias: dice respetar 80/20 y alternancia impacto/recuperación, pero el sistema señala que no hay zonas ni sesiones mapeadas; además describe el taper como 'recuperación post‑competición', lo que sugiere confusión entre taper pre‑evento y recuperación post‑evento. Falta detalle: no hay datos de TSS, proyecciones de CTL semana a semana, ni razones por disciplina."
- **Overall: 3/10**
- Punto fuerte: Estructura macro clara con mesociclos definidos (base 5 semanas, build 1, peak 1, taper 1) y la carrera situada dentro de la semana de 'peak' (17–23/09). La alternancia 4+1/3+1/2+1 muestra intención de control de carga.
- Punto débil: Falta total de zonificación y mapeo a catálogo (múltiples block_id fuera del catálogo), y el taper está posicionado después de la competición en vez de antes — hace el plan no ejecutable y metodológicamente inconsistente con 80/20.
- **Qué pulir**: Cambios concretos en el prompt / orquestador para mejorar resultados:
- Forzar asignación de zonas a cada sesión: incluir campos obligatorios de zona (Z1/Z2/Z3/Z4/Z5) y %TSS por zona para verificar 80/20. Si no hay zonas, marcar la propuesta como insuficiente y bajar quality_score automáticamente.
- Requerir TSS semanal y proyección CTL por semana (entrada: ctl_actual + objetivo) y validar que la tasa de aumento de CTL sea plausible; si la subida propuesta supera límites realistas (ej. >2–3 CTL/sem para CTL≈60) emitir warning crítico y sugerir extender build. Solicitar al menos 2 semanas de build para aumentos de CTL significativos.
- Regla de taper: el taper debe finalizar en la fecha del evento (día de la carrera incluido o con 0–1 día previo). No permitir taper que comience después del evento. Añadir parámetro mínimo de taper pre‑competición (ej. sprint: 4–7 días) configurable por distancia.
- Catalog mapping obligatorio: validar que todos los block_id referenciados existan en el catálogo; si faltan, intentar mapear a un bloque alternativo o generar sesiones fallback con zonas y TSS. Las fallas críticas en catalog_match deben reducir automáticamente quality_score y bloquear la propuesta hasta resolver.
- Especificidad por disciplina: dado el perfil del atleta (natación 8, ciclismo 8, carrera 6), pedir distribución de sesiones por semana (p. ej. 3 ciclismo, 2 natación, 3 carrera + 1 brick) y metas concretas (p. ej. trabajo técnico de carrera y sesiones de fuerza para mejorar la carrera). Requerir al menos un bloque de sesiones brick antes del peak.
- Inclusión de métricas operativas: semanas numeradas, fecha de inicio igual al start_date del input o explicar por qué hay desfase, y lista de TSS objetivo por semana (y por disciplina si procede). Requerir que las alertas de desviación de carga (p. ej. +35%) incluyan propuesta de corrección.
- Mejora de rationale: exigir un párrafo que explique cómo cada decisión (duración de base, TSS objetivo, distribución 80/20, número de sesiones por disciplina, taper length) contribuye al objetivo CTL y a la preparación específica de un sprint. Si la explicación es genérica, bajar score de rationale.
Aplicando estas reglas en el prompt/lógica, se evitarían planes sin zonificación, taper mal situado y bloques fuera de catálogo, y se obtendrían propuestas ejecutables y metodológicamente verificables.

---

### S_CASCADE — 8 semanas → Sprint A — macro integration

**Tags**: macro, integration
**Modo**: macro | **Latencia**: 56.4s | **Tokens**: 975in / 1522out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-MACRO-sprint-8w",
  "start_date": "2029-11-12",
  "end_date": "2030-01-07",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000009001",
      "event_date": "2029-12-31",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 55,
  "periodization_id": "e2e561f4-f887-4646-a4a2-1e2b226cdf42"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "4ddabed3-8eef-4cfd-9ecc-b33e5f62bd2f",
  "periodization_id": "e2e561f4-f887-4646-a4a2-1e2b226cdf42",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2029-11-12",
      "end_date": "2029-12-16",
      "duration_weeks": 5,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2029-12-17",
      "end_date": "2029-12-23",
      "duration_weeks": 1,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2029-12-24",
      "end_date": "2029-12-30",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2029-12-31",
      "end_date": "2030-01-06",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 98,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 90,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **4/10** — "Hay elementos internamente coherentes (suma de 8 semanas: base 5 + build 1 + peak 1 + taper 1) y patrones de carga reconocibles (4+1, 3+1, 2+1). Sin embargo hay inconsistencias graves: quality_score=98 frente a múltiples advertencias críticas (catalog_match) y zone_distribution=0; además no se entregan TSS semanales ni proyección de CTL, por lo que la afirmación de subir CTL de 65 a 75 no es verificable. Aviso importante: el taper está fechado 2029-12-31 → 2030-01-06 mientras que el evento objetivo es 2029-12-31; el taper debería finalizar el día del evento (o al menos incluir el día de carrera como el final de la reducción), no empezar ese mismo día. También la advertencia «Semana 8: desvío de carga 35%» indica falta de control en rampas. En suma: estructura aceptable pero ejecución y métricas incoherentes."
- Metodología: **3/10** — "Se declara 80/20 polarizado, pero no hay distribución de zonas (zone_distribution=0) ni sesiones etiquetadas por zona, por lo que no se cumple ni puede verificarse la metodología. Las fases de alta intensidad (build y peak) son muy cortas (1 semana cada una) para generar adaptaciones de calidad en sprint; una semana de intensidad puede mantener, pero rara vez desarrolla ganancia significativa si se parte de CTL=65. En ausencia de porcentajes Z1/Z3/TSS no hay evidencia de cumplimiento del 80/20."
- Apropiado: **5/10** — "La duración total de 8 semanas para pasar CTL 65→75 es ambiciosa pero plausible; sin embargo la falta de TSS, sesiones y zonas hace que la propuesta no sea ejecutable. Los niveles del atleta (natación 8, ciclismo 8, carrera 6) sugieren priorizar trabajo específico de carrera/transition y calidad en bicicleta, pero el plan no muestra esa especificidad. Además los bloques referencian block_id fuera de catálogo (múltiples críticas), lo que impide implementar el plan. El error de fechas del taper respecto al evento (taper comienza el mismo día del evento en vez de terminar) reduce la adecuación práctica."
- Rationale: **4/10** — "La justificación incluida es demasiado genérica: afirma aumento controlado de CTL y cumplimiento del 80/20 sin aportar datos (TSS, %Z1-2 vs %Z3+, sesiones clave, objetivos por mesociclo). No se explican decisiones críticas (por qué build y peak de 1 semana, cómo se alcanza CTL+10, cómo se estructura la intensidad por disciplina). Además el rationale contradice las advertencias críticas (catalog_match y ausencia de zonas)."
- **Overall: 4/10**
- Punto fuerte: Estructura macro clara y compacta (5w base + 1w build + 1w peak + 1w taper) que encaja con un ciclo de 8 semanas orientado a un sprint; la propuesta busca preservar recuperación intermedia (patrones 4+1, 3+1, 2+1).
- Punto débil: Faltan datos operativos esenciales: no hay distribución de zonas ni TSS, múltiples block_id están fuera del catálogo (plan no ejecutable) y el taper está mal ubicado respecto a la fecha del evento (taper empieza el día del evento). Además el quality_score no refleja las advertencias críticas — incoherencia entre métricas y warnings.
- **Qué pulir**: Cambiar la lógica del orquestador y el prompt para forzar validaciones y salida mínima requerida:
- Exigir por mes/semana TSS y proyección de CTL (trayectoria numérica) y comprobar si el objetivo CTL es alcanzable en el tiempo propuesto.
- Obligar a etiquetar todas las sesiones con zona (Z1/Z2/Z3/Z4) y calcular automáticamente la distribución 80/20; si no se alcanza, marcar como fallo crítico.
- Validar block_id frente al catálogo antes de aceptar la propuesta; si hay block_id desconocidos, degradar la quality_score y devolver acciones concretas (sugerir bloques alternativos).
- Corregir la lógica de taper vs evento: el taper debe terminar el día del evento (o incluirlo como último día), nunca empezar ese día; añadir regla que force taper_end_date == event_date (o taper_end_date <= event_date). También validar que el taper tenga al menos X días apropiados para la distancia (sprint mínimo 5–7 días de reducción progresiva opcionalmente más suave).
- Requerir justificación numérica en el rationale: TSS objetivo por semana, % tiempo en Z1-2 vs Z3+, sesiones clave por disciplina y por mesociclo, y por qué durations de build/peak son las elegidas.
- Ajustar el scoring: que warnings críticos (catalog_match, ausencia de zonas, incoherencias de fechas) reduzcan fuertemente quality_score y no permitan valores altos (p.ej. >70) hasta que se resuelvan.
- Recomendación práctica: para sprint, aumentar build a 2–3 semanas si se busca ganancia de potencia/velocidad; priorizar sesiones de carrera específicas para un corredor con nivel 6; incluir bloques swim/bike/brick con bloques de intensidad y recuperación claramente definidos.

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

**[S1]** Cambiar el prompt / lógica del orquestador para incluir validaciones y reglas claras: 1) aplicar la regla polarizada al microciclo entero (objetivo % volumen Z1/Z2 vs Z4+ con tolerancia), y validar la distribución antes de confirmar la propuesta; 2) prohibir más de una sesión Z4+ en el mismo día salvo condición explícita del coach; 3) exigir un mínimo de sesiones por disciplina para triatlón (p.ej. al menos 2 natación, 2 ciclismo, 2 carrera/semana o reglas configurables por fase), y validar que no se genere 0 sesiones en una disciplina esperada; 4) impedir duplicados de fecha/ID (validación de calendario); 5) mapear explícitamente workout_id → zone_code y comprobar coherencia entre el texto explicativo (rationale) y las asignaciones reales; 6) no calcular progresión desde CTL=0 sin confirmar o usar un fallback realista (o requerir CTL actual en input); 7) añadir umbrales de ramp rate y TSS diarios semanales que generen warnings y bloqueen propuestas que superen límites seguros; 8) requerir que la rationale incluya métricas numeradas (p.ej. total TSS semanal, % volumen por zona y por disciplina) y justifique decisiones claves (por qué volumen en natación, por qué ausencia de carrera).

**[S2]** Ajustes recomendados en prompt / orquestador:

1) Forzar evaluación y cumplimiento de la regla 80/20 sobre TSS (no sobre número de sesiones). Implementar un chequeo que calcule %TSS por zonas y rehaga la propuesta si la desviación de objetivo >20%.  
2) Añadir mapeo claro de zone_code -> intensidad (Z1/Z2 = baja, Z3–Z4 = umbral/moderado, Z5–Z8 = alta) y usarlo para distribuir TSS.  
3) Evitar generar solo sesiones de alta intensidad: imponer mínimo de X% TSS en Z1–Z2 (p.ej. 70–85% para metodologías polarizadas).  
4) Incluir reglas de disciplina para triatlón: garantizar presencia mínima de carrera en microciclo salvo justificación explícita; usar niveles del atleta para priorizar equilibrio entre disciplinas.  
5) Validación de calendario: bloquear duplicados de date+athlete y exigir AM/PM o etiquetado si se propone doble sesión en uno mismo día; prohibir dos sesiones intensas en <48 h si riesgo de sobrecarga.  
6) Incorporar CTL/ATL actuales reales en la lógica de ramp rate; si CTL desconocido, pedir valor al usuario o aplicar conservador (suponer fitness >0) para evitar subestimación de carga.  
7) Hacer que la 'rationale' incluya desglose cuantitativo (TSS total, %TSS por zona, razones para distribución, control de recuperación) y una verificación automática que la compare con las asignaciones antes de aceptar el texto.  
8) Añadir reglas de plausibilidad para TSS por sesión (ej. natación típicamente 20–80 TSS; bici sesión alta 60–150 TSS) y alertar si muchas sesiones rozan máximos simultáneamente.

Implementando esos filtros y reintentos automáticos se evitarían las contradicciones (p.ej. afirmar Z1 pero proponer Z7/Z8) y se alinearía la salida con 80/20 polarizado y las necesidades de un triatleta.

**[S3]** Cambiar la lógica del orquestador/prompt de forma explícita para que: 1) cuando la metodología = polarized_80_20 y la fase = REC, forzar una distribución de zonas objetivo (ej. 80±5% Z1–Z2, 15±5% Z3–Z5, ≤5% Z6–Z7) y comprobar incumplimientos antes de aceptar la propuesta; 2) añadir una regla que limite el % de TSS en Z6 por microciclo a ≤20% (o ≤5% en semanas de descarga) y que convierta sesiones demasiado intensas en versiones de baja intensidad (Z2) o en series más cortas/menos repetidas; 3) requerir cobertura mínima de disciplinas para triatlón (al menos 1 sesión aeróbica por disciplina por microciclo a baja intensidad salvo contraindicación explícita); 4) si CTL desconocido (current_ctl=0), usar un valor por defecto conservador basado en los niveles del atleta o pedir confirmación, evitando calcular rampas desde 0; 5) validar que la racional (texto) refleje exactamente la distribución de zonas y TSS (rechazar propuestas donde la narrativa afirma polarización pero la distribución real no la cumple). Implementar estos cambios en el prompt/orquestador reducirá errores como el 100% Z6 en una semana de recuperación.

**[S4]** 1) En el prompt/orquestador: imponer una regla fuerte para 'polarized_80_20' que obligue ≥75–85% TSS en Z1–Z2 y ≤25% en Z3+ (con tolerancia explícita). 2) Añadir validación que compare la 'rationale' textual con los datos calculados (suma TSS, % por zona) y rechace propuestas que discrepen >5%. 3) Bloquear duplicados de fecha (no permitir más de una sesión por disciplina en la misma fecha sin intención explícita) y prohibir >1 sesión Z4+ en 48–72 h (cross-discipline incluido). 4) Forzar límite máximo de sesiones de alta intensidad por microciclo (p. ej. 2–3 totales) y asegurar al menos 2–3 sesiones de Z1–Z2 por disciplina/semana para cumplir polarizado. 5) Requerir input de CTL/últimas 4 semanas; si CTL desconocido, pedir un baseline o reducir TSS objetivo y rampa. 6) Añadir chequeos que verifiquen que la suma de planned_tss coincide con el total declarado en rationale y que los % por zona aparecen en el informe.

**[S5]** Modificar el prompt / lógica del orquestador para: 1) imponer explícitamente la distribución 80/20 cuantificada (ej. ≥75–85% TSS en Z1–Z2 y ≤25% en Z3+ por microciclo) y validar la salida contra ella; 2) mapear plantillas de workout a zone_code coherentes (evitar que una 'opción 200 Z1' salga etiquetada Z7); 3) limitar a 1–2 sesiones Z6/Z7 por semana y garantizar ≥48 h entre sesiones de alta intensidad, prohibiendo dos sesiones Z4+ el mismo día; 4) equilibrar volumen entre disciplinas según niveles del atleta (por ejemplo 30–40% bici, 25–35% natación, 25–35% carrera para triatlón, ajustable por fortalezas); 5) detectar y bloquear fechas duplicadas; 6) considerar CTL/ATL de entrada (si no hay dato, pedir estimado) para calcular ramp rates realistas y evitar ramp > ~10–15% por semana; 7) añadir una validación post-propuesta que compruebe coherencia entre rationale textual y las zonas/tipos asignados, y que devuelva mensajes claros de ajuste si hay contradicción.


## Patrones de fallo

- **DUPLICATE_DATES** afecta a: S1, S2, S4, S5, S14

## Cleanup

- Periodizaciones borradas: 17
- Mesociclos borrados: 35
- Microciclos borrados: 93
- Assignments borrados: 0
- Proposals borradas: 7

_Generado: 2026-07-31 17:26_