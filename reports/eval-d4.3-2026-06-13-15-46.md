# Eval D4.3 — 2026-06-13 15:46

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **12/17** (71%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **303.6s**
- Tokens totales: **53.604 in / 26.823 out**

**Top issues detectados (hard checks):**
- PIPELINE_ERROR (2x)
- MICROCYCLE_IDS_MISMATCH (1x)
- NO_ERROR_THROWN (1x)
- CASCADE_MESO_COUNT (1x)
- NO_MICRO_PLANS (1x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 32.8s | 10.200 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 33.1s | 11.106 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 25.9s | 9866 | micro, rec, edge |
| S4 | micro | PASS | N/A | 29.4s | 10.277 | micro, impacto |
| S5 | micro | PASS | N/A | 27.8s | 10.559 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 27.2s | 10.123 | micro, adversarial, gap-catalogo |
| S6 | meso | FAIL (1) | N/A | 8.8s | 1040 | meso, 4-semanas, 3+1 |
| S7 | meso | FAIL (1) | skip | 0.6s | 0 | meso, 8-semanas, 4+1 |
| S8 | meso | FAIL (1) | skip | 0.7s | 0 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 20.7s | 2928 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 18.6s | 2730 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 16.7s | 2428 | macro, running, 10k |
| S12 | macro | PASS | N/A | 21.0s | 2944 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 11.9s | 1923 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.4s | 0 | macro, error, rango-corto |
| S16 | macro | FAIL (1) | N/A | 11.6s | 1972 | macro, quality-gate, 422 |
| S_CASCADE | macro | FAIL (2) | N/A | 15.6s | 2331 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 32.8s | **Tokens**: 7666in / 2534out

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

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "proposal_id": null,
  "assignments": [
    {
      "id": "4d78b81b-8fe8-4dc0-9622-796962d81d01",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "fc3f80f7-eca1-43ce-896d-a29ce57e0608",
      "scheduled_date": "2026-05-26",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "09953be3-46d9-49bf-9bc4-165f261d5af2",
      "scheduled_date": "2026-05-27",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "ca375c72-8743-40b6-892f-5d76b4e2d29c",
      "scheduled_date": "2026-05-28",
      "workout_id": 264,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "937
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 33.1s | **Tokens**: 7627in / 3479out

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

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "7f06c2b9-2dc9-46c5-ac43-08e11ecfe7ec",
  "proposal_id": null,
  "assignments": [
    {
      "id": "d35962a8-7235-4fd9-9a63-3e8b347ccae1",
      "scheduled_date": "2026-06-01",
      "workout_id": 134,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "da2635d5-9d2b-473e-9b38-225f229edd11",
      "scheduled_date": "2026-06-02",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "2972f4c3-e164-496d-b821-296c90e96a9c",
      "scheduled_date": "2026-06-03",
      "workout_id": 793,
      "planned_tss": 60,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "76a6bd50-06e2-4568-a111-521565080155",
      "scheduled_date": "2026-06-04",
      "workout_id": 155,
      "planned_tss": 40,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "1ea
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 25.9s | **Tokens**: 7666in / 2200out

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

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "afce078b-907f-49a1-b450-a203325bd049",
  "proposal_id": null,
  "assignments": [
    {
      "id": "84c953e6-51b2-4210-869a-2928f134f0f0",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d6b8e514-92ed-42ab-a1c5-a074f17871fb",
      "scheduled_date": "2026-06-09",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "7554650b-4043-46c6-8a40-8e32310cb6b9",
      "scheduled_date": "2026-06-10",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "0414a43b-f4e2-48e7-9025-b7bbb6fb41f9",
      "scheduled_date": "2026-06-11",
      "workout_id": 272,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "c8d
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 29.4s | **Tokens**: 7666in / 2611out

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

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "4131a6f9-1d13-42f8-8c84-80a9d40d04b8",
  "proposal_id": null,
  "assignments": [
    {
      "id": "ab292ac1-9260-4b1b-9193-148d5dec0113",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "191aeda2-4bb8-41ee-bdcb-aa4677c2f0f7",
      "scheduled_date": "2026-06-03",
      "workout_id": 253,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "b93ae96a-2270-4c3f-9bdb-582c4ed95204",
      "scheduled_date": "2026-06-04",
      "workout_id": 5,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "0f1f7b22-e6fe-4ee7-8095-55b5dedcd4a9",
      "scheduled_date": "2026-06-06",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "e1e26
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 27.8s | **Tokens**: 7627in / 2932out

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

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "f7d7570e-2eaf-4d06-a89c-0103866f9cb0",
  "proposal_id": null,
  "assignments": [
    {
      "id": "acb26468-b50a-4310-a0bd-2b1c76e3c2e8",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "76c89a13-c536-4ded-ac0a-8163df9d8b70",
      "scheduled_date": "2026-06-09",
      "workout_id": 248,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "adffcf0f-cd00-46af-a9b2-fa08c977dc99",
      "scheduled_date": "2026-06-10",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "73ba0427-0eac-414d-955b-00b4f1d77aa6",
      "scheduled_date": "2026-06-11",
      "workout_id": 203,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "881f1
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 27.2s | **Tokens**: 7666in / 2457out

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

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "proposal_id": null,
  "assignments": [
    {
      "id": "2f7f505c-712f-4fa7-bf28-972010a22952",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e9617c74-bbef-4550-8807-b45b8ea0167a",
      "scheduled_date": "2026-05-26",
      "workout_id": 793,
      "planned_tss": 60,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "471079c0-3a1f-41e5-9869-757479c10033",
      "scheduled_date": "2026-05-27",
      "workout_id": 271,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "87943c40-7cb2-4908-ac0e-e1a5b00f8554",
      "scheduled_date": "2026-05-28",
      "workout_id": 138,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f97
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 8.8s | **Tokens**: 455in / 585out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "b2b3a70a-7bcc-456c-9e2a-9cf8b2416d46",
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
  "proposal_id": "d32f2744-edef-4ae8-a237-7ad1ca5829dc",
  "mesocycle_id": "b2b3a70a-7bcc-456c-9e2a-9cf8b2416d46",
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
  "rationale": "El patrón 3+1 es idóneo en fase general porque permite acumular volumen y tolerancia al esfuerzo de forma progresiva, priorizando la base aeróbica con semanas de carga antes de un pico de impacto y una semana de descarga
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `MICROCYCLE_IDS_MISMATCH: microcycle_ids.length=0 != week_slots.length=4`

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 0.6s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "35f41ff4-0cb9-4b0f-87b0-ed86a1deced4",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 70,
  "ctl_objetivo": 85,
  "loading_pattern": "4+1"
}
```

**Error**: `OrchestrateError(409, macro_not_accepted): Accept the macro proposal before generating a meso plan`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(409, macro_not_accepted): Accept the macro proposal before generating a meso plan`

**Judge**: no disponible (fallo o timeout)

---

### S8 — Meso 3 semanas 2+1 — ciclo corto edge case

**Tags**: meso, 3-semanas, 2+1, edge
**Modo**: meso | **Latencia**: 0.7s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "c267076f-341c-4850-94cf-435ffc8e364b",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "loading_pattern": "2+1"
}
```

**Error**: `OrchestrateError(409, macro_not_accepted): Accept the macro proposal before generating a meso plan`

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(409, macro_not_accepted): Accept the macro proposal before generating a meso plan`

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 20.7s | **Tokens**: 1328in / 1600out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S9-Ironman-24w",
  "start_date": "2026-06-20",
  "end_date": "2026-12-05",
  "ctl_actual": 65,
  "ctl_objetivo": 90,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000000901",
      "event_date": "2026-11-28",
      "priority": "A",
      "distance": "ironman"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "eeeb6d71-d0bb-4d87-b818-7958d4afe874",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2026-06-22",
      "end_date": "2026-09-06",
      "duration_weeks": 11,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2026-09-07",
      "end_date": "2026-10-25",
      "duration_weeks": 7,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2026-10-26",
      "end_date": "2026-11-08",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2026-11-09",
      "end_date": "2026-11-20",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2026-11-21",
      "end_date": "2026-12-04",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 96,
  "quality_breakdown": {
    "ramp_
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 18.6s | **Tokens**: 1058in / 1672out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S10-703-12w",
  "start_date": "2026-12-30",
  "end_date": "2027-03-24",
  "ctl_actual": 75,
  "ctl_objetivo": 88,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001001",
      "event_date": "2027-03-17",
      "priority": "A",
      "distance": "70.3"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "dded0b50-23e5-49e0-bb53-414d51e7aaf6",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2027-01-04",
      "end_date": "2027-02-07",
      "duration_weeks": 5,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2027-02-08",
      "end_date": "2027-02-28",
      "duration_weeks": 3,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2027-03-01",
      "end_date": "2027-03-07",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2027-03-08",
      "end_date": "2027-03-09",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-03-10",
      "end_date": "2027-03-23",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 95,
  "quality_breakdown": {
    "ramp_r
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 16.7s | **Tokens**: 921in / 1507out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S11-10k-8w",
  "start_date": "2027-07-18",
  "end_date": "2027-09-12",
  "ctl_actual": 55,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001101",
      "event_date": "2027-09-05",
      "priority": "A",
      "distance": "10k"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "a3fc6ea6-e131-4f0b-b052-995ded951cb1",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2027-07-19",
      "end_date": "2027-08-08",
      "duration_weeks": 3,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2027-08-09",
      "end_date": "2027-08-29",
      "duration_weeks": 3,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2027-08-30",
      "end_date": "2027-08-29",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2027-08-30",
      "end_date": "2027-09-05",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 90,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 0,
    "loading_pattern": 68,
    "zone_distribution": 0,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 21.0s | **Tokens**: 1100in / 1844out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S12-Olympic-5k-16w",
  "start_date": "2028-02-03",
  "end_date": "2028-05-25",
  "ctl_actual": 70,
  "ctl_objetivo": 82,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001201",
      "event_date": "2028-03-30",
      "priority": "B",
      "distance": "5k"
    },
    {
      "id": "00000000-0000-4000-a000-000000001202",
      "event_date": "2028-05-18",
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
  "proposal_id": "74b8f3e6-3a28-49e2-b13f-755d148884d2",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2028-02-07",
      "end_date": "2028-03-26",
      "duration_weeks": 7,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2028-03-27",
      "end_date": "2028-04-30",
      "duration_weeks": 5,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2028-05-01",
      "end_date": "2028-05-14",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2028-05-15",
      "end_date": "2028-05-18",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 96,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 85,
    "loading_pattern": 86,
    "zone_distribution": 0,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "E
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 11.9s | **Tokens**: 986in / 937out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S13-offseason",
  "start_date": "2028-08-21",
  "end_date": "2028-10-30",
  "ctl_actual": 80,
  "ctl_objetivo": 50,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001301",
      "event_date": "2028-10-23",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 40
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "8859ba81-7c92-4dc7-91af-39f20fe92696",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2028-08-21",
      "end_date": "2028-09-24",
      "duration_weeks": 5,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2028-09-25",
      "end_date": "2028-10-15",
      "duration_weeks": 3,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2028-10-16",
      "end_date": "2028-10-22",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2028-10-23",
      "end_date": "2028-10-23",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 98,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 80,
    "loading_pattern": 94,
    "zone_distribution": 0,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "E
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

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
  "start_date": "2029-03-09",
  "end_date": "2029-03-29",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001501",
      "event_date": "2029-03-27",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60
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
**Modo**: macro | **Latencia**: 11.6s | **Tokens**: 919in / 1053out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S16-quality-gate",
  "start_date": "2029-06-17",
  "end_date": "2029-08-12",
  "ctl_actual": 60,
  "ctl_objetivo": 70,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001601",
      "event_date": "2029-08-05",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 95
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "f482fa01-3384-4e5b-a981-a623b2f977c8",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2029-06-18",
      "end_date": "2029-07-08",
      "duration_weeks": 3,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2029-07-09",
      "end_date": "2029-07-29",
      "duration_weeks": 3,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2029-07-30",
      "end_date": "2029-07-29",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2029-07-30",
      "end_date": "2029-08-05",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 90,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 0,
    "loading_pattern": 68,
    "zone_distribution": 0,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `NO_ERROR_THROWN: expected OrchestrateError('QualityGateFailed') but pipeline succeeded`


---

### S_CASCADE — 8 semanas → Sprint A — macro integration

**Tags**: macro, integration
**Modo**: macro | **Latencia**: 15.6s | **Tokens**: 919in / 1412out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-MACRO-sprint-8w",
  "start_date": "2029-09-25",
  "end_date": "2029-11-20",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000009001",
      "event_date": "2029-11-13",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 55
}
```

**Output** (compacto):
```json
{
  "macro": {
    "mode": "macro",
    "proposal_id": "fb9e8ba5-791d-486a-b8f8-6aab80193a3a",
    "proposed_mesocycles": [
      {
        "phase_label": "base",
        "start_date": "2029-10-01",
        "end_date": "2029-10-21",
        "duration_weeks": 3,
        "loading_pattern": "4+1"
      },
      {
        "phase_label": "build",
        "start_date": "2029-10-22",
        "end_date": "2029-11-11",
        "duration_weeks": 3,
        "loading_pattern": "3+1"
      },
      {
        "phase_label": "peak",
        "start_date": "2029-11-12",
        "end_date": "2029-11-11",
        "duration_weeks": 1,
        "loading_pattern": "2+1"
      },
      {
        "phase_label": "race",
        "start_date": "2029-11-12",
        "end_date": "2029-11-13",
        "duration_weeks": 1,
        "loading_pattern": "2+1"
      }
    ],
    "quality_score": 90,
    "quality_breakdown": {
      "ramp_rate": 100,
      "taper_compliance": 0,
      "loading_pattern": 68,
      "zone_dis
...
```

**Hard checks**:
- FAIL — 2 fallo(s):
  - `CASCADE_MESO_COUNT: ran 0/4 proposed mesos`
  - `NO_MICRO_PLANS: cascade ran but produced 0 micro plans`

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

- **MICROCYCLE_IDS_MISMATCH** afecta a: S6
- **PIPELINE_ERROR** afecta a: S7, S8
- **NO_ERROR_THROWN** afecta a: S16
- **CASCADE_MESO_COUNT** afecta a: S_CASCADE
- **NO_MICRO_PLANS** afecta a: S_CASCADE

## Cleanup

- Periodizaciones borradas: 1
- Mesociclos borrados: 5
- Microciclos borrados: 0
- Assignments borrados: 0

_Generado: 2026-06-13 15:46_