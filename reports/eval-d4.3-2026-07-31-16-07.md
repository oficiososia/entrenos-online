# Eval D4.3 — 2026-07-31 16:07

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **8/17** (47%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **213.5s**
- Tokens totales: **9149 in / 15.017 out**

**Top issues detectados (hard checks):**
- PIPELINE_ERROR (6x)
- MESO_DURATION_MISMATCH (3x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | FAIL (1) | skip | 1.2s | 0 | micro, carga, happy-path |
| S2 | micro | FAIL (1) | skip | 0.3s | 0 | micro, carga, variacion |
| S3 | micro | FAIL (1) | skip | 0.4s | 0 | micro, rec, edge |
| S4 | micro | FAIL (1) | skip | 0.1s | 0 | micro, impacto |
| S5 | micro | FAIL (1) | skip | 0.2s | 0 | micro, carga, alternativo |
| S14 | micro | FAIL (1) | skip | 0.1s | 0 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 14.8s | 1342 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 13.0s | 1242 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 18.2s | 1527 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 17.3s | 2669 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 23.2s | 2830 | macro, 70.3, 12-semanas |
| S11 | macro | FAIL (1) | N/A | 25.4s | 3050 | macro, running, 10k |
| S12 | macro | PASS | N/A | 25.9s | 3030 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 27.7s | 2837 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.4s | 0 | macro, error, rango-corto |
| S16 | macro | FAIL (1) | N/A | 25.1s | 3160 | macro, quality-gate, warning |
| S_CASCADE | macro | FAIL (1) | N/A | 19.6s | 2479 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 1.2s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(404, NotFound): Microcycle not found`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(404, NotFound): Microcycle not found`

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 0.3s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "7f06c2b9-2dc9-46c5-ac43-08e11ecfe7ec",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(404, NotFound): Microcycle not found`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(404, NotFound): Microcycle not found`

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 0.4s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "afce078b-907f-49a1-b450-a203325bd049",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(404, NotFound): Microcycle not found`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(404, NotFound): Microcycle not found`

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 0.1s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "4131a6f9-1d13-42f8-8c84-80a9d40d04b8",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(404, NotFound): Microcycle not found`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(404, NotFound): Microcycle not found`

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 0.2s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "f7d7570e-2eaf-4d06-a89c-0103866f9cb0",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(404, NotFound): Microcycle not found`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(404, NotFound): Microcycle not found`

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 0.1s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false,
  "auto_apply": false
}
```

**Error**: `OrchestrateError(404, NotFound): Microcycle not found`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(404, NotFound): Microcycle not found`

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 14.8s | **Tokens**: 461in / 881out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "03a3992e-a2d9-466e-b0c9-9b0accb5d03f",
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
  "proposal_id": "13c7efc1-ae34-4e9d-be13-5327dddbe2ac",
  "mesocycle_id": "03a3992e-a2d9-466e-b0c9-9b0accb5d03f",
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
  "rationale": "El patrón 3+1 encaja con la fase general porque aplica sobrecarga progresiva durante tres semanas (CARGA 386 → CARGA 469 → IMPACTO 551 TSS) para desarrollar volumen y resistencia, seguido de una semana de REC (276 TSS) p
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 13.0s | **Tokens**: 545in / 697out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "d774ab86-3074-4e31-a6b7-07e8c0339c89",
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
  "proposal_id": "80f29c55-48b8-4325-8d78-28184b2cbf04",
  "mesocycle_id": "d774ab86-3074-4e31-a6b7-07e8c0339c89",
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

**Judge**: no disponible (fallo o timeout)

---

### S8 — Meso 3 semanas 2+1 — ciclo corto edge case

**Tags**: meso, 3-semanas, 2+1, edge
**Modo**: meso | **Latencia**: 18.2s | **Tokens**: 440in / 1087out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "48dc9ac1-9a45-4f62-9120-5070e2571e5f",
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
  "proposal_id": "85078afc-ff6f-4bfb-82cf-41899f881b53",
  "mesocycle_id": "48dc9ac1-9a45-4f62-9120-5070e2571e5f",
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
  "rationale": "El patrón 2+1 es adecuado en fase general porque acumula dos semanas con estímulo progresivo (carga seguida de impacto) para promover adaptación aeróbica y técnica, seguidas de una semana de recuperación que consolida las ganancias; encaja con una metodología progresiva y controlada acorde al nivel del atleta. La distribución CARGA/IMPACTO/REC (x0.7, x1, x0.5) prov
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 17.3s | **Tokens**: 1347in / 1322out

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
  "periodization_id": "c0f49ea7-e426-4570-afff-6653a051f9d3"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "e48c6e18-9ae1-49ac-8a8b-c9f1bdc0a5c6",
  "periodization_id": "c0f49ea7-e426-4570-afff-6653a051f9d3",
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

**Judge**: no disponible (fallo o timeout)

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 23.2s | **Tokens**: 1099in / 1731out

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
  "periodization_id": "309965ed-2923-4aae-9e12-a825cb88443e"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "b7e9a0d6-3813-47f9-9abe-098ea4c3c635",
  "periodization_id": "309965ed-2923-4aae-9e12-a825cb88443e",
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
      "end_date": "2027-04-25",
      "duration_weeks": 4,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2027-04-26",
      "end_date": "2027-05-09",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-05-10",
      "end_date": "2027-05-23",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 96,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 82,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 25.4s | **Tokens**: 1045in / 2005out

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
  "periodization_id": "69676e27-d9b9-46c1-8ed1-22768b806e77"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "4153fee7-e773-49be-ba13-c2ba741add42",
  "periodization_id": "69676e27-d9b9-46c1-8ed1-22768b806e77",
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
      "end_date": "2027-11-07",
      "duration_weeks": 4,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2027-11-08",
      "end_date": "2027-11-14",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-11-15",
      "end_date": "2027-11-21",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 100,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 100,
    "zone_distribution": 0,
    "ev
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `MESO_DURATION_MISMATCH: plan=56d, sum_of_mesos=77d (diff 21d > 7d tolerance)`

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 25.9s | **Tokens**: 1156in / 1874out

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
  "proposal_id": "22dee8b1-8f16-45d0-912b-efee92925edb",
  "periodization_id": "7bb8c42c-8d3b-4481-9155-f44f58bf6b36",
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

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 27.7s | **Tokens**: 970in / 1867out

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
  "periodization_id": "4a8fa2a0-2697-45af-9434-d0e0dfdcf440"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "aff0ac12-74a2-46f0-b3ec-0331c3452c0a",
  "periodization_id": "4a8fa2a0-2697-45af-9434-d0e0dfdcf440",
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
  "rationale": "El bloque de 9 semanas en fase maintenance con patrón 3+1 facilita una reducción controlada de la CTL desde 80 hacia el objetivo 50, sosteniendo estímulos periódicos mientras se gestiona la fatiga con semanas de recuperación. El ramp rate negativo refleja un enfo
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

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
  "periodization_id": "ff12f14b-6615-40a3-9b3d-f6fa1f1edb85"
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
**Modo**: macro | **Latencia**: 25.1s | **Tokens**: 1043in / 2117out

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
  "periodization_id": "451af5d0-4bbc-4912-9ae1-4944236d49ff"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "bf2d6e34-2396-483d-8ce4-190722652192",
  "periodization_id": "451af5d0-4bbc-4912-9ae1-4944236d49ff",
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
      "end_date": "2029-10-07",
      "duration_weeks": 4,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2029-10-08",
      "end_date": "2029-10-14",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2029-10-15",
      "end_date": "2029-10-21",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 100,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 100,
    "zone_distribution": 0,
    "ev
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `MESO_DURATION_MISMATCH: plan=56d, sum_of_mesos=77d (diff 21d > 7d tolerance)`

**Judge**: no disponible (fallo o timeout)

---

### S_CASCADE — 8 semanas → Sprint A — macro integration

**Tags**: macro, integration
**Modo**: macro | **Latencia**: 19.6s | **Tokens**: 1043in / 1436out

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
  "periodization_id": "16b9161f-6c2a-4073-9afe-8c9c3b9ce5bb"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "57173cda-e0fb-4a61-8c59-9f16fd6d2939",
  "periodization_id": "16b9161f-6c2a-4073-9afe-8c9c3b9ce5bb",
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
      "end_date": "2030-01-13",
      "duration_weeks": 4,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2030-01-14",
      "end_date": "2030-01-20",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2030-01-21",
      "end_date": "2030-01-27",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 100,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 100,
    "zone_distribution": 0,
    "ev
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `MESO_DURATION_MISMATCH: plan=56d, sum_of_mesos=77d (diff 21d > 7d tolerance)`

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

- **PIPELINE_ERROR** afecta a: S1, S2, S3, S4, S5, S14
- **MESO_DURATION_MISMATCH** afecta a: S11, S16, S_CASCADE

## Cleanup

- Periodizaciones borradas: 11
- Mesociclos borrados: 29
- Microciclos borrados: 97
- Assignments borrados: 0
- Proposals borradas: 7

_Generado: 2026-07-31 16:07_