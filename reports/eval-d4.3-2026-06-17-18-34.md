# Eval D4.3 — 2026-06-17 18:34

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **17/17** (100%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **388.6s**
- Tokens totales: **54.875 in / 36.127 out**

**Hard checks: todos pasaron.**

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 32.1s | 10.428 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 39.2s | 11.606 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 31.6s | 10.545 | micro, rec, edge |
| S4 | micro | PASS | N/A | 43.3s | 11.909 | micro, impacto |
| S5 | micro | PASS | N/A | 32.4s | 11.503 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 53.7s | 11.490 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 8.3s | 1160 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 7.6s | 1249 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 7.2s | 1203 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 16.8s | 2915 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 19.2s | 2693 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 18.9s | 2551 | macro, running, 10k |
| S12 | macro | PASS | N/A | 18.6s | 3089 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 16.5s | 2464 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.3s | 0 | macro, error, rango-corto |
| S16 | macro | PASS | N/A | 18.5s | 2773 | macro, quality-gate, warning |
| S_CASCADE | macro | PASS | N/A | 24.0s | 3424 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 32.1s | **Tokens**: 7666in / 2762out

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
      "id": "c5048e1c-f68a-4718-b909-81836c46bf36",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "de5a833b-3bad-4c2f-9d22-4566fa7f519a",
      "scheduled_date": "2026-05-26",
      "workout_id": 197,
      "planned_tss": 65,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d41a4038-0036-4a3c-95f9-2d0a5459eaa7",
      "scheduled_date": "2026-05-27",
      "workout_id": 138,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "9b7595b4-c1f6-4d03-a1da-1d55e043d7a6",
      "scheduled_date": "2026-05-28",
      "workout_id": 155,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "7d7
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 39.2s | **Tokens**: 7627in / 3979out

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
      "id": "71c8d948-569b-4e8c-90b2-46875d147117",
      "scheduled_date": "2026-06-01",
      "workout_id": 103,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "3702107f-f13e-41a2-81e9-3fbaffa859a8",
      "scheduled_date": "2026-06-02",
      "workout_id": 5,
      "planned_tss": 40,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "786040da-6bcb-4e74-81d6-ca402998bb52",
      "scheduled_date": "2026-06-03",
      "workout_id": 108,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "3ea3ce70-e79f-43ce-86c1-c71e886f9b5f",
      "scheduled_date": "2026-06-04",
      "workout_id": 15,
      "planned_tss": 40,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "bea2bf
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 31.6s | **Tokens**: 7666in / 2879out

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
      "id": "97fe8292-46f3-40ca-a571-cbf1cb5c0882",
      "scheduled_date": "2026-06-08",
      "workout_id": 163,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "60fc2379-f391-4617-858b-e8d98c1ee8cd",
      "scheduled_date": "2026-06-09",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "b587360d-de08-4e48-887e-f1255ad04851",
      "scheduled_date": "2026-06-10",
      "workout_id": 793,
      "planned_tss": 55,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "0f8cf804-33a4-4ffc-bd76-e2bf1e2935e2",
      "scheduled_date": "2026-06-11",
      "workout_id": 155,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "33d
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 43.3s | **Tokens**: 7666in / 4243out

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
      "id": "ceee61ca-e10f-464d-a7f0-628c51503657",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "70706dc9-b65d-4b46-b80b-f798f369b04d",
      "scheduled_date": "2026-06-03",
      "workout_id": 262,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "1063e695-8220-4f9b-9550-ac90e2c3dfce",
      "scheduled_date": "2026-06-05",
      "workout_id": 105,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "36fe4dc4-c253-4e77-9595-8782869d561a",
      "scheduled_date": "2026-06-07",
      "workout_id": 205,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    }
  ],
  "quality_sco
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 32.4s | **Tokens**: 7627in / 3876out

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
      "id": "b1add443-0433-4002-a729-a4eb15cf2835",
      "scheduled_date": "2026-06-08",
      "workout_id": 138,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "a28e1131-a937-4b56-9c6e-6a79e90c9246",
      "scheduled_date": "2026-06-09",
      "workout_id": 103,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "0be4ecea-82f4-401f-af04-9ef3d8032191",
      "scheduled_date": "2026-06-10",
      "workout_id": 118,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "467ceac0-6f4c-4bed-bcd8-8e152da0af49",
      "scheduled_date": "2026-06-12",
      "workout_id": 163,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "b7f
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 53.7s | **Tokens**: 7666in / 3824out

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
      "id": "9a879dc8-dba4-4fab-84a4-1d5f83209fd3",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "166d231f-2bb7-4067-9c64-384f3d94c924",
      "scheduled_date": "2026-05-27",
      "workout_id": 248,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "9e9f5b4c-c106-42b5-b50a-8e0dcbaca42d",
      "scheduled_date": "2026-05-28",
      "workout_id": 793,
      "planned_tss": 70,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "621b8ae7-07c0-4685-87e7-79267818392f",
      "scheduled_date": "2026-05-30",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "40964
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 8.3s | **Tokens**: 461in / 699out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "bab6bc00-3102-4ffd-9011-4c164b7f3691",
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
  "proposal_id": "f43cb732-cbdb-4089-92bc-ffa60f7b08bf",
  "mesocycle_id": "bab6bc00-3102-4ffd-9011-4c164b7f3691",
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
  "rationale": "El patrón 3+1 es apropiado en la fase general porque permite acumular estímulo y desarrollar capacidad aeróbica mediante tres semanas progresivas de carga con una semana de recuperación para consolidar adaptaciones. La p
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 7.6s | **Tokens**: 545in / 704out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "54b47b58-7f2b-4e10-8829-adb6c9f9c4b2",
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
  "proposal_id": "46e42bc5-0a12-4479-85ff-5da20ed56caa",
  "mesocycle_id": "54b47b58-7f2b-4e10-8829-adb6c9f9c4b2",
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
**Modo**: meso | **Latencia**: 7.2s | **Tokens**: 440in / 763out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "05888533-f43b-4f82-88ec-5e5bd8fe5cea",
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
  "proposal_id": "f1c4f02f-2503-453a-ae66-569f400c4ebe",
  "mesocycle_id": "05888533-f43b-4f82-88ec-5e5bd8fe5cea",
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
  "rationale": "El patrón 2+1 en fase general permite acumular estímulo durante dos semanas con progresión controlada y cerrar con una semana de recuperación para consolidar adaptaciones y reducir fatiga acumulada. La secuencia CARGA (334) → IMPACTO (478) → REC (239) incrementa el estrés de forma progresiva antes de descargar, manteniendo el equilibrio de TSS necesario para el obj
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 16.8s | **Tokens**: 1349in / 1566out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S9-Ironman-24w",
  "start_date": "2026-06-24",
  "end_date": "2026-12-09",
  "ctl_actual": 65,
  "ctl_objetivo": 90,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000000901",
      "event_date": "2026-12-02",
      "priority": "A",
      "distance": "ironman"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "063117de-e856-4458-b6f4-f5b0522dcc44"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "978ccc01-bb81-4b9e-82a7-ab3362902107",
  "periodization_id": "063117de-e856-4458-b6f4-f5b0522dcc44",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2026-06-29",
      "end_date": "2026-09-13",
      "duration_weeks": 11,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2026-09-14",
      "end_date": "2026-11-01",
      "duration_weeks": 7,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2026-11-02",
      "end_date": "2026-11-29",
      "duration_weeks": 4,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2026-11-30",
      "end_date": "2026-12-13",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 97,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 85,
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
**Modo**: macro | **Latencia**: 19.2s | **Tokens**: 1077in / 1616out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S10-703-12w",
  "start_date": "2027-01-03",
  "end_date": "2027-03-28",
  "ctl_actual": 75,
  "ctl_objetivo": 88,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001001",
      "event_date": "2027-03-21",
      "priority": "A",
      "distance": "70.3"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "4f1b9e7d-5ac3-418d-ae8b-8880f0f0a040"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "cde6fda7-f1d0-4fd8-ba1c-7ee6b25c66e9",
  "periodization_id": "4f1b9e7d-5ac3-418d-ae8b-8880f0f0a040",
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
      "end_date": "2027-03-14",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-03-15",
      "end_date": "2027-03-28",
      "duration_weeks": 2,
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

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 18.9s | **Tokens**: 979in / 1572out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S11-10k-8w",
  "start_date": "2027-07-22",
  "end_date": "2027-09-16",
  "ctl_actual": 55,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001101",
      "event_date": "2027-09-09",
      "priority": "A",
      "distance": "10k"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "186be47f-802d-41ef-8520-604306356153"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "b7ecb0dc-8404-4ea6-9414-82a9422333e2",
  "periodization_id": "186be47f-802d-41ef-8520-604306356153",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2027-07-26",
      "end_date": "2027-08-15",
      "duration_weeks": 3,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2027-08-16",
      "end_date": "2027-09-05",
      "duration_weeks": 3,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2027-09-06",
      "end_date": "2027-09-12",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-09-13",
      "end_date": "2027-09-19",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 92,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 62,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 18.6s | **Tokens**: 1182in / 1907out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S12-Olympic-5k-16w",
  "start_date": "2028-02-07",
  "end_date": "2028-05-29",
  "ctl_actual": 70,
  "ctl_objetivo": 82,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001201",
      "event_date": "2028-04-03",
      "priority": "B",
      "distance": "5k"
    },
    {
      "id": "00000000-0000-4000-a000-000000001202",
      "event_date": "2028-05-22",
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
  "proposal_id": "607ba40f-46cf-42bc-9016-c442f8bead3e",
  "periodization_id": "8c7d823a-93b8-4d8b-ae09-27bdc1bc817d",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2028-02-07",
      "end_date": "2028-04-02",
      "duration_weeks": 8,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2028-04-03",
      "end_date": "2028-05-07",
      "duration_weeks": 5,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2028-05-08",
      "end_date": "2028-05-21",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2028-05-22",
      "end_date": "2028-05-28",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 93,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 68,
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
**Modo**: macro | **Latencia**: 16.5s | **Tokens**: 970in / 1494out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S13-offseason",
  "start_date": "2028-08-25",
  "end_date": "2028-11-03",
  "ctl_actual": 80,
  "ctl_objetivo": 50,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001301",
      "event_date": "2028-10-27",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 40,
  "periodization_id": "c89878e0-3cdb-44c0-89a8-a4da31b81165"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "7a70d69a-4b96-4053-9532-0a77ac177b41",
  "periodization_id": "c89878e0-3cdb-44c0-89a8-a4da31b81165",
  "proposed_mesocycles": [
    {
      "phase_label": "maintenance",
      "start_date": "2028-08-25",
      "end_date": "2028-10-26",
      "duration_weeks": 9,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2028-10-27",
      "end_date": "2028-11-02",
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
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El plan encaja con un periodo de offseason/detraining al bajar el CTL de 80 a 50 mediante un rampeo negativo sostenido y bloques 3+1: permite descarga progresiva sin perder estructura. La fase de mantenimiento de 9 semanas mantiene base aeróbica con distribución 
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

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
  "start_date": "2029-03-13",
  "end_date": "2029-04-02",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001501",
      "event_date": "2029-03-31",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 60,
  "periodization_id": "c2b99a95-87df-442c-b8cc-7b957acf3731"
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
**Modo**: macro | **Latencia**: 18.5s | **Tokens**: 977in / 1796out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S16-quality-gate",
  "start_date": "2029-06-21",
  "end_date": "2029-08-16",
  "ctl_actual": 60,
  "ctl_objetivo": 70,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001601",
      "event_date": "2029-08-09",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 95,
  "periodization_id": "0fbcfa05-9496-40b7-aa9f-850466b4a761"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "00957559-2650-4632-a18f-3fa0e418bd71",
  "periodization_id": "0fbcfa05-9496-40b7-aa9f-850466b4a761",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2029-06-25",
      "end_date": "2029-07-15",
      "duration_weeks": 3,
      "loading_pattern": "4+1"
    },
    {
      "phase_label": "build",
      "start_date": "2029-07-16",
      "end_date": "2029-08-05",
      "duration_weeks": 3,
      "loading_pattern": "3+1"
    },
    {
      "phase_label": "peak",
      "start_date": "2029-08-06",
      "end_date": "2029-08-12",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2029-08-13",
      "end_date": "2029-08-19",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 92,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 62,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S_CASCADE — 8 semanas → Sprint A — macro integration

**Tags**: macro, integration
**Modo**: macro | **Latencia**: 24.0s | **Tokens**: 977in / 2447out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-MACRO-sprint-8w",
  "start_date": "2029-09-29",
  "end_date": "2029-11-24",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000009001",
      "event_date": "2029-11-17",
      "priority": "A",
      "distance": "sprint"
    }
  ],
  "methodology_id": "e1b3fd6a-52bc-4507-863d-072e5ad45412",
  "quality_threshold": 55,
  "periodization_id": "7b8ad07d-1796-4181-81ab-b4c312bf216a"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "7af87b5e-4125-4ed7-9f26-8f87d27ab4bd",
  "periodization_id": "7b8ad07d-1796-4181-81ab-b4c312bf216a",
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
      "end_date": "2029-11-18",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2029-11-19",
      "end_date": "2029-11-25",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 92,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 63,
    "zone_distribution": 0,
    "even
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

_Ningún hard check fallido._

## Cleanup

- Periodizaciones borradas: 11
- Mesociclos borrados: 29
- Microciclos borrados: 88
- Assignments borrados: 0
- Proposals borradas: 7

_Generado: 2026-06-17 18:34_