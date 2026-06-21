# Eval D4.3 — 2026-06-13 17:14

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **16/17** (94%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **362.0s**
- Tokens totales: **53.537 in / 27.396 out**

**Top issues detectados (hard checks):**
- PIPELINE_ERROR (1x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 36.8s | 10.568 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 31.4s | 10.720 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 37.5s | 10.859 | micro, rec, edge |
| S4 | micro | PASS | N/A | 33.1s | 10.629 | micro, impacto |
| S5 | micro | PASS | N/A | 30.5s | 10.438 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 27.8s | 10.056 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 8.2s | 951 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 9.2s | 1202 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 11.5s | 1269 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 14.8s | 2631 | macro, ironman, 24-semanas |
| S10 | macro | FAIL (1) | skip | 30.5s | 0 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 16.2s | 2244 | macro, running, 10k |
| S12 | macro | PASS | N/A | 16.5s | 2503 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 15.1s | 2348 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.2s | 0 | macro, error, rango-corto |
| S16 | macro | PASS | N/A | 16.2s | 2312 | macro, quality-gate, warning |
| S_CASCADE | macro | PASS | N/A | 26.3s | 2203 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 36.8s | **Tokens**: 7666in / 2902out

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
      "id": "042b2b91-e4ed-4055-8fee-4017f3ef5e75",
      "scheduled_date": "2026-05-25",
      "workout_id": 248,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "86561c0d-5f63-44dd-be16-085de81021a2",
      "scheduled_date": "2026-05-26",
      "workout_id": 249,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "f0738d55-15f9-44fc-9747-f4f3b942d40a",
      "scheduled_date": "2026-05-27",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "4646eaa3-2adb-43e8-bff1-5d31c6331a49",
      "scheduled_date": "2026-05-28",
      "workout_id": 105,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "506
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 31.4s | **Tokens**: 7627in / 3093out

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
      "id": "1244a1b4-5471-43ec-bf59-843c82e9088f",
      "scheduled_date": "2026-06-01",
      "workout_id": 248,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "12d05f60-1e28-495f-b6c6-c538e1db5ccd",
      "scheduled_date": "2026-06-02",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "39057aec-6f0f-4108-b973-cdd51627c1ac",
      "scheduled_date": "2026-06-04",
      "workout_id": 203,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "ddb5fb3f-99e6-4987-b5a9-09ef8e409773",
      "scheduled_date": "2026-06-05",
      "workout_id": 147,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "3bd
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 37.5s | **Tokens**: 7666in / 3193out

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
      "id": "d0069e4d-b3ad-488b-aed3-8547e36ced49",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 67,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "1d18cc8f-7806-4de1-b8e1-4da5086bd317",
      "scheduled_date": "2026-06-09",
      "workout_id": 203,
      "planned_tss": 67,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "3132fe54-3eae-4625-80c5-88ee2c647c91",
      "scheduled_date": "2026-06-11",
      "workout_id": 5,
      "planned_tss": 66,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "46dd731f-da5e-436c-82f9-32d5f41a9bf1",
      "scheduled_date": "2026-06-12",
      "workout_id": 155,
      "planned_tss": 66,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "c12f9
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 33.1s | **Tokens**: 7666in / 2963out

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
      "id": "9b967cbe-415b-4584-b3cd-21800951f52e",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "720de92d-1d4f-4aac-92b0-dab8ea17ef3a",
      "scheduled_date": "2026-06-02",
      "workout_id": 138,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f4618f6f-c7ad-47f7-8193-14f41aaeedbd",
      "scheduled_date": "2026-06-03",
      "workout_id": 793,
      "planned_tss": 60,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "388dc5fc-74c3-4b86-af54-f05cf471ee22",
      "scheduled_date": "2026-06-04",
      "workout_id": 5,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "bb324
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 30.5s | **Tokens**: 7627in / 2811out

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
      "id": "c64d8521-e810-45fb-829b-b33754892004",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "5846fcb9-78df-4977-9dcb-d06882d9aed8",
      "scheduled_date": "2026-06-09",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "1ec3117a-9d60-41e2-b643-a186362d10d1",
      "scheduled_date": "2026-06-11",
      "workout_id": 248,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e0fa2d92-1540-49b1-8f12-5d5e3b389a10",
      "scheduled_date": "2026-06-12",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "cd7b9
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 27.8s | **Tokens**: 7666in / 2390out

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
      "id": "340d9959-69ed-45b4-b77d-aa72a4cfbbaf",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "ea89e318-61b0-481d-b570-077e49023cdd",
      "scheduled_date": "2026-05-26",
      "workout_id": 793,
      "planned_tss": 90,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "875fa82e-8b53-4b60-ae05-98e89feaa93b",
      "scheduled_date": "2026-05-27",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f5270032-e611-42a8-ad18-e5651e6ed2df",
      "scheduled_date": "2026-05-28",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "bf925
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 8.2s | **Tokens**: 461in / 490out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "6ed55678-d2ac-4e0d-8fa8-95ead6b98885",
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
  "proposal_id": "07547106-b864-4d6f-8949-373969935a45",
  "mesocycle_id": "6ed55678-d2ac-4e0d-8fa8-95ead6b98885",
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
  "rationale": "El patrón 3+1 es idóneo en la fase general porque permite acumular volumen e intensidad de forma progresiva (sem1 386 → sem2 469 → sem3 551), favoreciendo la construcción de base aeróbica y la adaptación neuromuscular. L
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 9.2s | **Tokens**: 545in / 657out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "8a33e9ef-bbc0-41df-9856-2f99272672cc",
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
  "proposal_id": "84ce1821-c4e3-4ee6-8fd6-f117c8985984",
  "mesocycle_id": "8a33e9ef-bbc0-41df-9856-2f99272672cc",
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
**Modo**: meso | **Latencia**: 11.5s | **Tokens**: 440in / 829out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "2a1e6adb-6b8a-4e5a-a1c0-d12e1411677d",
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
  "proposal_id": "4f0a4e7f-4502-4509-8aba-bc20aa783569",
  "mesocycle_id": "2a1e6adb-6b8a-4e5a-a1c0-d12e1411677d",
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
  "rationale": "El patrón 2+1 encaja en fase general porque permite acumular volumen y estímulo durante dos semanas consecutivas (CARGA 334 → IMPACTO 478) para generar adaptación, seguido de una semana REC (239) para asimilar y reducir fatiga. Así se concentra el TSS en las semanas 1-2 y se baja la carga en la 3, favoreciendo progresión y recuperación en línea con el objetivo del 
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 14.8s | **Tokens**: 1328in / 1303out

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
  "proposal_id": "a61b8f48-e032-4311-b334-e94f7b6762b8",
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
**Modo**: macro | **Latencia**: 30.5s | **Tokens**: 0in / 0out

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

**Error**: `OrchestrateError(504, AITimeout): `

**Hard checks**:
- FAIL — 1 fallo(s):
  - `PIPELINE_ERROR: OrchestrateError(504, AITimeout): `

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 16.2s | **Tokens**: 921in / 1323out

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
  "proposal_id": "3c9f6c48-8e43-488a-bf3a-ba1bef150ae0",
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
**Modo**: macro | **Latencia**: 16.5s | **Tokens**: 1100in / 1403out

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
  "proposal_id": "2b3866a8-bd6a-461c-9175-6f16158c4a81",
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
**Modo**: macro | **Latencia**: 15.1s | **Tokens**: 986in / 1362out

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
  "proposal_id": "016fb1dc-f8b8-4787-bdb8-1dd7aa48ea41",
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
**Modo**: macro | **Latencia**: 0.2s | **Tokens**: 0in / 0out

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

### S16 — quality_threshold = 95 — quality gate no bloquea, genera con warning

**Tags**: macro, quality-gate, warning, edge
**Modo**: macro | **Latencia**: 16.2s | **Tokens**: 919in / 1393out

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
  "proposal_id": "e8a9c502-bfaf-4989-a5cd-517172c193b1",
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
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S_CASCADE — 8 semanas → Sprint A — macro integration

**Tags**: macro, integration
**Modo**: macro | **Latencia**: 26.3s | **Tokens**: 919in / 1284out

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
  "mode": "macro",
  "proposal_id": "8d877db2-1cc0-4324-b8fe-ecfd7764065b",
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

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

- **PIPELINE_ERROR** afecta a: S10

## Cleanup

- Periodizaciones borradas: 0
- Mesociclos borrados: 3
- Microciclos borrados: 0
- Assignments borrados: 0
- Proposals borradas: 6
- **Errores de cleanup**: Failed to delete periodizations: invalid input syntax for type uuid: "undefined"

_Generado: 2026-06-13 17:14_