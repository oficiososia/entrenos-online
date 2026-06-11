# Eval D4.3 — 2026-06-10 19:21

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **2/17** (12%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **865.9s**
- Tokens totales: **0 in / 0 out**

**Top issues detectados (hard checks):**
- PIPELINE_ERROR (14x)
- CASCADE_PIPELINE_ERROR (1x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | FAIL (1) | skip | 31.0s | 0 | micro, carga, happy-path |
| S2 | micro | FAIL (1) | skip | 30.5s | 0 | micro, carga, variacion |
| S3 | micro | FAIL (1) | skip | 30.5s | 0 | micro, rec, edge |
| S4 | micro | FAIL (1) | skip | 30.5s | 0 | micro, impacto |
| S5 | micro | FAIL (1) | skip | 30.4s | 0 | micro, carga, alternativo |
| S14 | micro | FAIL (1) | skip | 555.1s | 0 | micro, adversarial, gap-catalogo |
| S6 | meso | FAIL (1) | skip | 18.7s | 0 | meso, 4-semanas, 3+1 |
| S7 | meso | FAIL (1) | skip | 7.5s | 0 | meso, 8-semanas, 4+1 |
| S8 | meso | FAIL (1) | skip | 12.3s | 0 | meso, 3-semanas, 2+1 |
| S9 | macro | FAIL (1) | skip | 18.4s | 0 | macro, ironman, 24-semanas |
| S10 | macro | FAIL (1) | skip | 17.6s | 0 | macro, 70.3, 12-semanas |
| S11 | macro | FAIL (1) | skip | 12.1s | 0 | macro, running, 10k |
| S12 | macro | FAIL (1) | skip | 16.4s | 0 | macro, multi-evento, olympic |
| S13 | macro | FAIL (1) | skip | 12.3s | 0 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.6s | 0 | macro, error, rango-corto |
| S16 | macro | PASS (err) | N/A | 18.2s | 0 | macro, quality-gate, 422 |
| S_CASCADE | macro | FAIL (1) | skip | 23.4s | 0 | macro, meso, micro |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 31.0s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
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
**Modo**: micro | **Latencia**: 30.5s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "7f06c2b9-2dc9-46c5-ac43-08e11ecfe7ec",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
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
**Modo**: micro | **Latencia**: 30.5s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "afce078b-907f-49a1-b450-a203325bd049",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Error**: `OrchestrateError(504, AITimeout): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(504, AITimeout): `

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 30.5s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "4131a6f9-1d13-42f8-8c84-80a9d40d04b8",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Error**: `OrchestrateError(504, AITimeout): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(504, AITimeout): `

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 30.4s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "f7d7570e-2eaf-4d06-a89c-0103866f9cb0",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Error**: `OrchestrateError(504, AITimeout): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(504, AITimeout): `

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 555.1s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Error**: `OrchestrateError(504, AITimeout): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(504, AITimeout): `

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 18.7s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "8e73f1bc-0cb4-4ad6-97c8-ba8bec3d3abb",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "loading_pattern": "3+1",
  "cascade": false
}
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 7.5s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "d6ce4aee-beab-41e2-9c5c-20607938e8d6",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 70,
  "ctl_objetivo": 85,
  "loading_pattern": "4+1",
  "cascade": false
}
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

### S8 — Meso 3 semanas 2+1 — ciclo corto edge case

**Tags**: meso, 3-semanas, 2+1, edge
**Modo**: meso | **Latencia**: 12.3s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "ac997208-6730-4775-8b96-dd97497a7b31",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "loading_pattern": "2+1",
  "cascade": false
}
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 18.4s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S9-Ironman-24w",
  "start_date": "2026-06-17",
  "end_date": "2026-12-02",
  "ctl_actual": 65,
  "ctl_objetivo": 90,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000000901",
      "event_date": "2026-11-25",
      "priority": "A",
      "distance": "ironman"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "cascade": false
}
```

**Error**: `OrchestrateError(422, QualityGateFailed): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(422, QualityGateFailed): `

**Judge**: no disponible (fallo o timeout)

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 17.6s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S10-703-12w",
  "start_date": "2026-12-27",
  "end_date": "2027-03-21",
  "ctl_actual": 75,
  "ctl_objetivo": 88,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001001",
      "event_date": "2027-03-14",
      "priority": "A",
      "distance": "70.3"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "cascade": false
}
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 12.1s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S11-10k-8w",
  "start_date": "2027-07-15",
  "end_date": "2027-09-09",
  "ctl_actual": 55,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001101",
      "event_date": "2027-09-02",
      "priority": "A",
      "distance": "10k"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "cascade": false
}
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 16.4s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S12-Olympic-5k-16w",
  "start_date": "2028-01-31",
  "end_date": "2028-05-22",
  "ctl_actual": 70,
  "ctl_objetivo": 82,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001201",
      "event_date": "2028-03-27",
      "priority": "B",
      "distance": "5k"
    },
    {
      "id": "00000000-0000-4000-a000-000000001202",
      "event_date": "2028-05-15",
      "priority": "A",
      "distance": "olympic"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 12.3s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S13-offseason",
  "start_date": "2028-08-18",
  "end_date": "2028-10-27",
  "ctl_actual": 80,
  "ctl_objetivo": 50,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001301",
      "event_date": "2028-10-20",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 40,
  "cascade": false
}
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

### S15 — Rango muy corto < 4 semanas — debe lanzar 422

**Tags**: macro, error, rango-corto, 422
**Modo**: macro | **Latencia**: 0.6s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S15-too-short",
  "start_date": "2029-03-06",
  "end_date": "2029-03-26",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001501",
      "event_date": "2029-03-24",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "cascade": false
}
```

**Output** (compacto):
```json
(no output)
```

**Hard checks**:
- PASS — error esperado recibido correctamente


---

### S16 — quality_threshold = 95 — forzar QualityGateFailed

**Tags**: macro, quality-gate, 422, edge
**Modo**: macro | **Latencia**: 18.2s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S16-quality-gate",
  "start_date": "2029-06-14",
  "end_date": "2029-08-09",
  "ctl_actual": 60,
  "ctl_objetivo": 70,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001601",
      "event_date": "2029-08-02",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 95,
  "cascade": false
}
```

**Output** (compacto):
```json
(no output)
```

**Hard checks**:
- PASS — error esperado recibido correctamente


---

### S_CASCADE — 8 semanas → Sprint A — cascada entera (macro→meso→micro)

**Tags**: macro, meso, micro, cascade, integration
**Modo**: macro | **Latencia**: 23.4s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-CASCADE-sprint-8w",
  "start_date": "2029-09-22",
  "end_date": "2029-11-17",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000009001",
      "event_date": "2029-11-10",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 55,
  "cascade": false
}
```

**Error**: `OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `CASCADE_PIPELINE_ERROR: OrchestrateError(500, DbError): cannot extract elements from a scalar`

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

- **PIPELINE_ERROR** afecta a: S1, S2, S3, S4, S5, S14, S6, S7, S8, S9, S10, S11, S12, S13
- **CASCADE_PIPELINE_ERROR** afecta a: S_CASCADE

## Cleanup

- Periodizaciones borradas: 0
- Mesociclos borrados: 0
- Microciclos borrados: 0
- Assignments borrados: 0

_Generado: 2026-06-10 19:21_