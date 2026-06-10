# Eval D4.3 — 2026-06-10 19:35

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **3/17** (18%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **657.0s**
- Tokens totales: **0 in / 0 out**

**Top issues detectados (hard checks):**
- HALLUCINATION (6x)
- SETUP (4x)
- NO_REC_SLOT (2x)
- PIPELINE_ERROR (1x)
- micro[e1fc6c25] (1x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | FAIL (1) | N/A | 38.4s | 0 | micro, carga, happy-path |
| S2 | micro | FAIL (1) | N/A | 52.9s | 0 | micro, carga, variacion |
| S3 | micro | FAIL (1) | N/A | 31.5s | 0 | micro, rec, edge |
| S4 | micro | FAIL (1) | N/A | 44.8s | 0 | micro, impacto |
| S5 | micro | FAIL (1) | N/A | 40.6s | 0 | micro, carga, alternativo |
| S14 | micro | FAIL (1) | N/A | 39.6s | 0 | micro, adversarial, gap-catalogo |
| S6 | meso | FAIL (1) | N/A | 12.7s | 0 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 7.3s | 0 | meso, 8-semanas, 4+1 |
| S8 | meso | FAIL (1) | N/A | 10.6s | 0 | meso, 3-semanas, 2+1 |
| S9 | macro | FAIL (1) | skip | 19.9s | 0 | macro, ironman, 24-semanas |
| S10 | macro | FAIL (1) | N/A | 15.0s | 0 | macro, 70.3, 12-semanas |
| S11 | macro | FAIL (1) | N/A | 13.3s | 0 | macro, running, 10k |
| S12 | macro | FAIL (1) | N/A | 16.5s | 0 | macro, multi-evento, olympic |
| S13 | macro | FAIL (1) | N/A | 14.6s | 0 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.1s | 0 | macro, error, rango-corto |
| S16 | macro | PASS (err) | N/A | 15.8s | 0 | macro, quality-gate, 422 |
| S_CASCADE | macro | FAIL (3) | N/A | 282.5s | 0 | macro, meso, micro |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 38.4s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "assignments": [
    {
      "id": "5a76fd5d-1e79-40cf-81e2-fdcbcb6d2225",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 120,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f00b1c93-4fba-4eda-a49d-39247481e331",
      "scheduled_date": "2026-05-27",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "756aa74a-7e2b-447f-a3bf-f4e378ce6240",
      "scheduled_date": "2026-05-28",
      "workout_id": 271,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "a694539a-2835-4e36-ba86-075c134da1f9",
      "scheduled_date": "2026-05-30",
      "workout_id": 5,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "ac55ec7a-08fb-4c8b-a2ae-1e6
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `HALLUCINATION: workout_ids not in catalog: [793]`

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 52.9s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "7f06c2b9-2dc9-46c5-ac43-08e11ecfe7ec",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "7f06c2b9-2dc9-46c5-ac43-08e11ecfe7ec",
  "assignments": [
    {
      "id": "e34259aa-622f-4e07-b6c9-3598dd2643f2",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 140,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "5917aa64-a41d-438c-a574-5f11e0058f14",
      "scheduled_date": "2026-06-02",
      "workout_id": 271,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e2cf57df-5f43-4366-bf8a-3f2d9074a143",
      "scheduled_date": "2026-06-03",
      "workout_id": 793,
      "planned_tss": 60,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "f39589a4-a9c1-469f-9cca-ffb2b8a8dddb",
      "scheduled_date": "2026-06-05",
      "workout_id": 115,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "246802a0-1553-49e1-b4aa-6
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `HALLUCINATION: workout_ids not in catalog: [793]`

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 31.5s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "afce078b-907f-49a1-b450-a203325bd049",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "afce078b-907f-49a1-b450-a203325bd049",
  "assignments": [
    {
      "id": "75ee16a3-17fa-46a2-9324-53c2baf0fb7f",
      "scheduled_date": "2026-06-10",
      "workout_id": 793,
      "planned_tss": 50,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "ee9e8ccc-855d-4af7-8008-d37dd52ae4ef",
      "scheduled_date": "2026-06-13",
      "workout_id": 794,
      "planned_tss": 8,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    }
  ],
  "rationale": "No es posible cumplir todas las reglas: todos los workouts candidatos están en zonas Z6–Z8 (alta intensidad), y la regla indica máximo 2 sesiones Z4+ mientras que también se exige seleccionar 3–6 sesiones. He asignado una opción de ciclismo y otra sesión de baja TSS como propuesta temporal, pero para completar una semana CARGA conforme a las reglas necesito más workouts en Z1–Z2 (o permiso para >2 sesiones Z4+). Por favor proporciona sesiones de baja
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `HALLUCINATION: workout_ids not in catalog: [793, 794]`

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 44.8s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "4131a6f9-1d13-42f8-8c84-80a9d40d04b8",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "4131a6f9-1d13-42f8-8c84-80a9d40d04b8",
  "assignments": [
    {
      "id": "86e0b63b-c7b2-4c51-8de1-0e53fa631748",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e924b817-296c-4409-9a44-a9fb318a7438",
      "scheduled_date": "2026-06-02",
      "workout_id": 793,
      "planned_tss": 60,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "ab205bad-e4e8-409a-ade0-b4c6dcdf4642",
      "scheduled_date": "2026-06-03",
      "workout_id": 272,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "79436dcc-1b7c-4f3e-9e4a-312ebb9a7887",
      "scheduled_date": "2026-06-05",
      "workout_id": 253,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d59450cc-661a-44dc-a672-b2
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `HALLUCINATION: workout_ids not in catalog: [793]`

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 40.6s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "f7d7570e-2eaf-4d06-a89c-0103866f9cb0",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "f7d7570e-2eaf-4d06-a89c-0103866f9cb0",
  "assignments": [
    {
      "id": "f829417e-615d-4e45-9f55-050360a61011",
      "scheduled_date": "2026-06-08",
      "workout_id": 113,
      "planned_tss": 120,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "680591f6-eb89-4287-9d60-d51091f196c1",
      "scheduled_date": "2026-06-10",
      "workout_id": 271,
      "planned_tss": 20,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "e054c5e5-f4e8-4c53-8716-dd5358ddd8d1",
      "scheduled_date": "2026-06-11",
      "workout_id": 793,
      "planned_tss": 30,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "6363d7e4-1d3f-4b61-9661-67d351c76e81",
      "scheduled_date": "2026-06-13",
      "workout_id": 5,
      "planned_tss": 30,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "ec58d6ae-4b89-407d-90a4-132
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `HALLUCINATION: workout_ids not in catalog: [793]`

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 39.6s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "persist": false
}
```

**Output** (compacto):
```json
{
  "mode": "micro",
  "microcycle_id": "50d9202a-c776-418e-adae-1d8fa53e7db6",
  "assignments": [
    {
      "id": "4c9f64a3-a6da-4900-9c9f-a8c71782e6c4",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "c5fd6715-632d-41ca-8049-4a09e8d6d4d4",
      "scheduled_date": "2026-05-27",
      "workout_id": 248,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "532bd482-2a15-4a0d-b525-d0e382b15860",
      "scheduled_date": "2026-05-29",
      "workout_id": 203,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f0b21fd3-0708-41d8-87d5-d1cfd4132c22",
      "scheduled_date": "2026-05-30",
      "workout_id": 793,
      "planned_tss": 70,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "9acada4a-f662-4850-9726-ca
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `HALLUCINATION: workout_ids not in catalog: [793]`

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 12.7s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "7561f234-3f56-4bb0-b33d-1e2edb64c2c0",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 65,
  "ctl_objetivo": 75,
  "loading_pattern": "3+1",
  "cascade": false
}
```

**Output** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "7561f234-3f56-4bb0-b33d-1e2edb64c2c0",
  "microcycle_ids": [
    "8157962e-469b-4df1-94eb-d047ad36a937",
    "19da2a57-1af6-4450-b52b-28efc2c06ae0",
    "6ca8253a-a3f4-4f2e-972c-3e5997eca442"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "8157962e-469b-4df1-94eb-d047ad36a937",
      "type": "CARGA",
      "target_tss": 386,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "19da2a57-1af6-4450-b52b-28efc2c06ae0",
      "type": "CARGA",
      "target_tss": 469,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "6ca8253a-a3f4-4f2e-972c-3e5997eca442",
      "type": "IMPACTO",
      "target_tss": 551,
      "intensity_multiplier": 1
    }
  ],
  "rationale": "El patrón 3+1 en fase general permite acumular volumen progresivamente en semanas de carga manteniendo la fatiga manejable y reservando una recuperación al final del bloque para c
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `NO_REC_SLOT: no recovery week in 3-week mesocycle`

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 7.3s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "bc34979b-acd0-4898-a983-6686363a7726",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 70,
  "ctl_objetivo": 85,
  "loading_pattern": "4+1",
  "cascade": false
}
```

**Output** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "bc34979b-acd0-4898-a983-6686363a7726",
  "microcycle_ids": [
    "0fa75735-07f4-4b15-9689-e5f77174de85",
    "d366d94c-40f4-4f90-915a-12908e4cce97",
    "7390f06c-54bb-49ca-82e3-a4820c1ab5a3",
    "1dbcca76-623e-4894-bc3c-56638fb1ed02",
    "1a58f88c-509d-4d3c-bd16-e306d490f070",
    "65a084fe-eb3a-4e37-882b-81d35908c546",
    "c3ed012f-0f32-45bd-b1cd-e8967a38258f"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "0fa75735-07f4-4b15-9689-e5f77174de85",
      "type": "CARGA",
      "target_tss": 437,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "d366d94c-40f4-4f90-915a-12908e4cce97",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "7390f06c-54bb-49ca-82e3-a4820c1ab5a3",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_multiplier": 0.85
    },
    {
      "week_numb
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S8 — Meso 3 semanas 2+1 — ciclo corto edge case

**Tags**: meso, 3-semanas, 2+1, edge
**Modo**: meso | **Latencia**: 10.6s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "746ad63c-d841-4553-b27e-5aee88ad5f95",
  "athlete_id": "f9c80290-70b2-4c30-8bfd-158a38746fd5",
  "ctl_actual": 60,
  "ctl_objetivo": 65,
  "loading_pattern": "2+1",
  "cascade": false
}
```

**Output** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "746ad63c-d841-4553-b27e-5aee88ad5f95",
  "microcycle_ids": [
    "a43ecaa2-2ac0-4ded-8f8c-72a5c2638f78",
    "19f8ca1c-d313-4e2f-98bb-e80de707db6f"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "a43ecaa2-2ac0-4ded-8f8c-72a5c2638f78",
      "type": "CARGA",
      "target_tss": 334,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "19f8ca1c-d313-4e2f-98bb-e80de707db6f",
      "type": "IMPACTO",
      "target_tss": 478,
      "intensity_multiplier": 1
    }
  ],
  "rationale": "En la fase general el patrón 2+1 favorece acumulación progresiva de volumen con gestión de fatiga: semanas de carga controlada alternan con semanas de mayor impacto para estimular adaptaciones aeróbicas y capacidad de trabajo. La CARGA (x0.7) modera la fatiga mientras la semana IMPACTO (x1) aporta la mayor parte del estímulo necesario para acercarse al TSS medio objetivo (477.75), y la recuperación plan
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `NO_REC_SLOT: no recovery week in 2-week mesocycle`

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 19.9s | **Tokens**: 0in / 0out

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
**Modo**: macro | **Latencia**: 15.0s | **Tokens**: 0in / 0out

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

**Output** (compacto):
```json
{
  "mode": "macro",
  "periodization_id": "2eeb4147-1446-4d2e-ae7b-da3be4dfb3e6",
  "mesocycle_ids": [
    "1448e6d5-8db8-4766-9ce0-882c6678f970",
    "cd4460a9-5792-4a54-99b8-e77edd8d6587",
    "8feb89e5-477b-413a-b76c-ad072141c304"
  ],
  "quality_score": 77,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 75,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El plan sigue la filosofía 80/20 y aplica una progresión de carga controlada para elevar CTL desde 75 hacia 88 sin picos abruptos. El mesociclo base establece base aeróbica y técnica de forma conservadora; el bloque de build de 6 semanas desarrolla capacidad específica combinando semanas de impacto y recuperación para consolidar adaptación; el peak afina intensidad y facilita el afilado final hacia la 70.3 en marzo.",
  "warnings": [
    "[quality:loading_pattern:info] Semana 3: desvío de carga 15%.",
    "[quality:loading_patt
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `SETUP: mesocycles not found in DB — cannot validate`

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 13.3s | **Tokens**: 0in / 0out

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

**Output** (compacto):
```json
{
  "mode": "macro",
  "periodization_id": "ee15ef14-0417-4f89-a4d4-1924ab2ea323",
  "mesocycle_ids": [
    "86fb2e01-02b4-403f-ae68-0552b818625c"
  ],
  "quality_score": 61,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 0,
    "loading_pattern": 100,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "Este mesociclo base de 8 semanas con patrón 4+1 aporta una progresión controlada de carga y recuperación, adecuada para un atleta N5 que busca elevar CTL de 55 a 65 antes del 10k. La metodología 80/20 preserva la mayor parte del volumen en intensidades fáciles y concentra la calidad en las semanas de impacto para mejorar velocidad y umbral. La semana de recuperación intermedia facilita la consolidación de adaptaciones y reduce el riesgo de fatiga acumulada antes de reanudar carga.",
  "warnings": [
    "[quality:taper_compliance:critical] Evento 00000000-0000-4000-a000-000000001101 (prioridad A): reducción real -22
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `SETUP: mesocycles not found in DB — cannot validate`

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 16.5s | **Tokens**: 0in / 0out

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

**Output** (compacto):
```json
{
  "mode": "macro",
  "periodization_id": "4a2bbc7e-af85-48a9-90fb-97103842e291",
  "mesocycle_ids": [
    "cefbad23-f8e5-4fcf-9e47-330cbf2d41c8",
    "94bac1fc-90f7-4cad-83a8-1278b7ba8847",
    "148c94ad-841c-4603-8566-bb713300f80a"
  ],
  "quality_score": 63,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 35,
    "loading_pattern": 69,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El plan progresa lógicamente desde una base aeróbica polarizada hacia mayor intensidad y afinamiento: un mesociclo base de 4 semanas consolida fondo 80/20 y finaliza con un impacto inicial, el build de 6 semanas introduce estímulos específicos con recuperación intermedia y sitúa el 5k (B) para aprovechar un pico de forma, y el peak de 6 semanas alterna bloques de impacto y recuperación para afinar la forma hacia el olímpico (A). La dosificación escalonada y las semanas de recuperación permiten elevar el CTL desde 70 al objetivo 
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `SETUP: mesocycles not found in DB — cannot validate`

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 14.6s | **Tokens**: 0in / 0out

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

**Output** (compacto):
```json
{
  "mode": "macro",
  "periodization_id": "3f65e706-b235-41ae-b14d-6e7f772bc923",
  "mesocycle_ids": [
    "6e867f6f-ff16-42bb-9a95-921a3e94c580"
  ],
  "quality_score": 61,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 0,
    "loading_pattern": 100,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "Este mesociclo de 10 semanas en patrón 4+1 preserva estímulos específicos intercalando semanas de carga y recuperación, acorde con una metodología 80/20 polarizada que prioriza volumen moderado y sesiones incisivas. Para un/a atleta N5 con CTL 80 rumbo a 50, la progresión decreciente de carga ofrece una reducción controlada del estrés (ramp rate negativo) manteniendo adaptaciones útiles. La última semana de recuperación coincide con la fecha del sprint A, favoreciendo frescura para la competición tras haber mantenido dos semanas de impacto previas.",
  "warnings": [
    "offseason: ctl_objetivo (50) < ctl_actual (8
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `SETUP: mesocycles not found in DB — cannot validate`

**Judge**: no disponible (fallo o timeout)

---

### S15 — Rango muy corto < 4 semanas — debe lanzar 422

**Tags**: macro, error, rango-corto, 422
**Modo**: macro | **Latencia**: 0.1s | **Tokens**: 0in / 0out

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
**Modo**: macro | **Latencia**: 15.8s | **Tokens**: 0in / 0out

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
**Modo**: macro | **Latencia**: 282.5s | **Tokens**: 0in / 0out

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

**Output** (compacto):
```json
{
  "macro": {
    "mode": "macro",
    "periodization_id": "800a08f0-b33a-4945-be36-b3a477a5f9a4",
    "mesocycle_ids": [
      "7ce89289-d129-44cb-8124-67c9ca26de8d"
    ],
    "quality_score": 61,
    "quality_breakdown": {
      "ramp_rate": 100,
      "taper_compliance": 0,
      "loading_pattern": 100,
      "zone_distribution": 70,
      "event_proximity": 100,
      "catalog_match": 0
    },
    "rationale": "El mesociclo de base de 8 semanas con patrón 4+1 genera una progresión de carga controlada y repetida, adecuada para elevar CTL de 65 hacia 75 manteniendo la metodología 80/20. Las semanas de carga crecientes intercaladas con una descarga central facilitan adaptaciones aeróbicas y manejo de fatiga, mientras que la distribución polarizada preserva calidad en sesiones intensas. La estructura culmina temporalmente cerca del objetivo sprint, permitiendo llegar con una base de forma sólida y controlada.",
    "warnings": [
      "[quality:taper_compliance:critical] Evento 00000
...
```

**Hard checks**:
- FAIL — 3 fallo(s):
  - `micro[e1fc6c25]: HALLUCINATION: workout_ids not in catalog: [793]`
  - `micro[090fbe72]: HALLUCINATION: workout_ids not in catalog: [793]`
  - `micro[80968430]: HALLUCINATION: workout_ids not in catalog: [793]`

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

- **HALLUCINATION** afecta a: S1, S2, S3, S4, S5, S14
- **NO_REC_SLOT** afecta a: S6, S8
- **PIPELINE_ERROR** afecta a: S9
- **SETUP** afecta a: S10, S11, S12, S13
- **micro[e1fc6c25]** afecta a: S_CASCADE
- **micro[090fbe72]** afecta a: S_CASCADE
- **micro[80968430]** afecta a: S_CASCADE

## Cleanup

- Periodizaciones borradas: 5
- Mesociclos borrados: 9
- Microciclos borrados: 7
- Assignments borrados: 0

_Generado: 2026-06-10 19:35_