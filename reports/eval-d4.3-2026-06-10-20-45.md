# Eval D4.3 — 2026-06-10 20:45

## Resumen ejecutivo

- Scenarios ejecutados: **17**
- Hard validators PASS: **17/17** (100%)
- Judge overall promedio: **N/A/10** (0 evaluados)
- Latencia total: **715.4s**
- Tokens totales: **110.582 in / 55.758 out**

**Hard checks: todos pasaron.**

## Tabla resumen

| ID | Modo | Hard ✓ | Judge | Latencia | Tokens | Tags |
|---|---|---|---|---|---|---|
| S1 | micro | PASS | N/A | 45.1s | 10.047 | micro, carga, happy-path |
| S2 | micro | PASS | N/A | 45.9s | 10.566 | micro, carga, variacion |
| S3 | micro | PASS | N/A | 50.4s | 10.418 | micro, rec, edge |
| S4 | micro | PASS | N/A | 51.6s | 10.519 | micro, impacto |
| S5 | micro | PASS | N/A | 29.3s | 10.187 | micro, carga, alternativo |
| S14 | micro | PASS | N/A | 42.5s | 10.067 | micro, adversarial, gap-catalogo |
| S6 | meso | PASS | N/A | 13.3s | 1427 | meso, 4-semanas, 3+1 |
| S7 | meso | PASS | N/A | 7.3s | 1119 | meso, 8-semanas, 4+1 |
| S8 | meso | PASS | N/A | 21.2s | 1736 | meso, 3-semanas, 2+1 |
| S9 | macro | PASS | N/A | 18.7s | 2840 | macro, ironman, 24-semanas |
| S10 | macro | PASS | N/A | 14.4s | 2288 | macro, 70.3, 12-semanas |
| S11 | macro | PASS | N/A | 14.7s | 2081 | macro, running, 10k |
| S12 | macro | PASS | N/A | 16.8s | 2451 | macro, multi-evento, olympic |
| S13 | macro | PASS | N/A | 16.3s | 2295 | macro, offseason, warning |
| S15 | macro | PASS (err) | N/A | 0.2s | 0 | macro, error, rango-corto |
| S16 | macro | PASS (err) | N/A | 12.1s | 1911 | macro, quality-gate, 422 |
| S_CASCADE | macro | PASS | N/A | 314.5s | 86.388 | macro, meso, micro |

## Detalle por scenario

### S1 — Semana CARGA típica — microciclo de referencia [0]

**Tags**: micro, carga, happy-path
**Modo**: micro | **Latencia**: 45.1s | **Tokens**: 7309in / 2738out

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
      "id": "b4259a4c-e91b-4ff9-8b95-3b61cad35bd2",
      "scheduled_date": "2026-05-25",
      "workout_id": 103,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "84f16b3f-0bba-415e-9f16-9c1921389edd",
      "scheduled_date": "2026-05-26",
      "workout_id": 5,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "194b814d-780d-4429-ad85-f0c5efcc1097",
      "scheduled_date": "2026-05-27",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "59075bf7-9ee9-4318-be3a-5fbd65f7e350",
      "scheduled_date": "2026-05-29",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "eadde4d3-ed02-491f-a5a1-0a13
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S2 — Semana CARGA — microciclo de referencia [1] (mesociclo diferente)

**Tags**: micro, carga, variacion
**Modo**: micro | **Latencia**: 45.9s | **Tokens**: 7270in / 3296out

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
      "id": "a4610a0b-d504-4001-bfc7-a1cd429e8812",
      "scheduled_date": "2026-06-01",
      "workout_id": 133,
      "planned_tss": 120,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "ea48f452-ef6e-48e8-ba6e-3db12edfd6c1",
      "scheduled_date": "2026-06-03",
      "workout_id": 103,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "46dc8a9c-28eb-4d16-9daa-bf3c3f496810",
      "scheduled_date": "2026-06-04",
      "workout_id": 113,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "d7711f15-b140-4860-aec0-7aef601fe1d5",
      "scheduled_date": "2026-06-06",
      "workout_id": 793,
      "planned_tss": 50,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "4658f957-6856-44ac-b434
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S3 — Semana REC — debe proponer menos sesiones y TSS bajo

**Tags**: micro, rec, edge
**Modo**: micro | **Latencia**: 50.4s | **Tokens**: 7309in / 3109out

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
      "id": "305da3b0-792c-4372-b287-55dd22c75e08",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "bfc3010f-d367-4975-89f7-630d8dc1af73",
      "scheduled_date": "2026-06-09",
      "workout_id": 113,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "aa24077b-33af-459f-a1bb-f2e12708aa71",
      "scheduled_date": "2026-06-10",
      "workout_id": 794,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "307b6f20-b84f-4845-8f85-aa75daaeb802",
      "scheduled_date": "2026-06-11",
      "workout_id": 197,
      "planned_tss": 80,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "645be744-ca53-47c5-900b-ad
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S4 — Semana IMPACTO — microciclo de referencia [2]

**Tags**: micro, impacto
**Modo**: micro | **Latencia**: 51.6s | **Tokens**: 7309in / 3210out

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
      "id": "70a83abf-1913-4891-b9ba-ee5a5e08dd28",
      "scheduled_date": "2026-06-02",
      "workout_id": 254,
      "planned_tss": 30,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "850fcad2-75e0-4a15-8b97-bc4dd74e72a9",
      "scheduled_date": "2026-06-04",
      "workout_id": 793,
      "planned_tss": 50,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "cfd2a1a9-eb49-457d-b98f-de13bfd4aabe",
      "scheduled_date": "2026-06-01",
      "workout_id": 197,
      "planned_tss": 110,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f0b17ad0-6920-4bca-8024-8c6999e98da8",
      "scheduled_date": "2026-06-05",
      "workout_id": 253,
      "planned_tss": 110,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "6bb98dc1-4402-4fa5-b6e9-
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S5 — Microciclo de referencia [3] — patrón alternativo

**Tags**: micro, carga, alternativo
**Modo**: micro | **Latencia**: 29.3s | **Tokens**: 7270in / 2917out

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
      "id": "fe19e729-f58d-4cda-b3e9-d07711419de4",
      "scheduled_date": "2026-06-08",
      "workout_id": 254,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "49b1fbaf-b301-4eae-9bd1-65f10927e51c",
      "scheduled_date": "2026-06-09",
      "workout_id": 5,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "b16ffd68-7ecb-45c0-833a-5d8215e3148c",
      "scheduled_date": "2026-06-11",
      "workout_id": 793,
      "planned_tss": 80,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "0aa980f2-f46f-410b-92c4-96e7aa084706",
      "scheduled_date": "2026-06-13",
      "workout_id": 103,
      "planned_tss": 60,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "fb9af329-fa7e-4f80-80b9-5d
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S14 — Edge adversarial: catálogo natación sin workouts Z3/Z4 (GAP conocido)

**Tags**: micro, adversarial, gap-catalogo, natacion
**Modo**: micro | **Latencia**: 42.5s | **Tokens**: 7309in / 2758out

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
      "id": "6a005779-13de-484b-a1ce-f515ca8ecf39",
      "scheduled_date": "2026-05-25",
      "workout_id": 793,
      "planned_tss": 100,
      "discipline_code": "ciclismo",
      "zone_code": "Z7"
    },
    {
      "id": "4fd8081a-a78a-443b-b143-875662371d27",
      "scheduled_date": "2026-05-26",
      "workout_id": 254,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    },
    {
      "id": "f2e53372-0f07-4fbc-99b6-c7787b3bbef8",
      "scheduled_date": "2026-05-28",
      "workout_id": 5,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z7"
    },
    {
      "id": "1c5b66a0-3d4c-4761-9a45-01b67b62f07e",
      "scheduled_date": "2026-05-30",
      "workout_id": 248,
      "planned_tss": 100,
      "discipline_code": "natacion",
      "zone_code": "Z6"
    }
  ],
  "rationale": "He seleccionado 4 sesio
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S6 — Meso 4 semanas 3+1 — patrón estándar

**Tags**: meso, 4-semanas, 3+1
**Modo**: meso | **Latencia**: 13.3s | **Tokens**: 455in / 972out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "e4f138b3-95d7-402d-a2e5-2b877fe75450",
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
  "mesocycle_id": "e4f138b3-95d7-402d-a2e5-2b877fe75450",
  "microcycle_ids": [
    "1cea6b02-2c16-4f15-b839-decf7521de9e",
    "03aa4c1d-7ae9-4c7c-8555-36edbbcde341",
    "08d46128-a6cb-4a31-994e-8ed1d6fd39b6",
    "d5fb964a-32f0-49c1-a945-5c181c16d4e7"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "1cea6b02-2c16-4f15-b839-decf7521de9e",
      "type": "CARGA",
      "target_tss": 386,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "03aa4c1d-7ae9-4c7c-8555-36edbbcde341",
      "type": "CARGA",
      "target_tss": 469,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "08d46128-a6cb-4a31-994e-8ed1d6fd39b6",
      "type": "IMPACTO",
      "target_tss": 551,
      "intensity_multiplier": 1
    },
    {
      "week_number": 4,
      "microcycle_id": "d5fb964a-32f0-49c1-a945-5c181c16d4e7",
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
**Modo**: meso | **Latencia**: 7.3s | **Tokens**: 539in / 580out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "4f415816-0dfb-4cfa-a397-9bb2ea765f4a",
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
  "mesocycle_id": "4f415816-0dfb-4cfa-a397-9bb2ea765f4a",
  "microcycle_ids": [
    "09f13c0d-595a-4934-8e17-5eb8ecec4172",
    "c7ba644e-9faf-4599-a8cc-dd5792bc0677",
    "cae2112a-42bd-4773-9dc8-427ab4588754",
    "96be1ec5-8e4d-4685-85eb-bcd46648f34b",
    "2145c432-0cfb-4d9e-bfee-773c1bdc739b",
    "b667d370-521f-451d-887f-e96ecc66cfb1",
    "adfb8e5f-2650-47c1-adc2-52d0a5b7a3f2",
    "2ac6f30e-0f8a-466e-b9bd-c93e62ff163c"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "09f13c0d-595a-4934-8e17-5eb8ecec4172",
      "type": "CARGA",
      "target_tss": 437,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "c7ba644e-9faf-4599-a8cc-dd5792bc0677",
      "type": "CARGA",
      "target_tss": 531,
      "intensity_multiplier": 0.85
    },
    {
      "week_number": 3,
      "microcycle_id": "cae2112a-42bd-4773-9dc8-427ab4588754",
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
**Modo**: meso | **Latencia**: 21.2s | **Tokens**: 434in / 1302out

**Input** (compacto):
```json
{
  "mode": "meso",
  "mesocycle_id": "1a39ed0d-b667-4242-b3d7-43d779ef03fa",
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
  "mesocycle_id": "1a39ed0d-b667-4242-b3d7-43d779ef03fa",
  "microcycle_ids": [
    "cc09f082-e703-4fce-ba4e-9e4e52b5879a",
    "88a855a3-24f5-4c85-a1cb-38e26676ab41",
    "c91456ae-8208-4c71-97af-93c79fec4654"
  ],
  "week_slots": [
    {
      "week_number": 1,
      "microcycle_id": "cc09f082-e703-4fce-ba4e-9e4e52b5879a",
      "type": "CARGA",
      "target_tss": 334,
      "intensity_multiplier": 0.7
    },
    {
      "week_number": 2,
      "microcycle_id": "88a855a3-24f5-4c85-a1cb-38e26676ab41",
      "type": "IMPACTO",
      "target_tss": 478,
      "intensity_multiplier": 1
    },
    {
      "week_number": 3,
      "microcycle_id": "c91456ae-8208-4c71-97af-93c79fec4654",
      "type": "REC",
      "target_tss": 239,
      "intensity_multiplier": 0.5
    }
  ],
  "rationale": "El patrón 2+1 en fase general permite acumular dos semanas de estímulo (carga y pico de impacto) para promover adaptaciones aeróbicas y neuromusculares, seguidas de una semana de rec
...
```

**Hard checks**:
- PASS — 7 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S9 — 24 semanas → Ironman A — plan largo máximo

**Tags**: macro, ironman, 24-semanas, happy-path
**Modo**: macro | **Latencia**: 18.7s | **Tokens**: 1291in / 1549out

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
  "periodization_id": "ec0fc1c1-9713-40d6-9f34-ae028f47aa1f",
  "mesocycle_ids": [
    "3d0a942e-675c-4ac4-94ae-908346487e0d",
    "c01f7404-46ef-40f4-bc72-0265f8f24c62",
    "efe16c0e-3be6-41b9-8495-34be1d741875",
    "dd27e784-9c9b-46c0-ba01-ca6b5686a8fd"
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
  "rationale": "El plan prioriza una base larga y polarizada (80/20) para aumentar la capacidad aeróbica y sostener el aumento objetivo de CTL de 65 a 90 mediante sobrecarga progresiva. Los mesociclos con patrones 4+1 → 3+1 → 2+1 permiten acumular volumen e intensidad con microciclos de impacto y recuperación que favorecen la supercompensación. La secuencia desemboca en un pico controlado antes del Ironman A, con recuperaciones estratégicas para optimizar la frescura de competición.",
  "warnings": [
 
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S10 — 12 semanas → 70.3 A — ciclo medio

**Tags**: macro, 70.3, 12-semanas
**Modo**: macro | **Latencia**: 14.4s | **Tokens**: 985in / 1303out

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
  "periodization_id": "485cb9a9-cac2-4685-84fe-115521aea6b9",
  "mesocycle_ids": [
    "dce20e0b-e194-41d2-9599-aa6e39498ac6",
    "261aa34c-b44e-42d6-b4b8-28403d7b048f",
    "4484849e-8580-4c89-a817-50a7aa167e78"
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
  "rationale": "El plan aplica una progresión lógica de base → build → pico que maximiza adaptaciones específicas para un 70.3 el 14‑mar‑2027, alternando semanas de carga e impacto con semanas de recuperación para controlar fatiga. La estructura 4+1, 3+1 y 2+1 respeta la metodología 80/20 y favorece el aumento de CTL desde 75 hacia 88 manteniendo frescura en la fase final.",
  "warnings": [
    "[quality:loading_pattern:info] Semana 3: desvío de carga 15%.",
    "[quality:loading_pattern:warning] Semana 4: pico esperado pero TSS ratio 85% (esp
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S11 — 8 semanas → 10k A — atleta corredor (no triatleta puro)

**Tags**: macro, running, 10k, 8-semanas
**Modo**: macro | **Latencia**: 14.7s | **Tokens**: 811in / 1270out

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
  "periodization_id": "1a591a7e-848d-4754-a4b1-ed5e71ffbca3",
  "mesocycle_ids": [
    "9367e15b-6bd2-42a7-9016-a5af087f4c5f"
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
  "rationale": "Este bloque base de 8 semanas en patrón 4+1 ofrece una sobrecarga progresiva y controlada pensada para elevar el CTL desde 55 hacia el objetivo de 65, respetando la filosofía 80/20 polarizada centrada en base aeróbica. La subida escalonada de carga culmina en una semana de impacto y queda seguida por una semana de recuperación para consolidar ganancias. Los valores de ramp rate y la TSS semanal media proporcionan una progresión segura y coinciden con la ventana del 10k, permitiendo llegar con base y frescura.",
  "warnings": [
    "[quality:taper_compliance:critical] Evento 00000000-0000-4000-a000-000000001101 (pri
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S12 — 16 semanas → Olympic A + 5k B intermedio — multi-evento

**Tags**: macro, multi-evento, olympic, 5k
**Modo**: macro | **Latencia**: 16.8s | **Tokens**: 1084in / 1367out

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
  "periodization_id": "e2a6ed26-35f4-419a-93aa-8c5199c6d7d8",
  "mesocycle_ids": [
    "701fcf17-a2ed-4a12-9a87-9553468a6b29",
    "c343287e-bdb3-4f86-bda0-cd5ed9fa4f0c",
    "aece86b2-324d-4857-8de8-7c0363eb59a2"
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
  "rationale": "El plan combina una fase base, un bloque de build y un peak específico que respetan la metodología 80/20 del atleta y permiten una progresión controlada desde CTL 70 hacia el objetivo 82. Las semanas de impacto y recuperación están distribuidas para generar adaptaciones sin sobrecarga, con un pico en el mesociclo 2 alineado con la 5k (prioridad B) y un mesociclo 3 diseñado para afinar forma y llegar fresco al olímpico (prioridad A).",
  "warnings": [
    "[quality:taper_compliance:info] Evento 00000000-0000-4000-a000-00000000120
...
```

**Hard checks**:
- PASS — 6 checks ejecutados

**Judge**: no disponible (fallo o timeout)

---

### S13 — CTL_obj < CTL_act — offseason/detraining warning

**Tags**: macro, offseason, warning, edge
**Modo**: macro | **Latencia**: 16.3s | **Tokens**: 876in / 1419out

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
  "periodization_id": "222a5026-c256-4562-a2f9-150d2d69bb28",
  "mesocycle_ids": [
    "ed03a672-59aa-4f00-bef4-829529115745"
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
  "rationale": "El macrociclo de base de 10 semanas con patrón 4+1 facilita una reducción controlada de carga coherente con el ramp rate negativo y el objetivo de bajar CTL desde 80 hacia 50 en fase de offseason. Mantiene la metodología 80/20: predominio de trabajo aeróbico de baja intensidad y semanas “impacto” para preservar intensidad específica de sprint. Las semanas de recuperación intercaladas permiten descarga y supercompensación antes y después de las fases intensas, encajando con la ventana competitiva prevista.",
  "warnings": [
    "offseason: ctl_objetivo (50) < ctl_actual (80). Plan de detraining/mantenimiento.",
    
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
**Modo**: macro | **Latencia**: 12.1s | **Tokens**: 809in / 1102out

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
**Modo**: macro | **Latencia**: 314.5s | **Tokens**: 59522in / 26866out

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
    "periodization_id": "266546ed-ba34-4f54-aa3a-5eb41e0f3a46",
    "mesocycle_ids": [
      "e32ba69e-a548-45dc-91a8-8be073f43465"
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
    "rationale": "Este mesociclo base de 8 semanas con patrón 4+1 es coherente con un atleta N5 y la filosofía 80/20, porque prioriza acumulación sostenida de trabajo polarizado alternando bloques de carga con semanas de recuperación. La progresión escalonada de carga permite elevar el CTL desde 65 hacia 75 de forma controlada sin picos bruscos de fatiga. La estructura incluye el objetivo sprint dentro del bloque final, facilitando llegar con carga específica y una recuperación localizada antes de la carrera.",
    "warnings": [
      "[quality:taper_compliance:critical] Evento 00000000-000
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

_Generado: 2026-06-10 20:45_