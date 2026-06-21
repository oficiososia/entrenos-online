# Eval D4.3 — 2026-06-13 15:59

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **17/17** (100%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **321.2s**
- Tokens totales: **54.595 in / 28.199 out**

**Hard checks: todos pasaron.**

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 28.5s | 10.172 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 27.6s | 10.374 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 34.6s | 10.708 | micro, rec, edge |
| S4 | micro | PASS | N/A | 33.4s | 10.656 | micro, impacto |
| S5 | micro | PASS | N/A | 24.2s | 9859 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 35.4s | 10.436 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 15.0s | 1657 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 9.4s | 1279 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 6.6s | 860 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 18.6s | 3000 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 14.3s | 2465 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 13.5s | 2013 | macro, running, 10k |
| S12 | macro | PASS | N/A | 16.0s | 2519 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 14.0s | 2291 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.3s | 0 | macro, error, rango-corto |
| S16 | macro | PASS | N/A | 14.8s | 2229 | macro, quality-gate, warning |
| S_CASCADE | macro | PASS | N/A | 14.4s | 2276 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 28.5s | **Tokens**: 7666in / 2506out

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
      "id": "dd0e8b5c-32f6-4853-afe6-22266d4a6fa6",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "fc28807b-50db-4b37-9e56-c1fa01652259",
      "scheduled_date": "2026-05-26",
      "workout_id": 158,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "7f75c520-77ae-4363-a55d-b393792e5b92",
      "scheduled_date": "2026-05-27",
      "workout_id": 793,
      "planned_tss": 100,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "5d5d130a-ff68-4fa0-a802-58a4476bd327",
      "scheduled_date": "2026-05-29",
      "workout_id": 271,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 27.6s | **Tokens**: 7627in / 2747out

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
      "id": "5deb17ce-eb50-4e57-861a-1349e4a7f50a",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "aa52a0a3-abda-4d4a-83aa-90d4a37be8dd",
      "scheduled_date": "2026-06-02",
      "workout_id": 197,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "507e515e-7c70-49d8-bf58-6852572425b0",
      "scheduled_date": "2026-06-03",
      "workout_id": 5,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "0d16b4df-f870-4ad4-ac2e-9b9cc605760d",
      "scheduled_date": "2026-06-05",
      "workout_id": 271,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "25642
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 34.6s | **Tokens**: 7666in / 3042out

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
      "id": "b5a080d0-bd76-4277-94b9-ead3106b778e",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "3099a3a1-9e63-409d-9aba-de789691036f",
      "scheduled_date": "2026-06-09",
      "workout_id": 118,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "a712f4d8-9af3-49ed-88db-66df9ccf629c",
      "scheduled_date": "2026-06-10",
      "workout_id": 793,
      "planned_tss": 70,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "410f03ea-cce2-4538-98c7-02ce495ef23e",
      "scheduled_date": "2026-06-11",
      "workout_id": 5,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "d1e23
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 33.4s | **Tokens**: 7666in / 2990out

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
      "id": "bb140ee5-0c48-456d-9764-4531ecb0897d",
      "scheduled_date": "2026-06-01",
      "workout_id": 203,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "ed2bb7e5-9a6d-40d3-a326-c6b71792249d",
      "scheduled_date": "2026-06-02",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "848ec474-65b4-4cd4-9f8f-d31068cb2d01",
      "scheduled_date": "2026-06-03",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "0e18346c-acd6-4f62-bec5-108f0504a562",
      "scheduled_date": "2026-06-05",
      "workout_id": 219,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "802
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 24.2s | **Tokens**: 7627in / 2232out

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
      "id": "b23b4d9b-dcaf-4766-9703-8d17c944767e",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "ce881716-6ad5-4072-9834-38197e6fa060",
      "scheduled_date": "2026-06-09",
      "workout_id": 793,
      "planned_tss": 90,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "55cb8774-03da-40da-84d6-0c0f917febf1",
      "scheduled_date": "2026-06-10",
      "workout_id": 138,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "524ce0e8-5105-4e7c-b9e7-a84e0a10c12c",
      "scheduled_date": "2026-06-11",
      "workout_id": 5,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "b285e
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 35.4s | **Tokens**: 7666in / 2770out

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
      "id": "6a506e85-1b56-47a0-90a2-ebfb2cebe9a5",
      "scheduled_date": "2026-05-25",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "25a9ae30-b2b6-4abf-8b3d-a3edaff56544",
      "scheduled_date": "2026-05-26",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "e48aa51b-1320-4471-813f-86399db84561",
      "scheduled_date": "2026-05-27",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "aae44789-17c5-4f64-b474-10f6ac32be31",
      "scheduled_date": "2026-05-28",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "92a7e
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 15.0s | **Tokens**: 461in / 1196out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "a356ac13-b833-44d5-9d87-7a95aee4908c",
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
  "proposal_id": "d45b10a5-2a84-45db-9a73-1b8f59c42562",
  "mesocycle_id": "a356ac13-b833-44d5-9d87-7a95aee4908c",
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
  "rationale": "El patrón 3+1 es idóneo en fase general porque permite una acumulación progresiva y dosificada de volumen e intensidad: semanas de CARGA crecientes (x0.7 → x0.85) seguidas de una semana de IMPACTO (x1) concentran el TSS 
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 9.4s | **Tokens**: 545in / 734out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "b9f73aa8-e658-48f2-99e5-4429d0a3a39e",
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
  "proposal_id": "d46b909b-7405-4c80-8c77-0220fb3fb5b0",
  "mesocycle_id": "b9f73aa8-e658-48f2-99e5-4429d0a3a39e",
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
**Modo**: meso | **Latencia**: 6.6s | **Tokens**: 440in / 420out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "df96159d-c10f-4a1e-8155-3205dad82ca0",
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
  "proposal_id": "610493f5-9ccd-4116-b653-26677d672374",
  "mesocycle_id": "df96159d-c10f-4a1e-8155-3205dad82ca0",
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
  "rationale": "En fase general, el patrón 2+1 favorece acumulación progresiva de base y un posterior descanso para consolidar adaptaciones; iniciar con una semana dominante de CARGA permite construir volumen y resistencia aeróbica. La secuencia CARGA (334 TSS) → IMPACTO (478 TSS) → REC (239 TSS) concentra el estímulo en las dos primeras semanas y asegura una descarga suficiente p
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 18.6s | **Tokens**: 1328in / 1672out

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
  "proposal_id": "97638182-c47e-4a88-995c-cd0ae35d3bdf",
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
**Modo**: macro | **Latencia**: 14.3s | **Tokens**: 1058in / 1407out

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
  "proposal_id": "e1e005a9-74b7-4ac4-99cc-77ab6eb1521a",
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
**Modo**: macro | **Latencia**: 13.5s | **Tokens**: 921in / 1092out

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
  "proposal_id": "48bb18a3-0f71-4770-959b-5a49f1fd1b86",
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
**Modo**: macro | **Latencia**: 16.0s | **Tokens**: 1100in / 1419out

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
  "proposal_id": "445d52cb-34e5-4b95-b643-9906265b1bf8",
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
**Modo**: macro | **Latencia**: 14.0s | **Tokens**: 986in / 1305out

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
  "proposal_id": "3759a4bf-6e26-4daa-9d67-551123192526",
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
**Modo**: macro | **Latencia**: 0.3s | **Tokens**: 0in / 0out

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
**Modo**: macro | **Latencia**: 14.8s | **Tokens**: 919in / 1310out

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
  "proposal_id": "443d4a1e-6e64-4fc4-91ec-07183803a07a",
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
**Modo**: macro | **Latencia**: 14.4s | **Tokens**: 919in / 1357out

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
  "proposal_id": "d6e2a068-438f-4f64-bdbe-4a59e2b1b3a6",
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

_Ningún hard check fallido._

## Cleanup

- Periodizaciones borradas: 3
- Mesociclos borrados: 3
- Microciclos borrados: 0
- Assignments borrados: 0

_Generado: 2026-06-13 15:59_