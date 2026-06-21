# Eval D4.3 — 2026-06-16 19:12

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **10/17** (59%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **381.6s**
- Tokens totales: **54.573 in / 31.258 out**

**Top issues detectados (hard checks):**
- MATERIALIZE_THREW (7x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 46.8s | 10.434 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 36.0s | 10.939 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 34.2s | 10.213 | micro, rec, edge |
| S4 | micro | PASS | N/A | 40.6s | 10.695 | micro, impacto |
| S5 | micro | PASS | N/A | 33.4s | 10.861 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 37.8s | 10.433 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 8.1s | 1006 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 12.7s | 1342 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 13.5s | 1384 | meso, 3-semanas, 2+1 |
| S9 | macro | FAIL (1) | N/A | 17.4s | 2847 | macro, ironman, 24-semanas |
| S10 | macro | FAIL (1) | N/A | 18.0s | 2716 | macro, 70.3, 12-semanas |
| S11 | macro | FAIL (1) | N/A | 19.5s | 2908 | macro, running, 10k |
| S12 | macro | FAIL (1) | N/A | 19.7s | 2910 | macro, multi-evento, olympic |
| S13 | macro | FAIL (1) | N/A | 14.5s | 2410 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.2s | 0 | macro, error, rango-corto |
| S16 | macro | FAIL (1) | N/A | 13.5s | 2302 | macro, quality-gate, warning |
| S_CASCADE | macro | FAIL (1) | N/A | 15.1s | 2431 | macro, integration |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 46.8s | **Tokens**: 7666in / 2768out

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
      "id": "742e9590-8bd9-4dec-af67-a14ecde152b8",
      "scheduled_date": "2026-05-25",
      "workout_id": 138,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "92a38361-bb3b-4ff9-ad45-6a87e4b6e101",
      "scheduled_date": "2026-05-26",
      "workout_id": 5,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "aedbf0ad-7f58-45b2-87b4-20cfc9e3d5ae",
      "scheduled_date": "2026-05-27",
      "workout_id": 122,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f60927ee-2207-4a9d-a46a-533b5dce1afc",
      "scheduled_date": "2026-05-28",
      "workout_id": 158,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "9926
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 36.0s | **Tokens**: 7627in / 3312out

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
      "id": "127750fc-9a18-4fa7-86a6-03f95cafaf5c",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "c98fc8e7-a32a-46ee-b1f4-d2374ae9c01c",
      "scheduled_date": "2026-06-02",
      "workout_id": 248,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e3a834ab-340c-4cfb-8524-836a21f45991",
      "scheduled_date": "2026-06-03",
      "workout_id": 271,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "af52242a-8bb0-4126-8bd4-a23158fb1ff9",
      "scheduled_date": "2026-06-05",
      "workout_id": 264,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "185
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 34.2s | **Tokens**: 7666in / 2547out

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
      "id": "423002f1-de64-4d67-a53a-41e546ce37b5",
      "scheduled_date": "2026-06-08",
      "workout_id": 248,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "60d59f79-5c84-4820-b601-4873c62c0586",
      "scheduled_date": "2026-06-09",
      "workout_id": 793,
      "planned_tss": 90,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "57a0eb97-a962-43ca-a9d9-afc4cfab27b5",
      "scheduled_date": "2026-06-10",
      "workout_id": 254,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "8cbb7eb8-1886-412d-8087-d0dd6a06d42c",
      "scheduled_date": "2026-06-12",
      "workout_id": 5,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "56713
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 40.6s | **Tokens**: 7666in / 3029out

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
      "id": "1d93cb02-bfc8-484f-9863-aa42174c1356",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "b93ed43c-56b2-4db0-9cb3-d8faf0758b34",
      "scheduled_date": "2026-06-02",
      "workout_id": 5,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "58cac9a7-aa69-45ff-9889-926bc7c90e48",
      "scheduled_date": "2026-06-03",
      "workout_id": 793,
      "planned_tss": 60,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "b4eabb6b-70ab-4935-bbdc-8846e010ec8c",
      "scheduled_date": "2026-06-04",
      "workout_id": 248,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "b66be
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 33.4s | **Tokens**: 7627in / 3234out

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
      "id": "0d489ea9-c52b-431a-9ccb-b2edd1601072",
      "scheduled_date": "2026-06-08",
      "workout_id": 248,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "744a7973-1a4e-4572-bf2e-e5581cdd17eb",
      "scheduled_date": "2026-06-09",
      "workout_id": 203,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "574de1dd-29e3-4174-b3c0-9aa2f20ff077",
      "scheduled_date": "2026-06-10",
      "workout_id": 5,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "08c82e80-c852-4811-91ff-47aa4f444818",
      "scheduled_date": "2026-06-11",
      "workout_id": 254,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "6f3a9
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 37.8s | **Tokens**: 7666in / 2767out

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
      "id": "10bfc889-145f-4f9d-a511-74f05b260b4c",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "40f7297d-5961-4ebb-a2d2-f29ba14052f4",
      "scheduled_date": "2026-05-26",
      "workout_id": 5,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "8f76248d-580a-4830-ad2c-08faec32b62b",
      "scheduled_date": "2026-05-27",
      "workout_id": 271,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "33c710db-c2b1-4d72-9ce5-2b14e6340d89",
      "scheduled_date": "2026-05-28",
      "workout_id": 95,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "ab3b85
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 8.1s | **Tokens**: 461in / 545out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "31053f63-4a31-4bd3-b766-fc5e639e8fc1",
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
  "proposal_id": "3224e214-454f-4505-a39a-9163fa9c550d",
  "mesocycle_id": "31053f63-4a31-4bd3-b766-fc5e639e8fc1",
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
  "rationale": "El patrón 3+1 en fase general facilita acumulación progresiva de carga mediante dos semanas de carga (x0.7 y x0.85) y una semana de impacto (x1) para provocar el estímulo adaptativo máximo, con la semana 3 alcanzando el 
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 12.7s | **Tokens**: 545in / 797out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "8d6ecb11-917b-4243-8a55-d9221e3205da",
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
  "proposal_id": "7ca35a6d-4838-4c3e-be78-b694f9fde627",
  "mesocycle_id": "8d6ecb11-917b-4243-8a55-d9221e3205da",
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
**Modo**: meso | **Latencia**: 13.5s | **Tokens**: 440in / 944out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "67ada368-afba-4d2d-8102-ca6fe8505316",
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
  "proposal_id": "6c8804c3-b5bd-4f04-afe4-1ebb70093f27",
  "mesocycle_id": "67ada368-afba-4d2d-8102-ca6fe8505316",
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
  "rationale": "El patrón 2+1 es apropiado en fase general porque permite acumular volumen y estrés durante dos semanas consecutivas para inducir adaptaciones aeróbicas y neuromusculares, seguido de una semana de recuperación para consolidar la ganancia. La secuencia CARGA (334 TSS) → IMPACTO (478 TSS) → REC (239 TSS) crea un pico controlado en la segunda semana y una reducción al
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 17.4s | **Tokens**: 1328in / 1519out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S9-Ironman-24w",
  "start_date": "2026-06-23",
  "end_date": "2026-12-08",
  "ctl_actual": 65,
  "ctl_objetivo": 90,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000000901",
      "event_date": "2026-12-01",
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
  "proposal_id": "a66a46e4-b94e-43f1-8fd4-abfb2d5c57ef",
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
      "end_date": "2026-11-15",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2026-11-16",
      "end_date": "2026-11-23",
      "duration_weeks": 2,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2026-11-24",
      "end_date": "2026-12-07",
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
- FAIL — 1 fallo(s):
  - `MATERIALIZE_THREW: DbError: proposal has no periodization_id`

**Judge**: no disponible (fallo o timeout)

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 18.0s | **Tokens**: 1058in / 1658out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S10-703-12w",
  "start_date": "2027-01-02",
  "end_date": "2027-03-27",
  "ctl_actual": 75,
  "ctl_objetivo": 88,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001001",
      "event_date": "2027-03-20",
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
  "proposal_id": "cf0ed689-97bc-4fc2-bf54-9dbbc7454583",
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
      "end_date": "2027-03-12",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "taper",
      "start_date": "2027-03-13",
      "end_date": "2027-03-26",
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
- FAIL — 1 fallo(s):
  - `MATERIALIZE_THREW: DbError: proposal has no periodization_id`

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 19.5s | **Tokens**: 921in / 1987out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S11-10k-8w",
  "start_date": "2027-07-21",
  "end_date": "2027-09-15",
  "ctl_actual": 55,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001101",
      "event_date": "2027-09-08",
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
  "proposal_id": "67bdd267-dcca-4baf-9f17-ca539f169030",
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
      "end_date": "2027-09-05",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2027-09-06",
      "end_date": "2027-09-08",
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
  - `MATERIALIZE_THREW: DbError: proposal has no periodization_id`

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 19.7s | **Tokens**: 1100in / 1810out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S12-Olympic-5k-16w",
  "start_date": "2028-02-06",
  "end_date": "2028-05-28",
  "ctl_actual": 70,
  "ctl_objetivo": 82,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001201",
      "event_date": "2028-04-02",
      "priority": "B",
      "distance": "5k"
    },
    {
      "id": "00000000-0000-4000-a000-000000001202",
      "event_date": "2028-05-21",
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
  "proposal_id": "6af956e5-6e2f-4116-9e59-bf458eae2e5a",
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
      "end_date": "2028-05-21",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 96,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 50,
    "loading_pattern": 86,
    "zone_distribution": 0,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "L
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `MATERIALIZE_THREW: DbError: proposal has no periodization_id`

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 14.5s | **Tokens**: 964in / 1446out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S13-offseason",
  "start_date": "2028-08-24",
  "end_date": "2028-11-02",
  "ctl_actual": 80,
  "ctl_objetivo": 50,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001301",
      "event_date": "2028-10-26",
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
  "proposal_id": "6bdcf9a0-8205-4f78-abe2-21d4e8c0f6a2",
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
      "phase_label": "race",
      "start_date": "2028-10-23",
      "end_date": "2028-10-26",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    }
  ],
  "quality_score": 93,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 78,
    "zone_distribution": 0,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `MATERIALIZE_THREW: DbError: proposal has no periodization_id`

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
  "start_date": "2029-03-12",
  "end_date": "2029-04-01",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001501",
      "event_date": "2029-03-30",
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
**Modo**: macro | **Latencia**: 13.5s | **Tokens**: 919in / 1383out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-S16-quality-gate",
  "start_date": "2029-06-20",
  "end_date": "2029-08-15",
  "ctl_actual": 60,
  "ctl_objetivo": 70,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000001601",
      "event_date": "2029-08-08",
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
  "proposal_id": "53c6a151-cdb8-453f-bd74-245a3fefe054",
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
      "end_date": "2029-08-05",
      "duration_weeks": 1,
      "loading_pattern": "2+1"
    },
    {
      "phase_label": "race",
      "start_date": "2029-08-06",
      "end_date": "2029-08-08",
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
  - `MATERIALIZE_THREW: DbError: proposal has no periodization_id`

**Judge**: no disponible (fallo o timeout)

---

### S_CASCADE — 8 semanas → Sprint A — macro integration

**Tags**: macro, integration
**Modo**: macro | **Latencia**: 15.1s | **Tokens**: 919in / 1512out

**Input** (compacto):
```json
{
  "mode": "macro",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "periodization_name": "EVAL-D4.3-MACRO-sprint-8w",
  "start_date": "2029-09-28",
  "end_date": "2029-11-23",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "goal_events": [
    {
      "id": "00000000-0000-4000-a000-000000009001",
      "event_date": "2029-11-16",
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
  "proposal_id": "533c57bb-f779-421a-ad0b-5d45cfb11a96",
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
      "end_date": "2029-11-16",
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
  - `MATERIALIZE_THREW: DbError: proposal has no periodization_id`

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

- **MATERIALIZE_THREW** afecta a: S9, S10, S11, S12, S13, S16, S_CASCADE

## Cleanup

- Periodizaciones borradas: 0
- Mesociclos borrados: 3
- Microciclos borrados: 0
- Assignments borrados: 0
- Proposals borradas: 7
- **Errores de cleanup**: Failed to delete periodizations: invalid input syntax for type uuid: "undefined"

_Generado: 2026-06-16 19:12_