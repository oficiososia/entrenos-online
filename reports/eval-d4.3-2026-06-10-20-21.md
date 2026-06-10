# Eval D4.3 — 2026-06-10 20:21

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **17/17** (100%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **687.3s**
- Tokens totales: **0 in / 0 out**

**Hard checks: todos pasaron.**

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 34.5s | 0 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 43.0s | 0 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 38.8s | 0 | micro, rec, edge |
| S4 | micro | PASS | N/A | 39.9s | 0 | micro, impacto |
| S5 | micro | PASS | N/A | 43.9s | 0 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 51.0s | 0 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 12.5s | 0 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 10.7s | 0 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 13.6s | 0 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 17.8s | 0 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 18.4s | 0 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 10.4s | 0 | macro, running, 10k |
| S12 | macro | PASS | N/A | 18.0s | 0 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 15.6s | 0 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.2s | 0 | macro, error, rango-corto |
| S16 | macro | PASS (err) | N/A | 13.4s | 0 | macro, quality-gate, 422 |
| S_CASCADE | macro | PASS | N/A | 304.0s | 0 | macro, meso, micro |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 34.5s | **Tokens**: 0in / 0out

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
      "id": "e90247f6-6baf-4d0a-838e-ad69dd7398d0",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 120,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "1232e268-05ab-42d4-8f14-5046fba7d24b",
      "scheduled_date": "2026-05-27",
      "workout_id": 197,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "84dbf989-0741-49a7-a3ff-47b02f2b48a7",
      "scheduled_date": "2026-05-28",
      "workout_id": 794,
      "planned_tss": 40,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "38e053ae-1a40-4dd0-9490-21b63f427c55",
      "scheduled_date": "2026-05-30",
      "workout_id": 153,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "5d4c4366-82a6-40bc-b615-5
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 43.0s | **Tokens**: 0in / 0out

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
      "id": "6c804e5f-9d88-4d9d-b371-4d27bfd445cb",
      "scheduled_date": "2026-06-01",
      "workout_id": 197,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "857e4b8a-2fb4-449e-9ab9-7ea6d7ddb8d9",
      "scheduled_date": "2026-06-02",
      "workout_id": 253,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "20c6dd52-e4ea-4a7e-8ed6-856e7f947588",
      "scheduled_date": "2026-06-03",
      "workout_id": 114,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "a15de0ca-3b08-4d62-9429-b4c76268b41e",
      "scheduled_date": "2026-06-04",
      "workout_id": 113,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "911ee0da-2356-4b50-a51a-90
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 38.8s | **Tokens**: 0in / 0out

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
      "id": "d086d474-c9ed-49f7-ba6b-8116c75a4563",
      "scheduled_date": "2026-06-08",
      "workout_id": 138,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "3c5177c3-ff79-4a5d-a511-8ec5e80b58ab",
      "scheduled_date": "2026-06-09",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "449b4190-0069-42ba-96e6-2b94f58a7ea7",
      "scheduled_date": "2026-06-10",
      "workout_id": 158,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "cbb2c328-baec-44e5-a2f9-ec7a2062f1f4",
      "scheduled_date": "2026-06-11",
      "workout_id": 271,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "6dd4b77a-4b99-4ff1-a0fc-6256
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 39.9s | **Tokens**: 0in / 0out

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
      "id": "aac118c0-656d-487e-89f1-98bd0013fd73",
      "scheduled_date": "2026-06-01",
      "workout_id": 258,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "0d619a72-a683-474c-8592-0f0f9c87f444",
      "scheduled_date": "2026-06-02",
      "workout_id": 5,
      "planned_tss": 70,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "4f6b896a-7ae1-4c53-a02f-2c78e730508b",
      "scheduled_date": "2026-06-03",
      "workout_id": 252,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "380bea6b-96d6-4b4b-b1bf-6aaf9dfe04dc",
      "scheduled_date": "2026-06-05",
      "workout_id": 197,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f5e33213-c593-4964-a87e-e3a9
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 43.9s | **Tokens**: 0in / 0out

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
      "id": "d7271b65-f506-4ecb-8059-b553363faa71",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 110,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "29658bb9-5f1b-4c67-b4e0-0924ced2335d",
      "scheduled_date": "2026-06-10",
      "workout_id": 197,
      "planned_tss": 105,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "7a633f6c-2d6a-4346-80ae-afea41d82e28",
      "scheduled_date": "2026-06-12",
      "workout_id": 122,
      "planned_tss": 105,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "2d36fede-926c-4388-bbf7-11bdfe641eeb",
      "scheduled_date": "2026-06-13",
      "workout_id": 5,
      "planned_tss": 40,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "f2e86a51-7f0a-453b-94cd-5
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 51.0s | **Tokens**: 0in / 0out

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
      "id": "2a20e4f2-6c84-44bd-9b09-4f647cfd09c9",
      "scheduled_date": "2026-05-25",
      "workout_id": 254,
      "planned_tss": 120,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "2e32f7e3-29e5-4808-b2bb-cc135e6ea79c",
      "scheduled_date": "2026-05-26",
      "workout_id": 158,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "aadae0dd-69f2-4e7e-ad71-aba288c5a9f1",
      "scheduled_date": "2026-05-28",
      "workout_id": 793,
      "planned_tss": 40,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "0736c01b-07af-4de1-8e9b-3a744db91937",
      "scheduled_date": "2026-05-29",
      "workout_id": 253,
      "planned_tss": 40,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "dbbcbce1-d0f8-40ed-a779-
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 12.5s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "028680d6-e31f-4370-af4b-c10ec80c5e2c",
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
  "mesocycle_id": "028680d6-e31f-4370-af4b-c10ec80c5e2c",
  "microcycle_ids": [
    "9a16a1f9-db8a-4779-a472-c668ee555b34",
    "ef5f5916-2455-44d4-a553-92e8ff700b05",
    "5c98f27f-dd53-40c9-81b6-26306304e16e",
    "700d3695-ac13-400d-98d2-5c924a656a21"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "9a16a1f9-db8a-4779-a472-c668ee555b34",
      "type": "CARGA",
      "target_tss": 386,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "ef5f5916-2455-44d4-a553-92e8ff700b05",
      "type": "CARGA",
      "target_tss": 469,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "5c98f27f-dd53-40c9-81b6-26306304e16e",
      "type": "IMPACTO",
      "target_tss": 551,
      "intensity_multiplier": 1
    },
    {
      "week_number": 4,
      "microcycle_id": "700d3695-ac13-400d-98d2-5c924a656a21",
      "type": "REC",
      "target_tss": 276,
      "intensity
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S7 — Meso 8 semanas 4+1 — ciclo largo

**Tags**: meso, 8-semanas, 4+1
**Modo**: meso | **Latencia**: 10.7s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "7cf03859-508f-4f4f-8faa-bbac1818916e",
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
  "mesocycle_id": "7cf03859-508f-4f4f-8faa-bbac1818916e",
  "microcycle_ids": [
    "a62a24ae-7c2e-46e7-9660-2ca0f6e96185",
    "20b548d7-2510-4e25-b27d-a77fcdc75aa8",
    "85232c72-0db4-4e64-9385-f093e662061b",
    "c3c86484-0d17-41f1-a915-d272bdcdec54",
    "c64dbe1e-f418-44d7-b671-c7f3c4825a16",
    "2f3e62a5-ceed-4a79-a3e6-f240a5c5c59e",
    "505e262b-c324-4505-9f33-b3094184e203",
    "e2c085f2-4ebf-4af6-8b3a-55073f7da96c"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "a62a24ae-7c2e-46e7-9660-2ca0f6e96185",
      "type": "CARGA",
      "target_tss": 437,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "20b548d7-2510-4e25-b27d-a77fcdc75aa8",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "85232c72-0db4-4e64-9385-f093e662061b",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_mul
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S8 — Meso 3 semanas 2+1 — ciclo corto edge case

**Tags**: meso, 3-semanas, 2+1, edge
**Modo**: meso | **Latencia**: 13.6s | **Tokens**: 0in / 0out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "d354d110-8ac0-4004-82b4-7dba486dcf2c",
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
  "mesocycle_id": "d354d110-8ac0-4004-82b4-7dba486dcf2c",
  "microcycle_ids": [
    "9d8616ae-5e6c-4196-abf7-d6aa611ebd15",
    "53a26069-4406-4bfc-a5d6-6af95539a10e",
    "9746a1b1-00fb-4dc6-a098-da14e841f88a"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "9d8616ae-5e6c-4196-abf7-d6aa611ebd15",
      "type": "CARGA",
      "target_tss": 334,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "53a26069-4406-4bfc-a5d6-6af95539a10e",
      "type": "IMPACTO",
      "target_tss": 478,
      "intensity_multiplier": 1
    },
    {
      "week_number": 3,
      "microcycle_id": "9746a1b1-00fb-4dc6-a098-da14e841f88a",
      "type": "REC",
      "target_tss": 239,
      "intensity_multiplier": 0.5
    }
  ],
  "rationale": "El patrón 2+1 en fase general permite dos semanas consecutivas de acumulación para mejorar capacidad aeróbica y técnica, seguidas de una semana de descarga para consolidar adaptacion
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 17.8s | **Tokens**: 0in / 0out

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

**Output** (compacto):
```json
{
  "mode": "macro",
  "periodization_id": "e87b456d-53e0-4818-b480-9f1e7a974e54",
  "mesocycle_ids": [
    "a5a4eff5-7cdc-4796-8ed7-81e47eddb8ae",
    "eeb896c6-54c1-4c88-88b4-75a2c1a63d78",
    "090b825c-23bb-4d3a-8f3a-5fc79709fe2f",
    "7cfd711b-c651-4535-87ae-691c8d8f040e"
  ],
  "quality_score": 67,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 0,
    "loading_pattern": 74,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El plan ofrece una progresión de carga controlada para subir CTL desde 65 hacia 90 combinando bases largas y bloques de build/peak, coherente con una metodología 80/20 que prioriza volumen aeróbico con intervalos intensos puntuales. Las semanas de impacto concentran la especificidad en build y peak, y las semanas de recuperación regulares preservan la adaptación y reducen riesgo de sobrecarga. La rampa diaria fue evaluada como segura y la distribución permite llegar a la prueba A con pu
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 18.4s | **Tokens**: 0in / 0out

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
  "periodization_id": "af4db927-e5e7-4de2-9d03-bfdc97f73694",
  "mesocycle_ids": [
    "b8cf7db6-0a4c-4b2c-9645-5217357191b0",
    "4c21dbb6-2786-48be-a350-1e006041d27d",
    "dfda0f88-bb72-4f96-b7ac-38cbc1533a21"
  ],
  "quality_score": 90,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 100,
    "loading_pattern": 75,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El plan aplica una progresión coherente con una estrategia 80/20: fase base corta para consolidar el fondo aeróbico, un mesociclo de construcción más largo con semanas de impacto y recuperación para elevar CTL hacia el objetivo, y un bloque de pico acotado para afinar la forma. Los patrones 4+1 → 3+1 → 2+1 introducen carga y recuperación de forma controlada, manteniendo la polarización y un aumento progresivo y seguro hasta la competición.",
  "warnings": [
    "[quality:loading_pattern:info] Semana 3: desvío de carga 15%.",
  
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 10.4s | **Tokens**: 0in / 0out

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
  "periodization_id": "2ba9b0c3-cf2b-4255-8e7a-a94ad4cb60de",
  "mesocycle_ids": [
    "72fcdcf2-4e70-4225-a3e1-0f21a02b1bef"
  ],
  "quality_score": 71,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 0,
    "loading_pattern": 100,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "Este mesociclo base de 8 semanas, con patrón 4+1 y progresión de carga, facilita la subida controlada del CTL desde 55 hacia 65 manteniendo la filosofía 80/20 polarizada. La secuencia de tres semanas de carga seguidas de una recuperación favorece adaptaciones aeróbicas y recuperación neuromuscular, reduciendo riesgo de fatiga acumulada. Al incluir la fecha objetivo dentro del bloque, la planificación concentra trabajo preparatorio y permite llegar con forma mantenida al 10k prioritario.",
  "warnings": [
    "[quality:taper_compliance:critical] Evento 00000000-0000-4000-a000-000000001101 (prioridad A): reducción re
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 18.0s | **Tokens**: 0in / 0out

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
  "periodization_id": "4e699dc3-9bcd-47b6-8652-7c365752035e",
  "mesocycle_ids": [
    "e9ee9eba-daba-4ddc-960a-bcd0686b01d9",
    "41266905-d00f-4fee-b98e-9db2fce8d165",
    "10b6ae24-f308-496d-9529-b0ba30abe5f6"
  ],
  "quality_score": 74,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 35,
    "loading_pattern": 69,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El diseño progresa desde una base de 4+1 que asienta volumen polarizado y facilita la subida de CTL de 70 hacia 82 de forma controlada. El bloque de build incorpora el 5k como estímulo competitivo dentro de una secuencia carga/recuperación para consolidar adaptación. El peak final concentra impactos y recuperaciones planificadas, rematando con una semana reducida que coincide con el olímpico para optimizar frescura y rendimiento.",
  "warnings": [
    "[quality:taper_compliance:info] Evento 00000000-0000-4000-a000-000000001201: 
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 15.6s | **Tokens**: 0in / 0out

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
  "periodization_id": "fa6863d9-c5c8-4ab4-8b01-622cf662510c",
  "mesocycle_ids": [
    "b8e93163-7322-4aa0-88c8-a06b5755004c"
  ],
  "quality_score": 71,
  "quality_breakdown": {
    "ramp_rate": 100,
    "taper_compliance": 0,
    "loading_pattern": 100,
    "zone_distribution": 70,
    "event_proximity": 100,
    "catalog_match": 0
  },
  "rationale": "El mesociclo base de 10 semanas con patrón 4+1 aplica una reducción controlada de carga para desplazar el CTL desde niveles altos hacia el objetivo más bajo sin perder consistencia. Las semanas de impacto intercaladas con descargas preservan estímulos de calidad dentro de la filosofía 80/20, favoreciendo trabajo aeróbico mayoritario y mínimos esfuerzos duros. Al abarcar la ventana del sprint, el planteamiento facilita una disminución progresiva del CTL y descargas planificadas en torno al evento.",
  "warnings": [
    "offseason: ctl_objetivo (50) < ctl_actual (80). Plan de detraining/mantenimiento.",
    "Ramp rat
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
**Modo**: macro | **Latencia**: 13.4s | **Tokens**: 0in / 0out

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
**Modo**: macro | **Latencia**: 304.0s | **Tokens**: 0in / 0out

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
    "periodization_id": "98732bf2-06c2-44b6-bc61-e4584edec3db",
    "mesocycle_ids": [
      "3edba39d-fa81-4b5d-9222-daf6217c6d0a"
    ],
    "quality_score": 71,
    "quality_breakdown": {
      "ramp_rate": 100,
      "taper_compliance": 0,
      "loading_pattern": 100,
      "zone_distribution": 70,
      "event_proximity": 100,
      "catalog_match": 0
    },
    "rationale": "Este bloque base de 8 semanas en patrón 4+1 proporciona sobrecarga progresiva con recuperaciones planificadas para aumentar el CTL desde el nivel actual hacia el objetivo sin sobrecarga crónica. El planteamiento respeta la filosofía 80/20: predominio de volumen de baja intensidad con semanas de impacto para trabajo específico. La secuencia de pico/descarga y un segundo bloque de carga sostenida favorece adaptaciones y gestión de fatiga de cara al sprint objetivo dentro del mesociclo.",
    "warnings": [
      "[quality:taper_compliance:critical] Evento 00000000-0000-4000-a
...
```

**Hard checks**:
- PASS — 4 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

## Top 5 cosas a pulir (agregado de los `que_pulir`)

_No hay evaluaciones de LLM-judge disponibles._

## Patrones de fallo

_Ningún hard check fallido._

## Cleanup

- Periodizaciones borradas: 6
- Mesociclos borrados: 13
- Microciclos borrados: 8
- Assignments borrados: 0

_Generado: 2026-06-10 20:21_