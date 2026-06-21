# Eval D4.3 — 2026-06-17 15:36

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **17/17** (100%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **434.1s**
- Tokens totales: **54.528 in / 30.767 out**

**Hard checks: todos pasaron.**

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 50.2s | 10.537 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 35.8s | 10.442 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 47.5s | 10.732 | micro, rec, edge |
| S4 | micro | PASS | N/A | 45.0s | 10.803 | micro, impacto |
| S5 | micro | PASS | N/A | 40.2s | 10.315 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 34.5s | 10.415 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 6.9s | 1062 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 9.9s | 1415 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 7.8s | 1150 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 26.9s | 3465 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 25.4s | 2894 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 22.0s | 2310 | macro, running, 10k |
| S12 | macro | PASS | N/A | 17.1s | 2723 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 27.6s | 2396 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.3s | 0 | macro, error, rango-corto |
| S16 | macro | PASS | N/A | 19.2s | 2127 | macro, quality-gate, warning |
| S_CASCADE | macro | PASS | N/A | 17.3s | 2509 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 50.2s | **Tokens**: 7666in / 2871out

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
      "id": "3b312cf5-6f6f-4d71-bab1-179174d1a47e",
      "scheduled_date": "2026-05-25",
      "workout_id": 197,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "8f971c83-56dc-4e95-b6f8-0a0e99c90442",
      "scheduled_date": "2026-05-26",
      "workout_id": 5,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "122732b9-ef3b-46db-adb7-e992170bec22",
      "scheduled_date": "2026-05-27",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "1dbfd9a2-de91-436c-8ed6-4284847abb1c",
      "scheduled_date": "2026-05-29",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "9e9e0
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 35.8s | **Tokens**: 7627in / 2815out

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
      "id": "ba8ecc62-399b-4eb1-b5b0-0ed8e5ec7dec",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 75,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f6dabd3f-5ce6-403b-bab8-f8624bbed702",
      "scheduled_date": "2026-06-02",
      "workout_id": 271,
      "planned_tss": 75,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "7fae38ea-eede-4f0b-a1fa-f7f7c402dd5a",
      "scheduled_date": "2026-06-03",
      "workout_id": 5,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "1015ad6c-2221-46b1-93c5-d787a1cdd8d6",
      "scheduled_date": "2026-06-04",
      "workout_id": 265,
      "planned_tss": 75,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e78bf
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 47.5s | **Tokens**: 7666in / 3066out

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
      "id": "f87ea34b-35c3-474c-b33b-0aee4d7f56a3",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "4b3c5ca7-69d2-4a87-ba2b-5c02fee35b9a",
      "scheduled_date": "2026-06-09",
      "workout_id": 163,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "5b118243-0fca-44e3-9c32-089071101652",
      "scheduled_date": "2026-06-10",
      "workout_id": 5,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "a0e9df66-2390-4ed9-b4cf-d0ebfff90d9b",
      "scheduled_date": "2026-06-11",
      "workout_id": 122,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "24e9b
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 45.0s | **Tokens**: 7666in / 3137out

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
      "id": "f1f6e730-4fb6-4ded-af06-0df7b5fcf7d1",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "b873de8b-268d-4775-84a5-9fdc89708455",
      "scheduled_date": "2026-06-02",
      "workout_id": 793,
      "planned_tss": 60,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "bbe90a75-2366-43d6-87c7-7110904ccc11",
      "scheduled_date": "2026-06-03",
      "workout_id": 5,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "f265b1ea-813a-418c-b3f7-e155464a2d14",
      "scheduled_date": "2026-06-04",
      "workout_id": 266,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "4da9a
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 40.2s | **Tokens**: 7627in / 2688out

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
      "id": "83eaa382-145f-40c2-87af-b9f3fdd7c395",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "2747f085-2964-4e7b-bbe9-426ac2b3949c",
      "scheduled_date": "2026-06-09",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "86f7695a-79b3-4809-aa27-6beaab030000",
      "scheduled_date": "2026-06-10",
      "workout_id": 5,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "3e183d05-987b-4959-a3bc-365fca186aef",
      "scheduled_date": "2026-06-11",
      "workout_id": 272,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "fa7e5
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 34.5s | **Tokens**: 7666in / 2749out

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
      "id": "81743c0e-6ae4-48b6-98fd-176136194bf3",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d1d62aa0-d1a9-438f-bb1b-c7564b5bdecd",
      "scheduled_date": "2026-05-26",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "21e37766-d298-4482-8b6c-f75a5170b2cc",
      "scheduled_date": "2026-05-27",
      "workout_id": 253,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "a14d7bba-3d75-4b04-a81c-882cd770a5e8",
      "scheduled_date": "2026-05-28",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "ce9f7
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 6.9s | **Tokens**: 461in / 601out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "db67988f-5979-4040-b27c-244b515f252d",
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
  "proposal_id": "6125106a-4773-4654-853d-99badda7f8e4",
  "mesocycle_id": "db67988f-5979-4040-b27c-244b515f252d",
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
  "rationale": "El patrón 3+1 es idóneo en fase general porque permite acumular volumen y tolerancia mediante semanas de carga progresiva antes de un pico de impacto, optimizando adaptación sin sobreentrenar. La secuencia 386→469→551 TS
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 9.9s | **Tokens**: 545in / 870out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "7a4b0222-4ff5-4437-bf63-17fd8c40ad25",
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
  "proposal_id": "9d8f4ee8-eae4-4c03-adfc-324e6406fedb",
  "mesocycle_id": "7a4b0222-4ff5-4437-bf63-17fd8c40ad25",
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
**Modo**: meso | **Latencia**: 7.8s | **Tokens**: 440in / 710out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "cc42fac1-e62e-4b48-8250-59413723d605",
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
  "proposal_id": "a2058081-aa17-412f-8bf8-607de2f8f573",
  "mesocycle_id": "cc42fac1-e62e-4b48-8250-59413723d605",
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
  "rationale": "El patrón 2+1 en fase general permite un bloque corto de acumulación y estímulo (semana CARGA + semana IMPACTO) para desarrollar base aeróbica y tolerancia al volumen, seguido de una semana REC para consolidar adaptaciones y gestionar fatiga. La progresión CARGA (334 TSS) → IMPACTO (478 TSS) → REC (239 TSS) alinea el estímulo con el TSS medio objetivo (477.75), con
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 26.9s | **Tokens**: 1292in / 2173out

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
  "periodization_id": "bc24a63d-2969-4768-852f-eab322a91636"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "b2cf4b2d-f03f-4afd-929a-df140d479948",
  "periodization_id": "bc24a63d-2969-4768-852f-eab322a91636",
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
**Modo**: macro | **Latencia**: 25.4s | **Tokens**: 1020in / 1874out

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
  "periodization_id": "2f893201-9e5f-454b-8c2f-4873a5d74afd"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "be06ca9e-f5c3-4cc6-af5d-679e7d66e259",
  "periodization_id": "2f893201-9e5f-454b-8c2f-4873a5d74afd",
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
**Modo**: macro | **Latencia**: 22.0s | **Tokens**: 922in / 1388out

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
  "periodization_id": "d7eb9802-6b19-4cfd-a889-096d397b1003"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "884406d3-c607-45f8-910c-a76563de0e18",
  "periodization_id": "d7eb9802-6b19-4cfd-a889-096d397b1003",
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
**Modo**: macro | **Latencia**: 17.1s | **Tokens**: 1125in / 1598out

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
  "proposal_id": "e96b0089-4aa9-47af-a758-72a278c133a7",
  "periodization_id": "f9473c9e-ba09-4327-9e97-729a9967bb4c",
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
    "loading_pattern": 69,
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
**Modo**: macro | **Latencia**: 27.6s | **Tokens**: 965in / 1431out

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
  "periodization_id": "6f1a15e1-c5c5-4d47-9085-67d06d339933"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "3e051b65-affd-4d29-97f3-1e76d160ad3e",
  "periodization_id": "6f1a15e1-c5c5-4d47-9085-67d06d339933",
  "proposed_mesocycles": [
    {
      "phase_label": "base",
      "start_date": "2028-08-28",
      "end_date": "2028-09-24",
      "duration_weeks": 4,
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
      "phase_label": "taper",
      "start_date": "2028-10-23",
      "end_date": "2028-10-29",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 95,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 78,
    "zone_distribution": 0,
    "even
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
  "periodization_id": "dedcdfe6-160e-4322-964c-5e17edab4449"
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
**Modo**: macro | **Latencia**: 19.2s | **Tokens**: 920in / 1207out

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
  "periodization_id": "9185847e-192a-403b-ae00-f990a8e93c89"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "3c6f4028-d633-490e-aed7-fb9d267c0cd2",
  "periodization_id": "9185847e-192a-403b-ae00-f990a8e93c89",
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
**Modo**: macro | **Latencia**: 17.3s | **Tokens**: 920in / 1589out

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
  "periodization_id": "dcc7b368-928b-4b4d-aeff-5fd13a285124"
}
```

**Output** (compacto):
```json
{
  "mode": "macro",
  "proposal_id": "0413be0f-8df8-4a40-bd8a-6fbc5fcd8a2a",
  "periodization_id": "dcc7b368-928b-4b4d-aeff-5fd13a285124",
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
- Mesociclos borrados: 31
- Microciclos borrados: 85
- Assignments borrados: 0
- Proposals borradas: 7

_Generado: 2026-06-17 15:36_