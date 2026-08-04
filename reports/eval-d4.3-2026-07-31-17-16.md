# Eval D4.3 — 2026-07-31 17:16

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **12/17** (71%)
- Judge overall promedio: **3.7/10** (14 evaluados)
- Latencia total: **896.6s**
- Tokens totales: **23.613 in / 26.945 out**

**Top issues detectados (hard checks):**
- DUPLICATE_DATES (3x)
- PIPELINE_ERROR (2x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | FAIL (1) | skip | 62.2s | 0 | micro, carga, happy-path |
| S2 | micro | FAIL (1) | skip | 61.3s | 0 | micro, carga, variacion |
| S3 | micro | PASS | 3/10 | 80.3s | 10.229 | micro, rec, edge |
| S4 | micro | FAIL (1) | 3/10 | 86.9s | 7008 | micro, impacto |
| S5 | micro | FAIL (1) | 2/10 | 76.3s | 5796 | micro, carga, alternativo |
| S14 | micro | FAIL (1) | 2/10 | 79.8s | 6247 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | 4/10 | 37.5s | 1044 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | 4/10 | 45.7s | 1052 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | 5/10 | 36.3s | 1257 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | 5/10 | 41.8s | 2583 | macro, ironman, 24-semanas |
| S10 | macro | PASS | 4/10 | 50.9s | 2639 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | 4/10 | 52.0s | 2715 | macro, running, 10k |
| S12 | macro | PASS | 4/10 | 42.5s | 2783 | macro, multi-evento, olympic |
| S13 | macro | PASS | 4.25/10 | 45.0s | 2002 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.7s | 0 | macro, error, rango-corto |
| S16 | macro | PASS | 3/10 | 48.6s | 2362 | macro, quality-gate, warning |
| S_CASCADE | macro | PASS | 4/10 | 48.0s | 2841 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 62.2s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "e1d17b4a-bba9-462e-8374-acae98056378",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(504, AITimeout): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(504, AITimeout): `

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 61.3s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "acfffe72-b4c5-4928-b656-300da21901e2",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(504, AITimeout): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(504, AITimeout): `

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 80.3s | **Tokens**: 5976in / 4253out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "63c9123d-38da-4773-8bb2-ec9fcb8421de",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "63c9123d-38da-4773-8bb2-ec9fcb8421de",
  "proposal_id": null,
  "assignments": [
    {
      "id": "44b4928e-ef2c-47a4-bb78-50a8db4cc0d7",
      "scheduled_date": "2026-09-04",
      "workout_id": 432,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "df724a7c-9297-4400-a15e-199a96bb10b9",
      "scheduled_date": "2026-09-07",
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
  "rationale": "Semana REC: reducimos drásticamente el volumen y conservamos 2 estímulos de calidad espaciados ≥48 h para mantener la chispa sin acumular fatiga. Combinamos natación (Z7) y ciclismo progresivo a Z6 para repartir la c
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**:
- Coherencia: **5/10** — "Internamente el microciclo es consistente en fechas y TSS: dos sesiones (natación 2026-09-04 TSS50, ciclismo 2026-09-07 TSS64) sumando TSS=114, y están espaciadas ≥48 h como indica el rationale. Sin embargo hay incoherencias operativas: se declara 'Semana REC' pero ambas sesiones son de muy alta intensidad (Z7 y Z6), lo que contradice la intención de recuperación. Además falta cualquier sesión en carrera y no hay sesiones en Z1–Z2 (todo el TSS está en Z6–Z7), lo que rompe la coherencia práctica para un triatleta en semana de recuperación."
- Metodología: **2/10** — "No respeta la metodología 80/20 polarizada. El plan entrega ~100% del TSS en Z6–Z7 (warnings muestran Z6 50%, Z7 50%, Z1–Z2 0%), cuando la meta debería ser ≈80% en Z1–Z2 y ≈20% en zonas altas. El breakdown de zone_distribution (score 13) confirma desviaciones masivas (ej. Z1: 0% vs 2000% objetivo)."
- Apropiado: **3/10** — "No encaja bien con el atleta (triatleta con niveles nat/ciclismo altos y carrera moderada). Falta la disciplina de carrera en el microciclo — problemático para mantenimiento de la habilidad específica. Además, etiquetarlo como 'recuperación' pero programar dos sesiones de alta intensidad (Z7 natación TSS50; Z6 ciclismo TSS64) resulta poco realista y potencialmente contraproducente para recuperación. El warning 'current_ctl=0' también indica que la planificación puede estar basada en un CTL incorrecto."
- Rationale: **3/10** — "La justificación es breve y coherente con la estructura (2 estímulos de calidad espaciados), pero es insuficiente: no explica por qué en una semana REC se usan Z7/Z6, no aborda la ausencia de carrera ni cómo se concilia con 80/20. Es demasiado genérica y no aporta criterios cuantitativos aplicados (p. ej. %TSS por zona) ni límites por sesión."
- **Overall: 3/10**
- Punto fuerte: Buena separación temporal entre sesiones (≥48 h) y TSS total cae dentro del rango declarado para recuperación (114 dentro de 72–117). El pipeline incluyó mensajes de advertencia útiles (zone_distribution, CTL).
- Punto débil: Violación flagrante de la metodología 80/20: ausencia de sesiones de baja intensidad (Z1–Z2), exceso de intensidad (Z6–Z7) y falta de cobertura de la disciplina de carrera para un triatleta.
- **Qué pulir**: Cambiar la lógica del orquestador y/o prompt para imponer reglas concretas y verificables:
- Añadir una verificación obligatoria de cumplimiento metodológico: para 'polarized_80_20' exigir ≥75–85% del TSS en Z1–Z2 y ≤25% en Z3+ (o valores exactos acordados). Si el microciclo propuesto no cumple, regenerar o ajustar automáticamente (re-balancear a Z1/Z2).
- Regla específica para microciclos de recuperación: limitar el número de sesiones de alta intensidad a 0–1 por semana, y capar su TSS (p. ej. ≤20–30 TSS por sesión de intensidad) o convertirlas en series cortas y muy exigentes pero de bajo TSS total; el resto debe ser Z1–Z2.
- Para triatletas, forzar cobertura mínima de disciplinas por microciclo (ej. al menos 2 de 3 disciplinas por semana y alternancia que incluya carrera al menos X veces/semana según fase). Si la microfase es muy corta, justificar excepción explícita.
- Cuando current_ctl=0, pedir al orquestador que: a) solicite CTL real al usuario, o b) estime CTL desde histórico reciente o desde 'niveles' del atleta en el input, y añadir nota en el rationale sobre la estimación usada.
- Elevar peso del chequeo 'zone_distribution' en quality_breakdown para que propuestas que violen 80/20 reciban penalización alta y se reintenten.
- En el prompt, exigir un rationale cuantitativo: %TSS por zona, razón para cada sesión alta, y cómo la propuesta mantiene el principio 80/20.

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 86.9s | **Tokens**: 2916in / 4092out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "4bf690b3-af0d-434e-8ead-049615201e9d",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "4bf690b3-af0d-434e-8ead-049615201e9d",
  "proposal_id": null,
  "assignments": [
    {
      "id": "c3e89751-2c50-4ea7-96cd-8471e2a9c98f",
      "scheduled_date": "2026-09-18",
      "workout_id": 1160,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    },
    {
      "id": "177095a0-232e-40c8-899b-7b3c85661920",
      "scheduled_date": "2026-09-19",
      "workout_id": 456,
      "planned_tss": 48,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "24b74138-4538-4b71-99c0-c3e74a91fdd3",
      "scheduled_date": "2026-09-20",
      "workout_id": 432,
      "planned_tss": 48,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "a8d118f7-4d1a-4ca5-ab7b-4d898d5b01b0",
      "scheduled_date": "2026-09-20",
      "workout_id": 474,
      "planned_tss": 48,
      "discipline_code": "natacion",
      "zone_code": "Z8"
    },
    {
      "id": "0a
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-09-20, 2026-09-23, 2026-09-24]`

**Judge**:
- Coherencia: **3/10** — "El microciclo tiene estructura (11 sesiones, 3 sesiones señaladas como 'calidad' 1160/2104/1167) pero contiene inconsistencias claras: la suma real de TSS de las sesiones listadas es 564 TSS mientras la rationale dice 516 TSS; hay fechas duplicadas (2026-09-20, 2026-09-23, 2026-09-24) con múltiples sesiones el mismo día; además la secuencia declara separar las sesiones de calidad ≥48 h, pero hay varias sesiones Z7/Z8 muy cercanas. Estas contradicciones y duplicados reducen mucho la coherencia práctica del plan."
- Metodología: **2/10** — "La metodología 80/20 polarizada no se respeta: la distribución de zonas muestra 0% en Z1–Z2 (advertencia explícita) y un 60% en Z7 y 20% en Z8/Z6 según el output — predominan sesiones de alta intensidad (natación Z7/Z8, ciclismo Z6, carrera Z7). Para un enfoque 80/20 debería haber ~80% de volumen en Z1–Z2 y sólo ~20% en Z3+; aquí ocurre lo contrario. Además hay múltiples sesiones de alta intensidad el mismo día (p. ej. 2026-09-23), lo cual viola el principio de limitar calidad a 1 sesión dura por día/48 h."
- Apropiado: **3/10** — "Miguel es fuerte en natación y ciclismo (8/8) y menor en carrera (6); aun así el plan sobrecarga la natación con 7–8 sesiones de intensidad alta (Z7/Z8) en una semana y rides en Z6 (64 TSS cada una) sin suficientes sesiones fáciles de recuperación. El ramp_rate reportado (11.4 TSS/día/sem) y el warning de 'current_ctl=0' sugieren progresión irreal y riesgo de sobreentrenamiento. Tampoco hay bricks bici-carrera ni una distribución equilibrada por disciplina acorde a objetivo triatlón."
- Rationale: **2/10** — "La rationale es genérica y contradictoria: afirma 10 sesiones con 3 de calidad separadas ≥48 h y que el resto son fáciles para respetar polarización, pero la lista muestra muchas sesiones Z7/Z8 (no fáciles) y duplicados en las mismas fechas. No explica por qué se pusieron tantas sesiones intensas de natación, no ajusta a los niveles del atleta ni justifica el TSS semanal real (564 vs 516 declarado)."
- **Overall: 3/10**
- Punto fuerte: Incluye sesiones objetivo identificadas (workouts 1160, 2104, 1167) que podrían ser sesiones clave; el pipeline detecta límites de carga (taper_compliance 100%) y el plan cae dentro del rango de TSS 'IMPACTO' según sus propios umbrales, lo que indica intento de control de carga global.
- Punto débil: Distribución de zonas totalmente desalineada con 80/20: ausencia de Z1–Z2, exceso de Z7–Z8; duplicados de fecha y errores aritméticos (TSS sumado incorrectamente); programación de varias sesiones duras en menos de 48 h — riesgo real de sobreentrenamiento y poco ejecutable.
- **Qué pulir**: Cambiar la lógica del orquestador y prompt en estos puntos concretos: 1) Forzar una comprobación post-generación que valide la suma total de TSS y la compare con la rationale; fallar si hay discrepancia >5%. 2) Imponer reglas hard: máximo 1 sesión de intensidad alta (Z3+) por día y mínimo 48 h entre sesiones de calidad; prohibir más de 1 sesión Z4+ en el mismo día. 3) Aplicar una regla de composición semanal para 80/20: al menos 75–85% del tiempo/volumen en Z1–Z2 (o TSS proxy) y máximo 25% en Z3+; si la propuesta no cumple, reequilibrar automáticamente convirtiendo sesiones a Z1/Z2 o redistribuyendo volumen. 4) Evitar programar más de 3 sesiones duras de natación por semana y priorizar bricks (incluir al menos 1 bici+run fácil por semana) en triatlón. 5) Detectar y bloquear duplicados de fecha o, si se permiten dobles, validar que uno sea claramente fácil (Z1–Z2) y otro el de calidad. 6) Usar CTL/ATL inicial real (no asumir 0) o solicitarlo como input; y limitar ramp_rate (p. ej. <10 TSS/día/sem para semanas de aumento). 7) Hacer que la rationale incluya cálculos automáticos: conteo sesiones por zona, TSS total y comprobación de separación ≥48 h entre sesiones marcadas como calidad.

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 76.3s | **Tokens**: 2899in / 2897out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "124c1ff8-c273-4004-841f-e6ec4ba9271a",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "124c1ff8-c273-4004-841f-e6ec4ba9271a",
  "proposal_id": null,
  "assignments": [
    {
      "id": "50536839-04a6-456e-8722-6fb5e795a0fc",
      "scheduled_date": "2026-10-02",
      "workout_id": 449,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "5d5e33e6-fc35-456d-b812-3669e2b30e5a",
      "scheduled_date": "2026-10-03",
      "workout_id": 440,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "bacbd3d7-5209-47f3-a9ea-ded409d46a1d",
      "scheduled_date": "2026-10-03",
      "workout_id": 1160,
      "planned_tss": 64,
      "discipline_code": "ciclismo",
      "zone_code": "Z6"
    },
    {
      "id": "94f5fe9c-98f8-4f23-a28a-de35f35d4211",
      "scheduled_date": "2026-10-04",
      "workout_id": 465,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "57
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-10-03]`

**Judge**:
- Coherencia: **2/10** — "El TSS total (416) cuadra con el rango objetivo, pero el plan es internamente inconsistente. La justificación afirma 'sesiones de natación en versión fácil (Z1)' y 'sólo 1–2 trabajos intensos', pero las 8 asignaciones muestran mayoritariamente Z7/Z8 (p. ej. natación Z7 los días 2026-10-02/03/04/05/07 y Z8 el 2026-10-08) y además hay duplicado en 2026-10-03 (natación Z7 workout_id 440 y ciclismo Z6 workout_id 1160) — detector ya marcó DUPLICATE_DATES. Hay avisos de doble alta intensidad el 2026-10-03 y ramp rate crítico (9.2 TSS/día/sem). Secuenciación y asignación de zonas no son coherentes con la narrativa."
- Metodología: **1/10** — "No respeta 80/20 polarizado. Distribución real según el output: Z7 ≈75%, Z6 ≈13%, Z1/Z2/Z3 = 0%. El sistema marca grandes desviaciones (Z1 0% vs 2000% objetivo, Z2 0% vs 7000% objetivo). Un plan polarizado debería acumular ~80% del tiempo/TSS en Z1–Z2; aquí casi todo es alta intensidad. Además múltiples sesiones Z4+ en días contiguos/duplicados violan el principio de limitar calidad para permitir recuperación."
- Apropiado: **3/10** — "No es apropiado para el perfil triatlón de Miguel (natación 8, ciclismo 8, carrera 6). Sobrerrepresenta natación (6/8 sesiones) y concentra intensidad en natación y bicicleta, dejando la carrera con solo una sesión intensa (2026-10-06, Z7). Riesgos: sobrecarga por doble alta intensidad el 2026-10-03, falta de días de recuperación/pleno trabajo fácil (0% Z1/Z2), y progresión calculada desde current_ctl=0 (warning) que puede invalidar la intensidad real para un atleta con CTL no nulo."
- Rationale: **2/10** — "La justificación es genérica y contradicha por los datos. Dice 'volumen Z1' y 'sólo 2 sesiones de alta intensidad', pero las asignaciones muestran lo contrario. No explica por qué tantas sesiones de natación ni la elección de Z7/Z8 para sesiones que la narrativa califica de fáciles. Falta detalle reproducible (p. ej. criterio para seleccionar número de sesiones por disciplina, límites por día, control de densidad/intensidad)."
- **Overall: 2/10**
- Punto fuerte: TSS semanal total (416) está dentro del rango objetivo (340–440), y hay intento de combinar calidad + fácil en días dobles (según la intención). El pipeline detectó y reportó advertencias útiles (duplicate date, ramp rate).
- Punto débil: Aplicación incorrecta de zonas (Z7/Z8 en lugar de Z1–Z2 para la mayor parte del volumen), contradicción entre rationale y asignaciones, duplicado de fecha (2026-10-03) con doble sesión de alta intensidad, y falta de equilibrio entre disciplinas.
- **Qué pulir**: Ajustes concretos en prompt / orquestador:
1) Forzar validación de metodología: añadir una regla que verifique %TSS por zona y rechace microciclos que no cumplan 80/20 (ej. mínimo 70% TSS en Z1–Z2 en planes polarizados) o que devuelvan un score de error claro.
2) Mapear y normalizar zonas: asegurar que Z1/Z2 sean consideradas 'fácil' y evitar asignar Z7/Z8 para sesiones de volumen. Verificar que la redacción del rationale se derive automáticamente de las asignaciones reales (no texto libre sin comprobación).
3) Prohibir más de 1 sesión de alta intensidad (Z4+) por día y máximo 2 por semana salvo plan explícito de carga; exigir separación ≥48 h entre sesiones Z4+ en la misma disciplina.
4) Prevenir duplicados de fecha no intencionados: regla que permita doble sesión solo si una es Z1–Z2 y la otra Z4–Z5 y marcarlo explícitamente; si hay dos sesiones Z4+ el mismo día, bloquear la propuesta.
5) Balance por disciplina: plantilla para triatlón que distribuya sesiones (p.ej. 2–3 natación, 2–3 ciclismo, 2–3 carrera) y limite la proporción de TSS atribuible a una sola disciplina.
6) Usar CTL/ATL reales o pedir valor inicial; no asumir current_ctl=0. Añadir chequeos de ramp rate y bloquear rampas críticas (ej. >6–8 TSS/día/sem sin base).
7) Generar rationale estructurado (resumen de %TSS por zona, número de sesiones intensas, spacing entre intensas, objetivo de la microsemana) derivado de los datos para evitar contradicciones.

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 79.8s | **Tokens**: 2899in / 3348out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "fdfa554f-5b58-4d54-9393-74cc31493414",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "fdfa554f-5b58-4d54-9393-74cc31493414",
  "proposal_id": null,
  "assignments": [
    {
      "id": "54e6a51f-9a76-4b8e-a88d-6b81550cbd7a",
      "scheduled_date": "2026-10-16",
      "workout_id": 465,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "48978445-d837-4670-85b4-3e9f8e8c9bb7",
      "scheduled_date": "2026-10-17",
      "workout_id": 478,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "18bf2baf-d961-4155-843c-631e8b369ec9",
      "scheduled_date": "2026-10-18",
      "workout_id": 2104,
      "planned_tss": 52,
      "discipline_code": "carrera",
      "zone_code": "Z7"
    },
    {
      "id": "ef18ae0d-3b88-42a9-a280-6e4628f677d6",
      "scheduled_date": "2026-10-19",
      "workout_id": 424,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "3e6
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `DUPLICATE_DATES: [2026-10-19]`

**Judge**:
- Coherencia: **3/10** — "El plan tiene algunos elementos coherentes (TSS total = 416 está dentro del rango indicado 383–495), pero es internamente inconsistente: duplicado de fecha 2026-10-19 (dos sesiones de natación ese día), múltiples sesiones de alta intensidad (Z7/Z6) agrupadas sin separación adecuada (p. ej. natación Z7 2026-10-16, Z6 10-17, carrera Z7 10-18, dos natación Z7 el 10-19, ciclismo Z6 10-20, natación Z7 10-21 y 10-22), y la explicación en el rationale contradice los assignments (dice “sólo 2 sesiones de alta intensidad” cuando hay 6–7 sesiones Z6–Z7). También hay un aviso de ramp_rate crítico (9.2 TSS/día/sem) y CTL actual=0 sin ajuste. Estos errores rompen la coherencia práctica del microciclo."
- Metodología: **2/10** — "No respeta 80/20 polarizada. La distribución real según warnings: Z7 ≈75%, Z6 ≈25%, y Z1–Z3 = 0%. Para polarized_80_20 esperar ~80% Z1–Z2 y ~20% Z3+. Aquí no hay sesiones de Z1/Z2 (p. ej. recuperación fácil) — incluso las nataciones están en Z7/Z6. El plan incumple la regla básica de zona y además los warnings muestran desviaciones enormes (Z1 desvío 2000%, Z2 desvío 7000%)."
- Apropiado: **2/10** — "No encaja con el perfil triatlón y niveles del atleta (natación 8, ciclismo 8, carrera 6). El microciclo está descompensado: 6 de 8 sesiones son natación (2026-10-16, 10-17, 10-19 x2, 10-21, 10-22), sólo 1 ciclismo (10-20) y 1 carrera (10-18). Un triatleta no debería recibir predominancia tan elevada de natación en un microciclo general. Además la intensidad y frecuencia de sesiones Z6–Z7 son excesivas para cualquier nivel sin periodización previa y separaciones insuficientes (>48h no respetadas entre todas las sesiones duras)."
- Rationale: **2/10** — "El rationale es engañoso y poco fiable: afirma 'sólo 2 sesiones de alta intensidad' y que el resto son en versión fácil/Z1, pero el listado muestra la mayoría en Z6–Z7. No explica decisiones clave (por qué priorizar natación, cómo se eligieron workouts específicos, cómo se controla la fatiga o el CTL desde 0). Es genérico y contradice los datos del plan."
- **Overall: 2/10**
- Punto fuerte: TSS total (416) cae dentro del rango de carga declarado (383–495) y hay algún intento de espaciar intensidades (advertencia menciona separación >48h para dos sesiones duras), lo que indica control de volumen bruto.
- Punto débil: Distribución de zonas y balance de disciplinas están gravemente equivocadas: ausencia total de trabajo Z1–Z2, exceso de Z6–Z7 y sesgo desproporcionado hacia natación; además hay duplicado de fecha y contradicciones entre rationale y assignments.
- **Qué pulir**: Cambiar la lógica del orquestador/prompt para imponer restricciones explícitas: 1) Aplicar regla de distribución de zonas para polarized_80_20 (ej. ≥75% TSS en Z1–Z2, ≤25% en Z3+ con tolerancia), y filtrar/convertir workouts para que las sesiones seleccionadas correspondan a su versión fácil si se requieren Z1/Z2. 2) Forzar un mínimo y máximo de sesiones por disciplina por microciclo (p. ej. equilibrio natación/ciclismo/carrera acorde a objetivo triatlón; no más del 50% de sesiones en una sola disciplina salvo fase específica). 3) Bloquear duplicados de fecha y limitar a máximo 2 sesiones Z4+ por microciclo con separación mínima de 48 h; si se proponen >2 o sin separación, marcar como invalid. 4) Requerir input de CTL/ATL actuales (o asumidos) y aplicar reglas de ramp_rate (máx aumento X%/sem o TSS/día) para evitar ramp_rate crítico. 5) Verificar coherencia entre rationale y assignments (resumen automático de zona/distribución y discrepancias). 6) Añadir validación final que compare zone_code de cada workout con la zona objetivo metodológica y sustituya por versión compatible o rechace la selección.

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 37.5s | **Tokens**: 461in / 583out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "942756cb-a9a6-4801-94db-f23496fc6370",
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
  "proposal_id": "a6f78148-3f9c-4e9c-8a07-0724a6d6e6a9",
  "mesocycle_id": "942756cb-a9a6-4801-94db-f23496fc6370",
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
  "rationale": "El patrón 3+1 es apropiado en fase general porque permite acumular volumen e intensidad de forma progresiva durante tres semanas para inducir adaptaciones aeróbicas y de resistencia, y luego una semana de recuperación pa
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**:
- Coherencia: **5/10** — "Hay una progresión lógica 3+1 (dos semanas crecientes y una de pico antes de recuperación) y los multiplicadores (0.7 / 0.85 / 1 / 0.5) coherentemente mappean a los TSS (386, 469, 551, 276). Sin embargo falta información operativa clave: microcycle_ids está vacío (plan no ejecutable en estructura de sesiones), no hay desglose por disciplina ni por zona. Además la semana 1 baja ~15% respecto a un supuesto semanal de referencia y la semana 3 sube ~21% (cambios bruscos). Cálculos rápidos vs CTL: CTL 65 ≈ TSS semanal de ~65*7=455; las semanas propuestas son: 386 (-15%), 469 (+3%), 551 (+21%), 276 (-39%). Es internamente consistente pero demasiado abstracto y con variaciones semanales muy amplias."
- Metodología: **3/10** — "Declara 80/20 polarizada pero no hay ninguna distribución de zonas (Z1/Z2 vs Z3+) por semana ni por deporte; por tanto no se puede verificar el cumplimiento del principio. Además la semana de IMPACTO (551 TSS) sugiere mucho volumen/intensidad que, si no está claramente polarizado, puede derivar en sesiones de alta intensidad no compatibles con 80/20. Falta detalle (número/longitud de sesiones en Z1 vs Z4-Z5) y criterios para asegurar ~80% de TSS en zona baja."
- Apropiado: **4/10** — "El patrón 3+1 es adecuado para fase general, y las cargas muestran intención de progresión, pero no está ajustado al perfil del atleta: CTL objetivo 75 en un mes (4 semanas) desde 65 es poco realista sin mantener un TSS medio sustancialmente mayor y constante; además el atletatl tiene carrera más débil (6) y no hay distribución por disciplina para priorizar la mejora de running. La semana 3 (551 TSS) es bastante alta respecto al historial (≈ +21%) y la semana 4 reduce demasiado (≈ -39%), lo que puede limitar la ganancia de CTL y adaptaciones específicas. En resumen: metodología de carga general ok, pero inapropiada en magnitud y falta especificidad por deporte y zonas."
- Rationale: **4/10** — "La justificación es genérica y describe bien el motivo del 3+1, pero no explica decisiones clave: por qué esos valores absolutos de TSS (base usada), cómo se relacionan con CTL objetivo 75, cómo se distribuye el TSS entre natación/ciclismo/carrera ni cómo se garantiza la polarización 80/20. Tampoco hay límites de incremento semanal (p.ej. % máximo) ni consideraciones de riesgo de lesión por exceso de volumen en ciclismo o carga en carrera para un corredor nivel 6."
- **Overall: 4/10**
- Punto fuerte: Estructura 3+1 clara con progresión tentativa y multiplicadores explícitos que producen TSS por semana coherentes entre sí (386 → 469 → 551 → 276).
- Punto débil: Falta total de granularidad operativa: no hay microciclos/sesiones, no hay distribución por zonas ni por disciplina, y el CTL objetivo/tiempo no está fundamentado; la variabilidad semanal es muy alta (especialmente el pico y la recuperación).
- **Qué pulir**: Pedir al orquestador que entregue: 1) microcycle_ids y plantillas de microciclo (sesiones diarias) por semana; 2) desglose de TSS por disciplina y por zona (Z1/Z2 vs Z3+) para cada semana, asegurando ~80% TSS en zona baja; 3) la base usada para calcular los multiplicadores (explicitar TSS referencia = 551/1, etc.) y un modelado de CTL (proyección semanal) que muestre si realmente se alcanza CTL 75 y en cuánto tiempo; 4) límites de incremento razonables (p.ej. no más de +10–15% TSS semanal sostenido, y máximo +20% solo en picos controlados), y 5) ajuste de la duración del mesociclo si el objetivo CTL requiere >4 semanas (sugerir 6–8 semanas) o reducir objetivo CTL para 4 semanas. También añadir una comprobación automática para priorizar trabajo de carrera dada la debilidad relativa (carrera 6/10).

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 45.7s | **Tokens**: 545in / 507out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "070baa1a-c4f7-4231-8428-11f502ece192",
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
  "proposal_id": "f167ec67-8740-47d8-9d01-3c082bda0269",
  "mesocycle_id": "070baa1a-c4f7-4231-8428-11f502ece192",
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
- Coherencia: **6/10** — "El plan sigue el esquema 4+1 (4 semanas con carga seguida de 1 semana de recuperación) y los multiplicadores (0.7/0.85/0.85/1/0.5) son consistentes entre sí. Sin embargo hay inconsistencias prácticas: semanas 2 y 3 repiten exactamente 531 TSS sin progresión intersemana, la semana de IMPACTO (625 TSS) supone un pico muy pronunciado (+18% sobre 531 y +43% sobre 437) que puede ser excesivo; la semana de REC queda en 312 TSS (exactamente 50% del pico) que puede no ser suficiente para una recuperación real tras 625 TSS. Además microcycle_ids está vacío, por lo que no hay microciclos definidos ni sesiones, lo que dificulta la ejecución operativa y la verificación de consistencia a nivel sesión-por-sesión. Tampoco hay proyección explícita de CTL (cómo se espera pasar de 70 a 85)."
- Metodología: **4/10** — "Se declara 80/20 polarizado pero el plan no presenta desglose por zonas (Z1/Z2 vs Z3+), ni % de TSS por zona ni distribución por sesión, por lo que no hay evidencia de que respete el principio 80/20. Los multiplicadores de intensidad solos no garantizan polarización: un 4+1 con mucho volumen pero sin claridad de que el 80% sea baja intensidad puede fácilmente volverse excesivamente intensivo. Además el pico de 625 TSS sugiere acumulación de intensidad que, si no se programa como acumulación mayoritariamente en Z1/Z2, incumpliría la filosofía polarizada."
- Apropiado: **4/10** — "Miguel tiene buen nivel en natación y ciclismo (8) y algo menor en carrera (6), CTL actual 70 y objetivo 85. Las semanas de 531–625 TSS son elevadas para un CTL de 70 y especialmente riesgosas para la disciplina con menor nivel (carrera): un aumento brusco y picos altos aumentan riesgo de sobreuso/lesión. La progresión no es claramente escalonada para una subida de CTL de +15 en un mesociclo de 8 semanas (no hay proyección semanal de CTL ni justificación numérica). Tampoco hay asignación por deporte (swim/bike/run/brick), sesiones clave ni limitaciones individuales (por ejemplo carga de carrera reducida por nivel 6). En resumen, el volumen podría ser ejecutable por un triatleta muy experimentado pero falta ajuste fino para seguridad y especificidad de Miguel."
- Rationale: **3/10** — "La justificación incluida es genérica: explica por qué 4+1 es un buen patrón general, pero no explica por qué los TSS semanales concretos (437/531/531/625/312...) fueron escogidos, ni cómo esos números llevan a CTL 85 desde 70. No hay cálculo de carga crónica/agotamiento, ni reparto por zonas ni por deporte, ni criterios para el tamaño del pico ni para la magnitud de la recuperación. Falta justificación de las elecciones de multiplicador y de por qué la REC se fija en 0.5 en vez de otro valor."
- **Overall: 4/10**
- Punto fuerte: Estructura clara 4+1 aplicada a 8 semanas: intenta combinar progresión, un pico de impacto y una semana de recuperación, lo que es correcto como principio general.
- Punto débil: Ausencia de desglose por zonas y por disciplina, picos de TSS muy altos sin justificación numérica ni límites de seguridad, y falta de microciclos/sesiones que hagan el plan ejecutable.
- **Qué pulir**: En la lógica/prompt pedir explícitamente: 1) desglose semanal por zonas (porcentaje y TSS en Z1-Z2 vs Z3+ para comprobar 80/20), 2) split por disciplina (swim/bike/run/brick) y número de sesiones por deporte, 3) microciclos y plantilla de sesiones (series, duraciones, objetivos de sesión), 4) proyección semanal de CTL/ATL/TSB con la fórmula usada para demostrar cómo se llega de 70 a 85, 5) límites de aumento intersemanal (p. ej. no >10% TSS aumento semanal sostenido y picos máximos acotados, o regla ACWR), 6) definir cómo se mapean los intensity_multipliers a zonas (ej. 0.7 -> mayormente Z1-Z2 con X h HIIT reducido), y 7) ajustar recuperación a un 30–50% del volumen medio de carga en vez de tomar 50% del pico si la semana anterior fue un pico extremo. Con esas instrucciones el orquestador deberá generar TSS por semana compatibles con 80/20, con un pico razonable y con microciclos ejecutables y un cálculo claro de la evolución del CTL.

---

### S8 — Meso 3 semanas 2+1 — ciclo corto edge case

**Tags**: meso, 3-semanas, 2+1, edge
**Modo**: meso | **Latencia**: 36.3s | **Tokens**: 440in / 817out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "d8692e0e-fddc-40d1-b4b4-28c128c50dea",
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
  "proposal_id": "05b4823f-d971-489a-a0c4-a56189c04f91",
  "mesocycle_id": "d8692e0e-fddc-40d1-b4b4-28c128c50dea",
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
  "rationale": "El patrón 2+1 es apropiado en la fase general porque acumula dos semanas de estímulo (CARGA + IMPACTO) para desarrollar resistencia y capacidad de trabajo antes de una semana de recuperación. La progresión 334 → 478 → 239 TSS respeta los multiplicadores (x0.7, x1, x0.5), generando carga acumulativa y una reducción suficiente para consolidar adaptación y evitar sobr
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**:
- Coherencia: **6/10** — "El mesociclo es internamente consistente: las TSS 334 → 478 → 239 son coherentes con los multiplicadores 0.7, 1 y 0.5 (0.7×478≈334; 0.5×478≈239) y siguen el patrón 2+1 declarado. Sin embargo faltan microcycle_ids y no hay desglose por sesiones, por lo que no se puede comprobar distribución diaria ni continuidad entre microciclos."
- Metodología: **3/10** — "Se declara 80/20 polarizado pero el plan no incluye ninguna distribución de zonas (porcentaje Z1/Z2 vs Z3+), ni sesiones tipo para justificar el cumplimiento del 80/20. Sin evidencia de contenido de intensidad, la metodología queda ignorada en la práctica."
- Apropiado: **5/10** — "Para un atleta con CTL 60 y niveles altos en natación y ciclismo (8/8) y carrera 6, una meso 2+1 con pico semanal de 478 TSS puede ser factible para progresar a CTL 65, pero sin modelado de CTL/ATL, sin límite de horas por disciplina y sin conocer tolerancia individual, el plan es arriesgado. La semana de recuperación al 50% es adecuada, pero falta repartir TSS entre natación/ciclismo/carrera y determinar sesiones clave."
- Rationale: **4/10** — "La justificación es correcta a nivel general (2 semanas de estímulo y 1 de recuperación) pero es genérica: no explica por qué el pico absoluto se fijó en 478 TSS, cómo esto impacta el CTL hasta 65, ni cómo se cumplirá el 80/20. No hay criterios específicos para progresión, intensidades objetivo ni manejo de riesgo."
- **Overall: 5/10**
- Punto fuerte: Claridad del patrón 2+1 y coherencia interna de los multiplicadores/TSS (usar 0.7/1/0.5 con un pico definido). El plan entrega un esquema simple y ejecutable a nivel macro.
- Punto débil: Falta de detalle operacional: no hay distribución por zonas, por disciplina, ni microcycle_ids; la metodología declarada (80/20) no se evidencia; ausencia de modelado de CTL/ATL y de límite de carga según tolerancia del atleta.
- **Qué pulir**: Pedir al orquestador en el prompt que devuelva además: (1) desglose por zona por semana (%Z1-Z2 vs Z3+) para verificar 80/20; (2) reparto de TSS/horas por disciplina (natación/ciclismo/carrera) y número de sesiones por semana; (3) IDs/plantillas de microciclos con sesiones ejemplo; (4) cálculo estimado de evolución del CTL (modelo de 42 días) mostrando que CTL sube de 60 a 65 con los TSS propuestos; (5) límites máximos realistas para pico semanal basados en CTL actual (p. ej. no superar ~8–10 h de entrenamiento de alta calidad para este atleta) y comprobación de monotony/strain. También forzar que el plan incluya al menos un paso que verifique aplicabilidad (tiempo disponible por semana) y un pequeño plan de sesiones de ejemplo para la semana de IMPACTO que muestre cumplimiento del 80/20.

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 41.8s | **Tokens**: 1347in / 1236out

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
  "periodization_id": "3154f424-cefd-4417-9281-ad8b661d1099"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "fe5e3067-185d-46ab-b50c-c3a3ab19d719",
  "periodization_id": "3154f424-cefd-4417-9281-ad8b661d1099",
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
- Coherencia: **6/10** — "La estructura macro es lógica: 24 semanas distribuidas en base (10w), build (8w), peak (4w) y taper (2w) y las fechas encajan (inicio 2026-08-10 a 2027-01-24). Hay progresión aparente hacia un pico previo al evento. Sin embargo hay inconsistencias operativas que perjudican la coherencia práctica: el informe muestra múltiples advertencias de desviación de carga (semanas 13, 14, 15, 17–24 con desvíos y deloads faltantes) y picos con TSS ratio por debajo del esperado (semanas 14, 19, 24). Además la ausencia de zonas en las sesiones (zone_distribution: 0) impide verificar si la intensidad progresa coherentemente dentro de cada mesociclo. Finalmente, el catálogo de bloques no coincide (múltiples block_id fuera del catálogo), lo que hace que el plan no sea ejecutable tal como está."
- Metodología: **4/10** — "Se declara metodología 80/20 polarizada, y la justificación menciona conservar ese principio, pero no hay trazabilidad: quality_breakdown marca zone_distribution = 0 y una advertencia explícita '[quality:zone_distribution:warning] Ninguna sesión tiene zona identificable; no se puede evaluar distribución.' Sin información de distribución por zonas (o por disciplina) no es posible confirmar cumplimiento de 80/20. Además las advertencias de patrón de carga (picos con TSS ratio 50–70% y deloads faltantes) contradicen la aplicación rigurosa de un plan polarizado controlado. En resumen, la intención metodológica está pero la ejecución y la verificación fallan."
- Apropiado: **5/10** — "El horizonte (24 semanas) es apropiado para un Ironman A el 2027-01-15 y la progresión CTL buscada (65 → 90) es ambiciosa pero potencialmente alcanzable en ese plazo para un atleta entrenable. Las duraciones de mesociclos (10/8/4/2) son razonables para construir base y especificidad. No obstante hay problemas prácticos: no hay objetivos de TSS semanales/mesociclos ni distribución por natación/ciclismo/carrera pese a los niveles distintos (nat y cicl 8, carrera 6). Las advertencias sobre deloads faltantes (p. ej. semanas 15 y 20) y picos suboptimales reducen seguridad y sostenibilidad. Además la falta de bloques válidos en el catálogo impide implementar el plan para este atleta."
- Rationale: **4/10** — "La rationale incluida es muy genérica (habla de progresión, 4+1/3+1, concentración de intensidad y taper) pero no aporta detalles operativos útiles: no cuantifica objetivos TSS/semana ni CTL objetivo por mesociclo, no especifica la proporción 80/20 por disciplina ni qué semanas son de alta intensidad vs volumen puro. Tampoco explica decisiones concretas ante las desviaciones detectadas (p. ej. qué ajustar en semanas 13–24). Para un coach la justificación queda incompleta."
- **Overall: 5/10**
- Punto fuerte: Estructura macro bien diseñada: mesociclos, fechas y duración suman 24 semanas con patrón progresivo (base → build → peak → taper), apropiado para preparar un Ironman A.
- Punto débil: Falta total de información de zonas y fallas de catálogo (múltiples block_id fuera del catálogo) que hacen el plan inejecutable y no permiten verificar cumplimiento del 80/20; además hay advertencias concretas de deloads/picos inconsistentes.
- **Qué pulir**: Solicitar en el prompt/orquestador (1) que todas las sesiones incluyan zonas (Z1–Z5) y minutos/TSS por zona y por disciplina para poder validar 80/20; (2) que el plan entregue objetivos numéricos claros: TSS semanal objetivo, TSB/ATL/CTL proyectados al final de cada mesociclo y la ganancia esperada por mesociclo; (3) validación previa a la generación para asegurar que block_id referenciados existan en el catálogo (o caídas a bloques alternativos válidos); (4) reglas para garantizar deloads obligatorios (por ejemplo cada 3–4 semanas según patrón 4+1/3+1) y límites máximos de variación de carga por semana (p. ej. <15–20% semana a semana) y detección/ corrección automática de picos con TSS ratio <80% vs esperado; (5) pedir desglose 80/20 por tiempo y por TSS por disciplina (swim/bike/run) y comprobantes de distribución por mesociclo. Estos cambios forzarían salidas con distribución de zonas, TSS semanales y bloques válidos, mejorando la ejecutabilidad y la auditabilidad del plan.

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 50.9s | **Tokens**: 1077in / 1562out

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
  "periodization_id": "049e9026-625e-44c1-9f1c-78563c6a2f25"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "21bd3eaf-80f4-4b3c-ab00-0f1cdb29a1b1",
  "periodization_id": "049e9026-625e-44c1-9f1c-78563c6a2f25",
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
- Coherencia: **4/10** — "La propuesta usa una secuencia clásica (base→build→peak→taper) y patrones 4+1→3+1→2+1, pero tiene inconsistencias importantes: las fechas no encajan con el input (periodización inicia 2027-02-16 en el input pero el primer mesociclo comienza 2027-02-22), el taper termina el 2027-05-16 que excede tanto la fecha de evento (2027-05-04) como la fecha de fin dada (2027-05-11). Además hay varias advertencias de desviaciones de carga (Sem. 8, 9, 10, 12) y mensajes críticos de catalog_match (múltiples block_id fuera del catálogo). La ausencia de información zonal ("Ninguna sesión tiene zona identificable") impide verificar coherencia entre sesiones, TSS y distribución de intensidad."
- Metodología: **3/10** — "Se declara 80/20 polarizada, pero la salida no contiene ninguna sesión con zonas identificables (zone_distribution: 0) por lo que no hay forma de comprobar cumplimiento. El razonamiento textual afirma compatibilidad con 80/20, pero sin TSS por zona ni por semana esto es solo afirmación. Además hay warnings sobre patrones de carga (deload faltante en semana 10, desvíos 15–35%) que comprometen una distribución polarizada estable."
- Apropiado: **5/10** — "La estructura macro (5+3+2+2 = 12 semanas) es adecuada para preparar un 70.3 y la progresión de CTL (75 → 88) es ambiciosa pero plausible en 12 semanas si la carga está bien dosificada. Sin embargo: (1) falta detalle por disciplina (natación/ciclismo/carrera) pese a niveles distintos (swim/cycle 8, run 6), (2) no hay microciclos ni TSS semanales para juzgar el aumento real de carga, (3) la mala validación de bloques y la inconsistencia de fechas/taper reducen la ejecutabilidad práctica."
- Rationale: **5/10** — "La justificación es correcta en términos generales (progresión base→build→peak→taper; alternancia carga/recuperación), pero demasiado genérica. No explica por qué 5/3/2/2 semanas fueron elegidas para este atleta concreto, no aporta cifras (TSS semanales, distribución 80/20 por deporte), ni criterios para sesiones clave (ej. sesiones largas de ciclismo, bricks específicos para compensar menor nivel en carrera). Además el texto afirma que el ramp rate es seguro pero no muestra la proyección CTL/TSS que respalde esa afirmación."
- **Overall: 4/10**
- Punto fuerte: Estructura macro clásica y sensata (base→build→peak→taper) y enfoque de loading_pattern coherente con un aumento de CTL buscado; el plan reconoce la necesidad de deloads y ventanas de carga controlada.
- Punto débil: Falta total de información por zonas y validación de bloques (catalog_match críticos), plus desajustes de fechas (taper termina después del evento) que impiden convertir la propuesta en un plan ejecutable.
- **Qué pulir**: Ajustar la lógica del orquestador / prompt para que: 1) Verifique y haga coincidir las fechas con el input (usar start_date exacto y asegurar end_date >= event_date; hacer que el taper finalice en la fecha del evento y no la exceda). 2) Exigir salida con sesiones etiquetadas por zona (Z1–Z5) y TSS por sesión; agregar un resumen semanal de TSS por zona y por disciplina para comprobar 80/20 (permitir tolerancia ±5%). 3) Validar block_id contra el catálogo antes de aceptar la propuesta; si un block_id no existe, generar un bloque alternativo con ID temporal y descripción completa (objetivo, duración, zonas, TSS estimado) o fallar la generación. 4) Incluir proyección semanal de CTL/ATL/TSB y TSS objetivo por semana para justificar ramp rate (mostrar CTL final esperado). 5) Forzar patrones de deload coherentes con los "X+1" declarados y corregir las semanas con desviaciones (semanas 8–12 según warnings). 6) Añadir microciclo ejemplo (7 días) por fase que muestre sesiones clave por deporte y %TSS por zona para que un coach pueda evaluar metodología 80/20 y especificidad para la debilidad en carrera.

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 52.0s | **Tokens**: 977in / 1738out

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
  "periodization_id": "bf20ae28-9a4b-4453-b879-095bacad1fd9"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "0b27dc3d-b8c9-4a74-9a99-c96f26e4fe0c",
  "periodization_id": "bf20ae28-9a4b-4453-b879-095bacad1fd9",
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
- Coherencia: **4/10** — "El macrociclo tiene una estructura clara (base 5s, build 1s, peak 1s, taper 1s) y la justificación menciona 80/20, pero hay varias incoherencias prácticas: las fechas propuestas (inicio 2027-09-06, fin 2027-10-31) no encajan exactamente con el input (start_date 2027-09-04, end_date 2027-10-30). El informe de calidad es contradictorio: quality_score 98 a pesar de múltiples advertencias críticas (catalog_match) y zone_distribution = 0. No hay TSS por semana ni detalle de sesiones; además hay avisos de desvío de carga (semana 7: 15%, semana 8: 35%) que no se resuelven. En resumen, el esqueleto es lógico pero los datos operativos y las validaciones son inconsistentes o faltantes."
- Metodología: **3/10** — "Se declara 80/20 y la narrativa sugiere una base aeróbica larga, pero no hay información de zonas por sesión ni distribución cuantificada; zone_distribution = 0 impide verificar cumplimiento real del polarizado. No hay porcentaje de tiempo TSS/Zonas ni sesiones marcadas como Z1/Z2 vs Z3+; por tanto la metodología no está aplicada de forma verificable. Además, sesiones de calidad están comprimidas en solo 2 semanas (build+peak) lo que tiende a concentrar la carga de intensidad, potencialmente violando el principio de acumulación progresiva del polarizado."
- Apropiado: **4/10** — "La duración total (≈8 semanas hasta la carrera del 23/10) es compatible con un microciclo corto para afinar forma en 10k, y la fase base de 5 semanas puede sostener acumulación para un CTL 55→65. Sin embargo: el build de 1 semana y peak de 1 semana son demasiado cortos para añadir calidad específica de carrera sin aumentar riesgo de fatiga y lesión; el plan no especifica distribución sesional por deporte (dado que Miguel es triatleta con nat y ciclismo 8 y carrera 6, debería priorizar la cantidad y calidad de carrera en las últimas 3-4 semanas). La ausencia de TSS, zonas y bloques válidos (catalog_match críticos) hace el plan no ejecutable en práctica."
- Rationale: **3/10** — "La explicación textual es genérica: 'base de 5 semanas para acumulación', 'semanas cortas de build y peak concentran la calidad', 'taper reduce fatiga'. No aporta métricas concretas (objetivos TSS semanales, % de TSS en Z1-2 vs Z3+, ritmo objetivo en 10k, cómo se traducen las adaptaciones a CTL=65). Tampoco se explica por qué el build/peak tan cortos serán suficientes ni cómo se mitigarán los avisos de desvío de carga."
- **Overall: 4/10**
- Punto fuerte: Estructura macro clara (base → build → peak → taper), con ventana temporal que coloca la carrera en el pico previsto; la narrativa reconoce la filosofía 80/20 y el objetivo de elevar CTL.
- Punto débil: Faltan datos operativos esenciales: no hay zonas por sesión, no hay TSS semanales ni proyección de CTL, y hay múltiples referencias a bloques de catálogo inválidos. Esto hace el plan no verificable ni ejecutable.
- **Qué pulir**: Ajustes concretos en el prompt / lógica del orquestador para mejorar este caso:
1) Obligar a salida: generar por cada semana TSS total y TSS por zona (Z1/Z2 vs Z3+), y verificar que el 80/20 polarizado cumple (aprox. 75–85% TSS en Z1-2, 15–25% en Z3+). Si no, marcar fallo crítico. 
2) Validación de catálogo: antes de aceptar un plan, comprobar que todos los block_id propuestos existen en el catálogo; si no, devolver error o sugerir bloques alternativos del catálogo. Incluir lista de block_id válidos en la solicitud o permitir fallback automático. 
3) Fechas y límites: forzar que el primer phase.start_date esté dentro de ±2 días del input.start_date y que phase.end_date ≤ input.end_date; si hay desajuste, justificarlo numéricamente o ajustar automáticamente. 
4) Proyección de CTL: requerir un objetivo semanal de CTL/TSS y mostrar la curva prevista (p. ej. CTL por semana) para validar si 55→65 en 8 semanas es plausible; incluir supuestos (CTL ramp rate, decay, IF/ATL). 
5) Profundizar en la especialización por deporte: para un triatleta con un objetivo 10k, forzar distribución sesional multi-deporte indicando % de TSS por deporte por semana y priorizar sesiones de carrera en el mes final (mín. 2 semanas de build específico). 
6) Duración mínima de build: impedir builds de 1 semana para mejoras de calidad aeróbica/velocidad; recomendar mínimo 2–3 semanas (o explicar por qué 1 es suficiente con métricas). 
7) Output detallado de sesiones: pedir generación de plantilla semanal con número de sesiones, duración, intensidad objetivo (zona) y TSS estimado por sesión para que un coach pueda ejecutar/ajustar. 
8) Consistencia de calidad scoring: si hay warnings/critical (catalog_match, zone_distribution), el quality_score no debe aparecer como 98; implementar reglas que degraden la puntuación global ante fallos críticos y reporten claramente las razones cuantitativas.

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 42.5s | **Tokens**: 1156in / 1627out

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
  "proposal_id": "cfc338b9-a28e-4e00-b76a-e32c07454635",
  "periodization_id": "bea6495b-919a-45b1-89bd-7a320916a878",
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
- Coherencia: **5/10** — "El plan tiene una estructura básica lógica (base 5w, build 8w, peak 1w, taper 1w) y objetivos de CTL claros, pero presenta incongruencias operativas: empieza el 2028-03-27 mientras el input indica start_date 2028-03-22 (5 días perdidos); las semanas reportan múltiples desvíos de carga (advertencias: semanas 8,9,10,13,14,16) y el patrón de carga '4+1'/'3+1' no se demuestra con TSS semanales publicadas. Peor, el taper (2028-07-03–07-09) sitúa la carrera olímpica (2028-07-05) dentro de la semana de taper en vez de finalizar en la fecha del evento. Además no hay TSS semana por semana ni distribución por zonas para validar la progresión."
- Metodología: **3/10** — "Se declara 80/20 polarizada, pero no hay sesiones con zonas identificadas (quality_breakdown.zone_distribution = 0 y warning explícito). Por tanto no es posible verificar si ~80% en Z1-Z2 y ~20% en Z3+ se cumple. También hay múltiples desviaciones de loading_pattern y pico/deloades no consistentes (warnings en semanas 9,10,14,16). Sin datos zonales y sin bloques catalogados (múltiples 'block_id fuera del catálogo'), el cumplimiento metodológico no puede garantizarse."
- Apropiado: **4/10** — "La intención de posicionar el 5k (17-may) como un objetivo B en el bloque de build y priorizar el Olympic (05-jul) es correcta. El CTL objetivo (+12, de 70 a 82) es razonable para 15–16 semanas si la progresión de carga está bien dosificada, pero el plan comienza tarde (5 días) y suma 15 semanas frente al periodo input (~16 semanas). El pico de sólo 1 semana antes del taper para un objetivo olímpico es demasiado corto; normalmente se recomienda 1–2 semanas de race-specific peak y una taper que concluya en la fecha de la carrera. Las advertencias de catalog_match críticas hacen el plan inejecutable tal como está."
- Rationale: **3/10** — "La justificación es genérica: afirma 'progresión controlada', 'respeta 80/20' y 'ramp rate diario 0.75' sin aportar métricas verificables (no hay TSS semanales, no hay desglose zonal, no hay proyección semanal de CTL). Además afirma que el 5k está en una semana de impacto y que el pico/taper dejarán al atleta fresco para el Olympic, pero las fechas muestran que el Olympic cae dentro del taper y el peak es extremadamente corto; la explicación no aborda las advertencias de loading_pattern ni los errores de catálogo."
- **Overall: 4/10**
- Punto fuerte: Estructura macro coherente: fases base→build→peak→taper y priorización de objetivos (5k en build, Olympic como A). El objetivo de CTL (+12) es alcanzable en el horizonte si la ejecución y distribución se corrigen.
- Punto débil: Falta de datos operativos críticos: no hay sesiones con zonas, no hay TSS semanales ni bloques validados en el catálogo (múltiples block_id fuera del catálogo). Además la sincronización de peak/taper con la fecha del Olympic es incorrecta.
- **Qué pulir**: Cambiar el orquestador/prompt para forzar y validar los siguientes requisitos antes de aceptar una propuesta: 1) exigir que la periodización comience exactamente en input.start_date (o justificar cambio); 2) generar TSS semanal y proyección de CTL semana a semana; 3) incluir distribución por zonas (por sesión o por semana) y un resumen 80/20 comprobable; 4) garantizar que la taper finalice en la fecha del evento A (o inmediatamente el día anterior), y que el periodo de peak tenga 1–2 semanas específicas para un objetivo olímpico; 5) validar block_id contra el catálogo y rechazar propuestas con asignaciones no mapeadas (listar mismatches); 6) añadir controles de coherencia de loading_pattern (esperado vs real TSS ratio) y emitir errores críticos (no sólo warnings) si la desviación excede umbrales definidos.

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 45.0s | **Tokens**: 970in / 1032out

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
  "periodization_id": "28c4639d-9fca-4849-9efb-e7fdef708f62"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "6ad9d5f5-9884-46bd-9d32-255dd85a98ce",
  "periodization_id": "28c4639d-9fca-4849-9efb-e7fdef708f62",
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
  "rationale": "El plan prioriza una reducción controlada de carga (ramp rate negativo) adecuada para un atleta N8 que busca bajar CTL hacia 50 durante el offseason, manteniendo el patrón 80/20 polarizado. El mesociclo de mantenimiento de 9 semanas en 3+1 permite conservar capac
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**:
- Coherencia: **4/10** — "Hay incoherencias internas importantes. El plan propone 9 semanas de "maintenance" (2028-10-08 a 2028-12-09) + 1 semana de taper (2028-12-10 a 12-16), lo cual es razonable para un objetivo de reducción de CTL, y declara un ramp rate negativo (-3.00 TSS/día) compatible con bajar CTL de 80 a ~50. Sin embargo el output muestra señales contradictorias: quality_score 98 frente a múltiples advertencias críticas (catalog_match: 10 bloques fuera del catálogo) y zone_distribution = 0 / warning "Ninguna sesión tiene zona identificable". Además no se entregan TSS semanales, ni distribución por zonas o por disciplina. Por tanto aunque las fechas y el patrón 3+1 / 2+1 son coherentes a alto nivel, la propuesta no es internamente ejecutable ni verificable por falta de datos esenciales (bloques no mapeados, ausencia de zonas)."
- Metodología: **3/10** — "Se declara metodología 80/20 polarizada, y el razonamiento textual la menciona. Pero no hay sesiones etiquetadas por zona y el quality_breakdown muestra zone_distribution: 0 y la advertencia explícita de que no se puede evaluar la distribución. Sin zonas no hay forma de comprobar cumplimiento ~80% Z1-Z2 / ~20% Z3+. Además no hay desglose por deporte (natación/ciclismo/carrera) ni frecuencia de sesiones intensas por semana más allá de una nota textual que "debe incluirse ≥1 sesión de alta intensidad por semana". En la práctica la metodología no está implementada ni verificada."
- Apropiado: **5/10** — "Estructura macro (maintenance 9 sem con 3+1 y taper 1 sem 2+1 antes del sprint del 10-dic) encaja con un plan de offseason orientado a reducir CTL de 80 a 50. El ramp rate reportado (-3.00 TSS/día ≈ -21 TSS/sem) es consistente con una caída de CTL de ~30 en 9 semanas y es alcanzable si el atleta reduce volumen. Sin embargo: 1) la bajada es sustancial y puede comprometer velocidad en la prueba si no se preserva intensidad neuromuscular, especialmente porque la carrera es la más débil (nivel 6); el plan menciona esto pero no detalla cómo (frecuencia e intensidad concretas). 2) Los fallos críticos de catalog_match (bloques 100..900,101 fuera del catálogo) impiden ejecutar el plan en la infraestructura del coach/atleta. 3) Falta TSS semanal, distribución por deporte y sesiones concretas. Por esto es apropiado en concepto, pero poco práctico sin correcciones."
- Rationale: **5/10** — "La explicación es correcta a nivel macro: pretende detraining controlado para reducir CTL y mantiene la intención de un bloque de mantenimiento con recuperación (3+1) y un taper corto. No obstante el rationale es genérico y no cuantifica decisiones clave: no justifica por qué 9 semanas (vs. p.ej. 6), no ofrece proyecciones semanales de CTL/TSS, no especifica cómo se mantiene el 80/20 en la práctica ni qué sesiones altas concretas se mantendrán (frecuencia, duración, objetivos por disciplina). Además hay inconsistencia: el texto afirma que se mantiene 80/20, pero el informe técnico señala que no hay zonas identificables. En resumen, razonamiento estratégico presente pero faltan datos operativos y coherencia con las advertencias."
- **Overall: 4.25/10**
- Punto fuerte: La estructura macro (mesociclo de maintenance 3+1 de 9 semanas seguido de un taper 2+1) es lógica para un offseason cuyo objetivo es bajar CTL; el plan reconoce la necesidad de mantener al menos una sesión de alta intensidad semanal para preservar adaptaciones.
- Punto débil: Falta de ejecución práctica: ausencia de sesiones etiquetadas por zona (imposible verificar 80/20), múltiples bloques referenciados fuera del catálogo (catalog_match críticos) y ausencia de TSS semanales/por disciplina, lo que hace el plan no implementable y genera contradicción con el alto quality_score.
- **Qué pulir**: Cambiar la lógica del orquestador y/o el prompt para forzar validaciones y salidas concretas: 1) exigir etiquetado de zonas en cada sesión y un desglose semanal de TSS y % por zona (verificación automática 80/20); 2) requerir mapeo obligatorio a bloques existentes en el catálogo o fallback a plantillas genéricas válidas; 3) añadir salida obligatoria con proyección semanal de CTL/ATL/TRIMP/TSS para toda la macro (tabla) y alertas si el cambio de CTL supera umbrales seguros; 4) penalizar el quality_score si zone_distribution = 0 o si hay catalog_match críticos, evitando scores globales inflados; 5) especificar frecuencia mínima y ejemplo de sesión de alta intensidad por disciplina (p.ej. 1 sesión HIIT en carrera y/o bici por semana durante maintenance, con duración/intensidad); 6) incorporar lógica que ajuste la reducción de carga en función de la modalidad más débil (run nivel 6) para mantener trabajo de calidad específico (p.ej. sesiones de velocidad corta 2x/sem en run) y 7) exigir output práctico: TSS semanal, sesiones tipo con zonas, y listado de block_id válidos o creación automatizada de bloques cuando faltan en catálogo.

---

### S15 — Rango muy corto < 4 semanas — debe lanzar 422

**Tags**: macro, error, rango-corto, 422
**Modo**: macro | **Latencia**: 0.7s | **Tokens**: 0in / 0out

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
  "periodization_id": "74e0ce06-925b-421a-84f5-1cc531eb95bb"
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
**Modo**: macro | **Latencia**: 48.6s | **Tokens**: 975in / 1387out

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
  "periodization_id": "31a52ef9-4aed-4784-ba20-1ddb55b48f8d"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "ed8f15a5-c94a-4c52-9bc7-1ad27d847560",
  "periodization_id": "31a52ef9-4aed-4784-ba20-1ddb55b48f8d",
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
- Coherencia: **4/10** — "La estructura temporal (bloques base/build/peak/taper) es clara y las fechas están alineadas dentro del periodo, pero hay problemas de consistencia importantes: el 'taper' comienza el 2029-09-24, es decir después del evento del 2029-09-22 (taper mal posicionado). Hay desviaciones de carga señaladas en Semana 7 (15%) y Semana 8 (35%) —corresponden a las semanas del peak y del taper— que indican inestabilidad en la progresión. Además, la ausencia de sesiones con zonas identificables (warning: ninguna sesión tiene zona) rompe la coherencia entre la metodología declarada y la programación concreta. Los errores de catálogo (varios block_id fuera) muestran también que partes del plan no son ejecutables tal cual."
- Metodología: **3/10** — "Se declara 80/20 polarizada, y la rationale menciona intención de volumen predominantemente baja, pero el plan no contiene información de zonas (zone_distribution = 0) por lo que no se puede verificar cumplimiento. Sin asignación de zonas ni distribución TSS por zona, la metodología queda efectivamente ignorada. Además, para un sprint es esperable incluir bloques cortos de alta intensidad específicos (VO2/RP) en build/peak; aquí las ventanas son extremadamente cortas (1 semana build, 1 semana peak) sin detalle de sesiones intensas."
- Apropiado: **3/10** — "Para un triatleta con swim/bike 8 y run 6 y CTL 60->70 objetivo, el bloque base de 5 semanas puede ser razonable para acumular volumen moderado, pero el plan parece pretender un aumento de CTL de ~10 en ~8–9 semanas sin TSS semanal proyectado ni modelado de CTL semana a semana. La ubicación del taper (tras la carrera) es inadecuada; debería programarse antes del 22/09 (taper típico sprint: 3–7 días). Las ventanas de build/peak son muy cortas para desarrollar calidad específica en la carrera a pie, que es la menor disciplina del atleta."
- Rationale: **2/10** — "La explicación es genérica: menciona 80/20 y que el bloque base subirá CTL, pero no aporta cifras (TSS semanales, % por zona, ritmo objetivo) ni justifica la decisión de poner un taper posterior al evento. No aborda los warnings críticos (bloques fuera del catálogo, ausencia de zonas) ni explica cómo se conseguirá el incremento de CTL respetando 80/20."
- **Overall: 3/10**
- Punto fuerte: Estructura macro definida con un bloque base relativamente largo (5 semanas) y patrones de carga (4+1) que muestran intención de recuperación periódica; la propuesta reconoce la proximidad del evento y pretende afinar intensidad en las semanas finales.
- Punto débil: Falta absoluta de definición por zonas (no se puede comprobar 80/20), múltiples block_id fuera del catálogo (plan no desplegable), y el 'taper' está mal posicionado después de la carrera — errores críticos que hacen el plan inejecutable/confuso.
- **Qué pulir**: Cambiar la lógica del orquestador y el prompt para forzar salidas concretas y validables: 1) Requerir que cada sesión incluya zona dominante y duración/TSS -> así calcular automáticamente %80/20; 2) Validar block_id contra el catálogo antes de aceptar la propuesta (rechazar/alertar si hay block_id desconocido); 3) Asegurar que el taper termine el día del evento (o empezar X días antes según distancia): para sprint forzar taper 3–7 días previo al evento, no posterior; 4) Exigir proyección semanal de TSS y CTL (tabla semana vs TSS vs CTL estimado) y comprobar ramp rate máximo permitidos; 5) Para short-builds (sprint) imponer al menos 1–2 semanas de intensidad específica con sesiones detalladas (p.ej. 2 sesiones de VO2/ritmo por semana) y mostrar distribución por disciplina; 6) Hacer que el scoring penalice fuertemente zone_distribution=0 y catalog_match failures para que la calidad_score refleje estos fallos. Con esos cambios el pipeline producirá planes verificables, ejecutables y coherentes con 80/20.

---

### S_CASCADE — 8 semanas → Sprint A — macro integration

**Tags**: macro, integration
**Modo**: macro | **Latencia**: 48.0s | **Tokens**: 975in / 1866out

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
  "periodization_id": "37c2360d-622a-4eb1-9056-40801c2dd000"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "86ee7f6a-735b-4dee-a91d-0f28bc9eea36",
  "periodization_id": "37c2360d-622a-4eb1-9056-40801c2dd000",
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
- Coherencia: **4/10** — "La estructura temporal es coherente (inicio 2029-11-12, evento 2029-12-31, mesociclos 5+1+1+1 semanas) y respeta un patrón 4+1 en base. Sin embargo hay inconsistencias prácticas graves: no hay TSS semanales ni sesiones zonificadas (quality_breakdown.zone_distribution = 0) que permitan comprobar la progresión de carga; además el reporte indica "Semana 8: desvío de carga 35%" y múltiples bloque_ids (100,200,300,400,500,101-103) fuera del catálogo, lo que hace el plan no ejecutable tal cual. El quality_score de 98 es poco creíble frente a esas alertas."
- Metodología: **3/10** — "La propuesta declara 80/20 polarizada pero no incluye distribución por zonas (Z1-Z5) ni sesiones etiquetadas, por lo que no puede verificarse. Sin zonas no se puede confirmar el ~80% en Z1-Z2 vs ~20% en intensidad alta; la ausencia de esa información equivale a ignorar la metodología en la práctica."
- Apropiado: **4/10** — "Al atleta (natación 8, ciclismo 8, carrera 6) le convendría más trabajo específico de carrera y bricks por su debilidad relativa en run para un sprint. El bloque de build y peak de 1 semana cada uno es demasiado corto para afinar velocidad y transiciones; un sprint suele requerir al menos 2 semanas de trabajo específico/vo2+race-pace antes del taper. El objetivo CTL 65→75 en 7–8 semanas es posible, pero sin TSS semanales ni límites de ramp-rate explícitos no se puede juzgar la seguridad. Además el taper comienza el mismo día del evento (taper 2029-12-31 a 2030-01-06) —confuso: la ventana de taper incluye la fecha de la carrera, lo que sugiere mala alineación operacional."
- Rationale: **3/10** — "La justificación es genérica: habla de 'volumen controlado', 'picos de intensidad' y 'semana de impacto' pero no cuantifica TSS, distribución por zonas, ni adapta el plan a las debilidades detectadas (carrera). Tampoco aborda los problemas prácticos señalados en warnings (bloques fuera de catálogo) ni explica cómo se alcanzará el CTL objetivo numéricamente."
- **Overall: 4/10**
- Punto fuerte: Estructura macro clara y compacta: 8 semanas con fase base prolongada (5+1) seguida de build/peak/taper, y reconocimiento de la necesidad de impacto agudo y recuperación. Cumplimiento de proximidad al evento (evento dentro del periodo propuesto).
- Punto débil: Falta total de zonificación y TSS, bloques referenciados fuera del catálogo (ids 100,200,300,400,500,101-103), fases de especificidad demasiado cortas (build/peak 1 semana), y rationale demasiado genérico; hace el plan no ejecutable y no verificable frente a la metodología 80/20.
- **Qué pulir**: Cambiar la lógica del orquestador / prompt para exigir: 1) asignación por sesión de zona (Z1–Z5) y TSS estimado por sesión y por semana; 2) validación estricta de block_id contra catálogo antes de confirmar proposal (rechazar o mapear automáticamente si falta); 3) reglas mínimas de duración de bloques específicos (build ≥2 semanas, peak ≥1–2 semanas según distancia) y coherencia de taper (taper no debe incluir la fecha de la carrera como día de inicio sin ajuste); 4) cálculo explícito del ramp-rate (TSS%/sem) y muestra tabulada del CTL proyectado semana a semana para justificar el salto 65→75; 5) comprobación automática de distribución 80/20 por tiempo o TSS y penalización/alerta si no se puede verificar; 6) incorporar recomendaciones disciplina-específicas (bricks y sesiones de carrera/umbral para un atleta con carrera=6) y evitar programar peak/taper en ventanas con alta probabilidad de conflicto (festivos) sin plan de contingencia.

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

**[S3]** Cambiar la lógica del orquestador y/o prompt para imponer reglas concretas y verificables:
- Añadir una verificación obligatoria de cumplimiento metodológico: para 'polarized_80_20' exigir ≥75–85% del TSS en Z1–Z2 y ≤25% en Z3+ (o valores exactos acordados). Si el microciclo propuesto no cumple, regenerar o ajustar automáticamente (re-balancear a Z1/Z2).
- Regla específica para microciclos de recuperación: limitar el número de sesiones de alta intensidad a 0–1 por semana, y capar su TSS (p. ej. ≤20–30 TSS por sesión de intensidad) o convertirlas en series cortas y muy exigentes pero de bajo TSS total; el resto debe ser Z1–Z2.
- Para triatletas, forzar cobertura mínima de disciplinas por microciclo (ej. al menos 2 de 3 disciplinas por semana y alternancia que incluya carrera al menos X veces/semana según fase). Si la microfase es muy corta, justificar excepción explícita.
- Cuando current_ctl=0, pedir al orquestador que: a) solicite CTL real al usuario, o b) estime CTL desde histórico reciente o desde 'niveles' del atleta en el input, y añadir nota en el rationale sobre la estimación usada.
- Elevar peso del chequeo 'zone_distribution' en quality_breakdown para que propuestas que violen 80/20 reciban penalización alta y se reintenten.
- En el prompt, exigir un rationale cuantitativo: %TSS por zona, razón para cada sesión alta, y cómo la propuesta mantiene el principio 80/20.

**[S4]** Cambiar la lógica del orquestador y prompt en estos puntos concretos: 1) Forzar una comprobación post-generación que valide la suma total de TSS y la compare con la rationale; fallar si hay discrepancia >5%. 2) Imponer reglas hard: máximo 1 sesión de intensidad alta (Z3+) por día y mínimo 48 h entre sesiones de calidad; prohibir más de 1 sesión Z4+ en el mismo día. 3) Aplicar una regla de composición semanal para 80/20: al menos 75–85% del tiempo/volumen en Z1–Z2 (o TSS proxy) y máximo 25% en Z3+; si la propuesta no cumple, reequilibrar automáticamente convirtiendo sesiones a Z1/Z2 o redistribuyendo volumen. 4) Evitar programar más de 3 sesiones duras de natación por semana y priorizar bricks (incluir al menos 1 bici+run fácil por semana) en triatlón. 5) Detectar y bloquear duplicados de fecha o, si se permiten dobles, validar que uno sea claramente fácil (Z1–Z2) y otro el de calidad. 6) Usar CTL/ATL inicial real (no asumir 0) o solicitarlo como input; y limitar ramp_rate (p. ej. <10 TSS/día/sem para semanas de aumento). 7) Hacer que la rationale incluya cálculos automáticos: conteo sesiones por zona, TSS total y comprobación de separación ≥48 h entre sesiones marcadas como calidad.

**[S5]** Ajustes concretos en prompt / orquestador:
1) Forzar validación de metodología: añadir una regla que verifique %TSS por zona y rechace microciclos que no cumplan 80/20 (ej. mínimo 70% TSS en Z1–Z2 en planes polarizados) o que devuelvan un score de error claro.
2) Mapear y normalizar zonas: asegurar que Z1/Z2 sean consideradas 'fácil' y evitar asignar Z7/Z8 para sesiones de volumen. Verificar que la redacción del rationale se derive automáticamente de las asignaciones reales (no texto libre sin comprobación).
3) Prohibir más de 1 sesión de alta intensidad (Z4+) por día y máximo 2 por semana salvo plan explícito de carga; exigir separación ≥48 h entre sesiones Z4+ en la misma disciplina.
4) Prevenir duplicados de fecha no intencionados: regla que permita doble sesión solo si una es Z1–Z2 y la otra Z4–Z5 y marcarlo explícitamente; si hay dos sesiones Z4+ el mismo día, bloquear la propuesta.
5) Balance por disciplina: plantilla para triatlón que distribuya sesiones (p.ej. 2–3 natación, 2–3 ciclismo, 2–3 carrera) y limite la proporción de TSS atribuible a una sola disciplina.
6) Usar CTL/ATL reales o pedir valor inicial; no asumir current_ctl=0. Añadir chequeos de ramp rate y bloquear rampas críticas (ej. >6–8 TSS/día/sem sin base).
7) Generar rationale estructurado (resumen de %TSS por zona, número de sesiones intensas, spacing entre intensas, objetivo de la microsemana) derivado de los datos para evitar contradicciones.

**[S14]** Cambiar la lógica del orquestador/prompt para imponer restricciones explícitas: 1) Aplicar regla de distribución de zonas para polarized_80_20 (ej. ≥75% TSS en Z1–Z2, ≤25% en Z3+ con tolerancia), y filtrar/convertir workouts para que las sesiones seleccionadas correspondan a su versión fácil si se requieren Z1/Z2. 2) Forzar un mínimo y máximo de sesiones por disciplina por microciclo (p. ej. equilibrio natación/ciclismo/carrera acorde a objetivo triatlón; no más del 50% de sesiones en una sola disciplina salvo fase específica). 3) Bloquear duplicados de fecha y limitar a máximo 2 sesiones Z4+ por microciclo con separación mínima de 48 h; si se proponen >2 o sin separación, marcar como invalid. 4) Requerir input de CTL/ATL actuales (o asumidos) y aplicar reglas de ramp_rate (máx aumento X%/sem o TSS/día) para evitar ramp_rate crítico. 5) Verificar coherencia entre rationale y assignments (resumen automático de zona/distribución y discrepancias). 6) Añadir validación final que compare zone_code de cada workout con la zona objetivo metodológica y sustituya por versión compatible o rechace la selección.

**[S6]** Pedir al orquestador que entregue: 1) microcycle_ids y plantillas de microciclo (sesiones diarias) por semana; 2) desglose de TSS por disciplina y por zona (Z1/Z2 vs Z3+) para cada semana, asegurando ~80% TSS en zona baja; 3) la base usada para calcular los multiplicadores (explicitar TSS referencia = 551/1, etc.) y un modelado de CTL (proyección semanal) que muestre si realmente se alcanza CTL 75 y en cuánto tiempo; 4) límites de incremento razonables (p.ej. no más de +10–15% TSS semanal sostenido, y máximo +20% solo en picos controlados), y 5) ajuste de la duración del mesociclo si el objetivo CTL requiere >4 semanas (sugerir 6–8 semanas) o reducir objetivo CTL para 4 semanas. También añadir una comprobación automática para priorizar trabajo de carrera dada la debilidad relativa (carrera 6/10).


## Patrones de fallo

- **PIPELINE_ERROR** afecta a: S1, S2
- **DUPLICATE_DATES** afecta a: S4, S5, S14

## Cleanup

- Periodizaciones borradas: 17
- Mesociclos borrados: 35
- Microciclos borrados: 93
- Assignments borrados: 0
- Proposals borradas: 7

_Generado: 2026-07-31 17:16_