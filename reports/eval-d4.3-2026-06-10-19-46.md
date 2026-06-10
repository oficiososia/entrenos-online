# Eval D4.3 — 2026-06-10 19:46

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **14/17** (82%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **632.9s**
- Tokens totales: **0 in / 0 out**

**Top issues detectados (hard checks):**
- NO_REC_SLOT (2x)
- PIPELINE_ERROR (1x)

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 42.4s | 0 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 38.2s | 0 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 44.6s | 0 | micro, rec, edge |
| S4 | micro | PASS | N/A | 48.5s | 0 | micro, impacto |
| S5 | micro | PASS | N/A | 33.2s | 0 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 43.1s | 0 | micro, adversarial, gap-catalogo |
| S6 | meso | FAIL (1) | N/A | 10.8s | 0 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 10.5s | 0 | meso, 8-semanas, 4+1 |
| S8 | meso | FAIL (1) | N/A | 10.1s | 0 | meso, 3-semanas, 2+1 |
| S9 | macro | FAIL (1) | skip | 17.3s | 0 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 16.2s | 0 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 16.1s | 0 | macro, running, 10k |
| S12 | macro | PASS | N/A | 17.7s | 0 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 13.8s | 0 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.1s | 0 | macro, error, rango-corto |
| S16 | macro | PASS (err) | N/A | 14.9s | 0 | macro, quality-gate, 422 |
| S_CASCADE | macro | PASS | N/A | 254.4s | 0 | macro, meso, micro |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 42.4s | **Tokens**: 0in / 0out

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
      "id": "9333922f-42bc-49e1-b3ed-20d1cc8455b9",
      "scheduled_date": "2026-05-25",
      "workout_id": 158,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "5989e9f9-1777-4946-a2c3-6e55b069f540",
      "scheduled_date": "2026-05-26",
      "workout_id": 113,
      "planned_tss": 55,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "83ef2da5-945f-4059-8680-1d56a629918c",
      "scheduled_date": "2026-05-27",
      "workout_id": 5,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "9c81c1c9-5056-480c-ac8b-2d8f3e279d3f",
      "scheduled_date": "2026-05-29",
      "workout_id": 793,
      "planned_tss": 90,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "a14120fd-7169-4ad8-9474-0ecd
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 38.2s | **Tokens**: 0in / 0out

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
      "id": "4d70b3f6-337e-4e85-ae28-c65628abd77d",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 120,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "fbf6c4c8-d82f-4d34-93ea-377edb4bf57e",
      "scheduled_date": "2026-06-02",
      "workout_id": 203,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "23249de6-38a4-457f-85f2-ad669837157b",
      "scheduled_date": "2026-06-03",
      "workout_id": 793,
      "planned_tss": 30,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "65a5bf45-de10-49a1-90aa-a6e971ab574c",
      "scheduled_date": "2026-06-05",
      "workout_id": 219,
      "planned_tss": 30,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "e263326c-4335-4ce6-8bd0-
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 44.6s | **Tokens**: 0in / 0out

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
      "id": "e48dabe2-c110-483f-a7fd-b443842078c3",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "96d5a157-7a74-43c9-999a-b1dc11e92baa",
      "scheduled_date": "2026-06-10",
      "workout_id": 197,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "3e067fbc-bac8-49a4-8f7f-880351383713",
      "scheduled_date": "2026-06-11",
      "workout_id": 271,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d7d98beb-3b8e-4cae-b148-93145fe383a3",
      "scheduled_date": "2026-06-13",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "6fcc8fc8-0c14-4668-a804-35db
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 48.5s | **Tokens**: 0in / 0out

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
      "id": "800b036e-b03c-4831-bbef-9b6c1f141fe9",
      "scheduled_date": "2026-06-01",
      "workout_id": 254,
      "planned_tss": 90,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "99019246-92a1-4e4f-8f2b-c87f4a25191d",
      "scheduled_date": "2026-06-03",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "022db2e3-9b8a-4fba-b964-a294daaafaba",
      "scheduled_date": "2026-06-04",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "6e0f2545-0f15-4ce6-982f-abf463dd4a9f",
      "scheduled_date": "2026-06-06",
      "workout_id": 258,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "4e403c50-8be0-4c42-ac4c-10f0
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 33.2s | **Tokens**: 0in / 0out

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
      "id": "7b9379fb-6e6d-4a14-a7ea-195764a4efc4",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d1d59f79-a83a-4c35-ba6e-23f7f4b48a51",
      "scheduled_date": "2026-06-09",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "a264bc22-983d-49a8-ae52-e4191453c041",
      "scheduled_date": "2026-06-10",
      "workout_id": 15,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "9bb49eb5-2fdc-4769-8a87-84cd9a081134",
      "scheduled_date": "2026-06-11",
      "workout_id": 258,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d7e39144-2ca2-4993-a527-171
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 43.1s | **Tokens**: 0in / 0out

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
      "id": "b5cb8216-b4ca-42f0-a214-d4e0009738f9",
      "scheduled_date": "2026-05-25",
      "workout_id": 197,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "6df57ef3-c0c1-42f3-a6b8-761590576fb2",
      "scheduled_date": "2026-05-26",
      "workout_id": 5,
      "planned_tss": 50,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "803b8b57-7a51-4262-a275-00bb43c861bc",
      "scheduled_date": "2026-05-27",
      "workout_id": 254,
      "planned_tss": 150,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "667454e7-39ae-4862-afa9-5a005e31cf46",
      "scheduled_date": "2026-05-29",
      "workout_id": 138,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "bc08a603-4a88-4f19-ad12-38
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 10.8s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "3690565d-3674-42e4-951c-4c4ce7fc384e",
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
  "mesocycle_id": "3690565d-3674-42e4-951c-4c4ce7fc384e",
  "microcycle_ids": [
    "9e082fe8-0e89-4782-be7e-c9c69480239a",
    "ee72d0c3-4eb7-4bc5-a4dd-697d1b18ea52",
    "8c41e07a-07b5-4f4e-8022-62b2eb396e4a"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "9e082fe8-0e89-4782-be7e-c9c69480239a",
      "type": "CARGA",
      "target_tss": 386,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "ee72d0c3-4eb7-4bc5-a4dd-697d1b18ea52",
      "type": "CARGA",
      "target_tss": 469,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "8c41e07a-07b5-4f4e-8022-62b2eb396e4a",
      "type": "IMPACTO",
      "target_tss": 551,
      "intensity_multiplier": 1
    }
  ],
  "rationale": "El patrón 3+1 es adecuado en fase general porque permite una acumulación progresiva de volumen e intensidad: las dos primeras semanas de carga (x0.7 y x0.85) gestionan la fatiga y
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `NO_REC_SLOT: no recovery week in 3-week mesocycle`

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 10.5s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "dc07f7a5-ac02-4a2e-a8fa-2f5ad31985fb",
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
  "mesocycle_id": "dc07f7a5-ac02-4a2e-a8fa-2f5ad31985fb",
  "microcycle_ids": [
    "0429cc43-5ba8-4bb4-8928-3002b1638a73",
    "d7eb787e-df08-4be9-9fb7-725f68d1ef7a",
    "e1edda24-f1e6-40b3-a82c-b809b195ef55",
    "5839c969-4fff-455b-b753-f6dd4d3a33d9",
    "f4066dc4-1916-4bd6-9da8-feaba148f629",
    "414ffa35-ecd1-46c0-91ef-209972e1f77e",
    "499623a7-d64c-4f87-8490-6c33da20eb37"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "0429cc43-5ba8-4bb4-8928-3002b1638a73",
      "type": "CARGA",
      "target_tss": 437,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "d7eb787e-df08-4be9-9fb7-725f68d1ef7a",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "e1edda24-f1e6-40b3-a82c-b809b195ef55",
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
**Modo**: meso | **Latencia**: 10.1s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "d622e9ca-955e-4939-9404-a8f47b9f1650",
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
  "mesocycle_id": "d622e9ca-955e-4939-9404-a8f47b9f1650",
  "microcycle_ids": [
    "d8e02942-6287-46ff-b76e-35d9547e1fd8",
    "7b8eb36d-b1a3-4a8b-8e8d-bfd6161df503"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "d8e02942-6287-46ff-b76e-35d9547e1fd8",
      "type": "CARGA",
      "target_tss": 334,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "7b8eb36d-b1a3-4a8b-8e8d-bfd6161df503",
      "type": "IMPACTO",
      "target_tss": 478,
      "intensity_multiplier": 1
    }
  ],
  "rationale": "El patrón 2+1 encaja en la fase general porque permite dos semanas concentradas en acumular volumen e intensidad para desarrollar la base aeróbica y la capacidad de trabajo, seguido de una recuperación planificada que evita la fatiga crónica. Distribuir una semana de CARGA moderada (334 TSS, x0.7) y una de IMPACTO máxima (478 TSS, x1) concentra el estímulo sin picos excesivos, facilitando adaptación. Es
...
```

**Hard checks**:
- FAIL — 1 fallo(s):
  - `NO_REC_SLOT: no recovery week in 2-week mesocycle`

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 17.3s | **Tokens**: 0in / 0out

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
**Modo**: macro | **Latencia**: 16.2s | **Tokens**: 0in / 0out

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
  "periodization_id": "e8d72f56-fbb1-4310-888f-f300d65db3a9",
  "mesocycle_ids": [
    "8c7cabd0-51da-4b29-8e9d-8bd858018fa5",
    "9ff0ec46-d3e0-486e-b3af-09c2ae2e025c",
    "40a3f176-f695-4332-8c8a-5207af4bc453"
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
  "rationale": "El plan ofrece una progresión lógica base → build → peak dentro de la metodología 80/20, priorizando volumen aeróbico y sesiones intensas puntuales necesarias para un 70.3. Los patrones 4+1, 3+1 y 2+1 introducen semanas de carga seguidas por recuperaciones para consolidar adaptaciones y permitir una subida controlada del CTL hacia el objetivo. La secuencia culmina en un pico de intensidad y una reducción previa a la competición, alineada con la fecha objetivo.",
  "warnings": [
    "[quality:loading_pattern:info] Semana 3: desv
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 16.1s | **Tokens**: 0in / 0out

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
  "periodization_id": "cf5611d9-13be-48db-8be6-46766c97fcd9",
  "mesocycle_ids": [
    "54419e28-a85f-4ce4-8491-4a065d0b4ec4"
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
  "rationale": "El mesociclo de base en patrón 4+1 ofrece una progresión controlada de carga con picos planificados y semanas de descarga para consolidar adaptación aeróbica, coherente con la metodología polarizada 80/20 y el nivel N5. Esta secuencia permite elevar el CTL desde 55 hacia el objetivo de 65 combinando semanas de carga crecientes y una recuperación marcada para asentar ganancias. Al culminar el bloque cerca de la fecha objetivo se mantiene suficiente carga e intensidad para afinar la forma de 10k sin introducir variaciones bruscas, y la rampa diaria declarada respalda la progresión segura.",
  "warnings": [
    "[qual
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 17.7s | **Tokens**: 0in / 0out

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
  "periodization_id": "788ba55b-ff2c-4d41-b69d-cd3bd3bafd17",
  "mesocycle_ids": [
    "bce785b9-8af1-4cc4-a167-8de760d65b16",
    "ad70c95e-9cd0-490f-a4a8-dbd4936ddbf1",
    "0f4e9dec-12ee-4a5a-8dc9-6dfff4bdb892"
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
  "rationale": "El plan progresa lógicamente: el mesociclo base (4+1) asienta la base aeróbica dentro del 80/20 y comienza a elevar CTL desde 70 hacia 82 con una semana de impacto para estimular adaptación. El build (3+1) concentra trabajo específico y sitúa la 5k (B) al final para mantener la velocidad sin romper la progresión. El peak (2+1) alterna impacto y recuperación para afinar hacia el olympic (A); existe riesgo de acumulación de fatiga si las semanas de impacto son consecutivas, por lo que conviene monitorizar la respuesta.",
  "warnin
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 13.8s | **Tokens**: 0in / 0out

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
  "periodization_id": "fe4f12af-fff9-464e-bc04-5b740c6d5655",
  "mesocycle_ids": [
    "f6ab2822-72d7-462c-aafc-e7257ab89b28"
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
  "rationale": "El mesociclo base de 10 semanas con patrón 4+1 encaja con la metodología 80/20 polarizada y con el objetivo de reducir CTL hacia 50: alterna bloques de carga sostenida y semanas de recuperación para mantener calidad sin provocar sobrecarga. Las semanas marcadas como “impacto” concentran la intensidad necesaria para la distancia sprint, mientras que las recuperaciones preservan frescura. Al situarse el objetivo a finales del mesociclo, la secuencia permite llegar con menor CTL y buena disponibilidad para la competición.",
  "warnings": [
    "offseason: ctl_objetivo (50) < ctl_actual (80). Plan de detraining/manteni
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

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
**Modo**: macro | **Latencia**: 14.9s | **Tokens**: 0in / 0out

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
**Modo**: macro | **Latencia**: 254.4s | **Tokens**: 0in / 0out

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
    "periodization_id": "7ee38a84-08bd-4ff1-aaf3-a33a91f5e941",
    "mesocycle_ids": [
      "dbf7d939-b787-4560-a57a-3abc1535ac97"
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
    "rationale": "Este mesociclo base de 8 semanas con patrón 4+1 y metodología 80/20 desarrolla la capacidad aeróbica necesaria manteniendo sesiones intensas puntuales, coherente con un objetivo sprint de prioridad A. La progresión de carga, con una semana de impacto en la 4 y descarga en la 5, permite aumentar el CTL desde 65 hacia 75 respetando el ramp rate y las condiciones de seguridad provistas. La estructura ofrece acumulación de base y una ventana para afinar la forma en las semanas finales antes del objetivo.",
    "warnings": [
      "[quality:taper_compliance:critical] Evento 000
...
```

**Hard checks**:
- PASS — 4 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

- **NO_REC_SLOT** afecta a: S6, S8
- **PIPELINE_ERROR** afecta a: S9

## Cleanup

- Periodizaciones borradas: 5
- Mesociclos borrados: 9
- Microciclos borrados: 7
- Assignments borrados: 0

_Generado: 2026-06-10 19:46_