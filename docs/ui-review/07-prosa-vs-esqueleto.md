# Mapa prosa vs esqueleto + auditoría de la capa semántica

Generado 2026-08-10T07:00:47.669Z. SOLO LECTURA.

## Parte 1 — Prosa vs esqueleto

Entrenos leídos: **3368** · vacíos: 0 · sin bloque/disciplina válida: 0
Ya dan `parsed` hoy (fuera de alcance de esta tarea): **3094**
**Objetivo — no dan `parsed` hoy: 274**

Desglose del objetivo por `structure_status` guardado en BD (importa: `manual` no está roto — el texto no tiene por qué coincidir con la estructura hecha a mano):

- partial: 225
- parsed: 49

### Metodología de comparación contra `zone_amount`

Tolerancia: ±15% o ±5 unidades (lo mayor). Una referencia guardada ≤5 no se usa (es del tamaño del propio bug del placeholder). **Peligro es de una sola dirección** para filas partial/unparsed: que el esqueleto mida MÁS que lo guardado es el objetivo de esta tarea, no un problema; que mida MENOS de 70% de lo guardado sí lo es. Para filas `manual` (referencia de máxima confianza) cualquier desvío cuenta, en cualquier dirección.

### Cuánto rescata cada regla SOLA (aplicada en aislamiento sobre el texto original)

| regla | rescata (→ parsed) | de esos, medida validada contra zone_amount |
|---|---:|---:|
| quitar (...) final sin medida | 29 | 24 |
| quitar tras última coma sin dígitos | 13 | 13 |
| ';' → ' + ' | 0 | 0 |
| quitar /palabra no numérica | 6 | 6 |
| quitar palabras de prosa conocidas | 30 | 30 |

### Aporte marginal dentro del COMBO (todas juntas menos esta = cuánto se pierde al quitarla)

Combo (las 5 juntas) rescata: **80** de 274.

| regla | rescatados exclusivos suyos dentro del combo |
|---|---:|
| quitar (...) final sin medida | 29 |
| quitar tras última coma sin dígitos | 3 |
| ';' → ' + ' | 0 |
| quitar /palabra no numérica | 18 |
| quitar palabras de prosa conocidas | 32 |

### Clasificación final (combo de las 5 reglas)

| categoría | n |
|---|---:|
| SIGUE_ROTO | 137 |
| RESCATADO_VALIDADO | 80 |
| MEJORA_PARCIAL | 57 |

Cruce categoría × `structure_status` guardado:

| categoría · status BD | n |
|---|---:|
| SIGUE_ROTO · partial | 89 |
| RESCATADO_VALIDADO · partial | 80 |
| MEJORA_PARCIAL · partial | 56 |
| SIGUE_ROTO · parsed | 48 |
| MEJORA_PARCIAL · parsed | 1 |

### SIGUE ROTO — agrupado por patrón (números → N), top 40

Esto es el trabajo que queda: lo que ni el esqueleto de las 5 reglas consigue medir.

| n | disciplina | patrón | ejemplo |
|---:|---|---|---|
| 30 | ciclismo | `Nx(Nx N"ZN - N" de pie + N" sentado r':N') R':N' ZN` | `3x(2x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |
| 23 | ciclismo | `NxN' progresivo PZN a PZN cuesta N-N% r= bajada` | `4x2' progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` |
| 10 | natacion | `NxN/N"ZN + NxN/N" zZN` | `4x100/45"Z6 + 8x50/30" zZ6` |
| 10 | ciclismo | `Nx(N"PZN/N"; N"PZN/N"; N"PZN/N" r'=N') en llano` | `2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano` |
| 10 | ciclismo | `Nx(Nx(N"PZN/N"; N"PZN/N"; N"PZN/N" r'=N'))R'=N'PZN` | `2x(2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=3'))R'=10'PZ1` |
| 10 | ciclismo | `Nx(N' progresivos PZN a PZN)r':bajada` | `2x(4' progresivos PZ3 a PZ6)r':bajada` |
| 10 | ciclismo | `N' puerto progresivos PZN a PZN` | `8' puerto progresivos PZ3 a PZ6` |
| 5 | ciclismo | `NxN'N progresivo PZN a PZN cuesta N-N% r= bajada` | `4x2'15 progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` |
| 4 | natacion | `NxNZN C/N'N + NxNZN C/N'N + NxN ZN C/N")NZN` | `2x100Z6 C/2'15 + 4x50Z6 C/1'30 + 8x25 Z6 C/45")200Z1` |
| 4 | natacion | `Nx(N c/N"+ N/ZN)/NZN` | `3x(50 c/45"+ 25/Z8)/400Z1` |
| 3 | ciclismo | `Puerto Nkm sensacion PZN/ZN últimos Nm PZN` | `Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6` |
| 2 | natacion | `Nx(Nx(N/N' ZN/N')) + N remadas/técnica/nado ZN` | `2x(2x(75/2' Z8/1')) + 400 remadas/técnica/nado Z1` |
| 2 | natacion | `Nx(NxN c/N:N ZN + N remadas/técnica/nado ZN` | `3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1` |
| 2 | ciclismo | `NxN'N" progresivo PZN a PZN cuesta N-N% r= bajada` | `3x2'45" progresivo PZ5 a PZ6 cuesta 5-7% r= bajada` |
| 2 | natacion | `NxNZN r=N" · R=NZN · NxNZN r=N" · R=NZN · NxNZN r=N"` | `6x100Z4 r=10" · R=100Z1 · 3x200Z4 r=20" · R=100Z1 · 3x50Z4 r=10"` |
| 2 | natacion | `NxNZN r=N" · R=NZN · NxNZN r=N"` | `6x50Z4 r=10" · R=100Z1 · 6x100Z4 r=15"` |
| 2 | natacion | `NxNZN r=N" R=NZN · NxNZN r=N"` | `3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"` |
| 1 | natacion | `NxN/N" + NxN ZN/NZN + NxN/NZN (N%RZN)` | `4x50/15" + 4x300 Z5/100Z1 + 4x200/100Z1 (95%RZ6)` |
| 1 | natacion | `NxN/N" + NxN ZN/NZN + NxN/N ZN` | `4x50/15" + 6x200 Z5/100Z1 + 12x75/25 Z1` |
| 1 | natacion | `NxN/N" + Nx(NZN/NZN + N/NZN)` | `4x50/15" + 8x(200Z5/100Z1 + 75/25Z1)` |
| 1 | natacion | `NxN/N" + Nx(NZN/NZN + N/NZN + NZN)R=NZN` | `4x50/15" + 4x(250Z5/100Z1 + 200/100Z1 + 100Z5)R=200Z1` |
| 1 | natacion | `NxN/N" + Nx(NZN/NZN + NZN/NZN). (N%RZN)` | `4x50/15" + 8x(200Z5/100Z1 + 100Z5/100Z1). (95%RZ6)` |
| 1 | natacion | `NxNZN r=N" · R=NZN · NxNZN r=N" · R=NZN · NZN` | `2x100Z4 r=15" · R=100Z1 · 2x200Z4 r=20" · R=100Z1 · 300Z4` |

### PELIGRO — el esqueleto mide menos que la referencia guardada (total: 52)

Casos donde el esqueleto (combo) mide MENOS que el `zone_amount` ya guardado (o, en filas `manual`, distinto en cualquier dirección). Se separa en DOS causas, porque no es la misma alarma: la regla mecánica puede estar comiéndose algo real, o el `zone_amount` guardado puede llevar YA desincronizado del texto actual — con o sin ninguna de las 5 reglas.

**A) Causado por las reglas** (el combo mide MENOS de lo que el reparseo de HOY del texto original, sin tocar nada, ya medía): **1**. Esto sí es "la regla se pasa de lista".

| id | status BD | zone_amount | medida original (hoy) | medida esqueleto | original | esqueleto | reglas solas que también fallan |
|---:|---|---:|---:|---:|---|---|---|
| 492 | parsed | 2400 | 600 | 200 | `4x50/15" + 8x(200Z5/100Z1 + 75/25Z1)` | `4x50/15"+ 8x` | parenFinal |

**B) Discrepancia PREEXISTENTE** (el texto original, hoy, YA mide igual o menos que `zone_amount` — el desajuste no lo causan las 5 reglas; el dato guardado está desincronizado del texto actual, o el parser cambió desde que se guardó): **51**.

| id | status BD | zone_amount | medida original (hoy) | medida esqueleto | texto original |
|---:|---|---:|---:|---:|---|
| 16 | parsed | 600 | 400 | 400 | `2x100Z6 C/2'15 + 4x50Z6 C/1'30 + 8x25 Z6 C/45")200Z1` |
| 33 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 66 | parsed | 600 | 400 | 400 | `2x100Z6 C/2'15 + 4x50Z6 C/1'30 + 8x25 Z6 C/45")200Z1` |
| 83 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 116 | parsed | 600 | 400 | 400 | `2x100Z6 C/2'15 + 4x50Z6 C/1'30 + 8x25 Z6 C/45")200Z1` |
| 133 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 166 | parsed | 600 | 400 | 400 | `2x100Z6 C/2'15 + 4x50Z6 C/1'30 + 8x25 Z6 C/45")200Z1` |
| 178 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 221 | parsed | 225 | 150 | 150 | `3x(50 c/45"+ 25/Z8)/400Z1` |
| 236 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 284 | parsed | 225 | 150 | 150 | `3x(50 c/45"+ 25/Z8)/400Z1` |
| 293 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 350 | parsed | 300 | 200 | 200 | `4x(50 c/45"+ 25/Z8)/500Z1` |
| 361 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 422 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 426 | parsed | 300 | 200 | 200 | `4x(50 c/45"+ 25/Z8)/500Z1` |
| 467 | partial | 2000 | 800 | 800 | `4x50/15" + 4x300 Z5/100Z1 + 4x200/100Z1 (95%RZ6)` |
| 483 | parsed | 2300 | 900 | 900 | `4x50/15" + 6x200 Z5/100Z1 + 12x75/25 Z1` |
| 505 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 510 | parsed | 2400 | 400 | 400 | `4x50/15" + 4x(250Z5/100Z1 + 200/100Z1 + 100Z5)R=200Z1` |
| 588 | parsed | 800 | 400 | 400 | `4x100/45"Z6 + 8x50/30" zZ6` |
| 679 | partial | 360 | 90 | 90 | `3x(2x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |
| 686 | partial | 405 | 90 | 90 | `3x(2x 45"Z7 - 15" de pie + 30" sentado r':2') R':4' Z1` |
| 693 | partial | 450 | 90 | 90 | `3x(2x 50"Z7 - 20" de pie + 30" sentado r':2') R':4' Z1` |
| 747 | partial | 360 | 90 | 90 | `3x(2x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |
| 754 | partial | 405 | 90 | 90 | `3x(2x 45"Z7 - 15" de pie + 30" sentado r':2') R':4' Z1` |
| 761 | partial | 450 | 90 | 90 | `3x(2x 50"Z7 - 20" de pie + 30" sentado r':2') R':4' Z1` |
| 815 | partial | 480 | 90 | 90 | `3x(3x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |
| 822 | partial | 540 | 90 | 90 | `3x(3x 45"Z7 - 15" de pie + 30" sentado r':2') R':4' Z1` |
| 829 | partial | 600 | 90 | 90 | `3x(3x 50"Z7 - 20" de pie + 30" sentado r':2') R':4' Z1` |
| 883 | partial | 480 | 90 | 90 | `3x(3x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |
| 890 | partial | 540 | 90 | 90 | `3x(3x 45"Z7 - 15" de pie + 30" sentado r':2') R':4' Z1` |
| 897 | partial | 600 | 90 | 90 | `3x(3x 50"Z7 - 20" de pie + 30" sentado r':2') R':4' Z1` |
| 951 | partial | 640 | 120 | 120 | `4x(3x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |
| 958 | partial | 720 | 120 | 120 | `4x(3x 45"Z7 - 15" de pie + 30" sentado r':2') R':4' Z1` |
| 965 | partial | 800 | 120 | 120 | `4x(3x 50"Z7 - 20" de pie + 30" sentado r':2') R':4' Z1` |
| 1019 | partial | 640 | 120 | 120 | `4x(3x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |
| 1026 | partial | 720 | 120 | 120 | `4x(3x 45"Z7 - 15" de pie + 30" sentado r':2') R':4' Z1` |
| 1033 | partial | 800 | 120 | 120 | `4x(3x 50"Z7 - 20" de pie + 30" sentado r':2') R':4' Z1` |
| 1087 | partial | 640 | 120 | 120 | `4x(3x 40"Z7 - 10" de pie + 30" sentado r':2') R':4' Z1` |

… y 11 más (mismo patrón: revisar en bloque, no una a una).

## Parte 2 — Revisión de la capa semántica (`workout_blocks.progression_semantics`)

Forma del jsonb: `v`, `direccion` (hacia_continuo | rotacion), `volumen_zona` (constante | creciente), `esqueleto`/`perilla` (narrativa), `linealidad` (dos correlaciones re-computables), `confianza`, `origen`, `flags[]`, `nota`. Contrato completo en `lib/periodization/progression-semantics.ts` y `docs/specs/autoria-directa-entrenador/semantica-progresiones-piloto.md`. Quien lo consume: `lib/periodization/select-rung-by-semantics.ts` (bifurca rampa/rotación/índice según estos campos).

### Censo actual (en vivo, no el de los docs de 2026-08-05/06)

Bloques totales: **502**
Con `progression_semantics`: **322**
Sin ella: **180**, de los cuales:
- espina ≥8 (candidatos reales a semantizar, NO por diseño fuera de alcance): **0**
- espina 1–7 (fuera de alcance por diseño, igual que documentó la siembra de 2026-08-05): 146
- espina 0 (sin contenido): 34

Gap real (espina ≥8 sin semántica) por disciplina:

Ninguno: todo lo que falta por semantizar es, hoy, fuera de alcance por diseño (espina corta o sin contenido).

### Reparto dirección × volumen (bloques con semántica)

| dirección · volumen | n |
|---|---:|
| hacia_continuo · constante | 202 |
| hacia_continuo · creciente | 63 |
| rotacion · constante | 47 |
| rotacion · creciente | 10 |

Por disciplina:

- carrera · hacia_continuo · constante: 144
- carrera · hacia_continuo · creciente: 42
- ciclismo · hacia_continuo · constante: 32
- natacion · rotacion · constante: 27
- natacion · hacia_continuo · constante: 26
- ciclismo · rotacion · constante: 20
- ciclismo · hacia_continuo · creciente: 11
- natacion · hacia_continuo · creciente: 10
- ciclismo · rotacion · creciente: 10

Confianza:

- alta: 283
- media: 37
- baja: 2

Bloques con alguna señal de alerta (confianza ≠ alta, o algún flag): **214** de 322 (66%)

Frecuencia de flags:

- serie_identica_niveles: 154
- mecanica_contradice: 35
- dureza_ciega: 34
- za_falsos_parser: 23
- deriva_pieza_larga: 15
- h_falsos_parser: 13
- desvio_repertorio: 13
- sin_medir_parcial: 10
- ventana_deslizante: 7
- senal_contradice_lectura: 5
- zona_mixta_v1: 3
- sin_cerrar: 2
- sobre_fijo: 2

### Coherencia — contradicciones concretas encontradas HOY

Total de comprobaciones que dispararon: **80**. De ellas, **58** son señales que NO tienen por qué estar ya cubiertas por un flag existente (posible degradación silenciosa del copiloto).

| tipo | n |
|---|---:|
| span_plano_en_continuo | 31 |
| mecanica_contradice_SIN_FLAG | 23 |
| mecanica_contradice_ya_flagged | 22 |
| creciente_sin_senal_volumen | 4 |

Detalle (hasta 40, priorizando las SIN flag):

| id | nombre | disciplina zona objetivo nivel | tipo | detalle |
|---:|---|---|---|---|
| 286 | — | ciclismo Z8 mantenimiento N10 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.106 (≈0 o negativo) |
| 106 | — | natacion Z6 desarrollo_activar N2 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 108 | — | natacion Z6 desarrollo_activar N4 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 109 | — | natacion Z6 desarrollo_activar N5 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 22 | — | ciclismo Z4 mantenimiento N10 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=0.003 (≈0 o negativo) |
| 111 | — | natacion Z6 desarrollo_activar N7 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 574 | — | carrera Z7 desarrollo_progresion N7 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.033 (≈0 o negativo) |
| 72 | — | natacion Z5 desarrollo_habilidad N10 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=consolidacion — SIN flag |
| 110 | — | natacion Z6 desarrollo_activar N6 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 113 | — | natacion Z6 desarrollo_activar N9 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 114 | — | natacion Z6 desarrollo_activar N10 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 121 | — | natacion Z6 desarrollo_habilidad N7 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 122 | — | natacion Z6 desarrollo_habilidad N8 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 125 | — | natacion Z6 desarrollo_progresion N1 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.042 (≈0 o negativo) |
| 126 | — | natacion Z6 desarrollo_progresion N2 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.042 (≈0 o negativo) |
| 127 | — | natacion Z6 desarrollo_progresion N3 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.042 (≈0 o negativo) |
| 117 | — | natacion Z6 desarrollo_habilidad N3 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 277 | — | ciclismo Z8 mantenimiento N1 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.015 (≈0 o negativo) |
| 277 | — | ciclismo Z8 mantenimiento N1 | creciente_sin_senal_volumen | volumen_zona=creciente pero linealidad.volumen=0.478 (<0.5) |
| 119 | — | natacion Z6 desarrollo_habilidad N5 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 105 | — | natacion Z6 desarrollo_activar N1 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 120 | — | natacion Z6 desarrollo_habilidad N6 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 112 | — | natacion Z6 desarrollo_activar N8 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 115 | — | natacion Z6 desarrollo_habilidad N1 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 116 | — | natacion Z6 desarrollo_habilidad N2 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 107 | — | natacion Z6 desarrollo_activar N3 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 118 | — | natacion Z6 desarrollo_habilidad N4 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 142 | — | natacion Z6 mantenimiento N8 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 83 | — | ciclismo Z5 desarrollo_habilidad N10 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.222 (≈0 o negativo) |
| 123 | — | natacion Z6 desarrollo_habilidad N9 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 144 | — | natacion Z6 mantenimiento N10 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 143 | — | natacion Z6 mantenimiento N9 | mecanica_contradice_SIN_FLAG | direccion=rotacion pero progression_mechanic=densidad — SIN flag |
| 280 | — | ciclismo Z8 mantenimiento N4 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.015 (≈0 o negativo) |
| 280 | — | ciclismo Z8 mantenimiento N4 | creciente_sin_senal_volumen | volumen_zona=creciente pero linealidad.volumen=0.478 (<0.5) |
| 279 | — | ciclismo Z8 mantenimiento N3 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.015 (≈0 o negativo) |
| 279 | — | ciclismo Z8 mantenimiento N3 | creciente_sin_senal_volumen | volumen_zona=creciente pero linealidad.volumen=0.478 (<0.5) |
| 282 | — | ciclismo Z8 mantenimiento N6 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.079 (≈0 o negativo) |
| 21 | — | ciclismo Z4 desarrollo_activar N10 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=0.000 (≈0 o negativo) |
| 278 | — | ciclismo Z8 mantenimiento N2 | span_plano_en_continuo | direccion=hacia_continuo pero hardness_span=-0.015 (≈0 o negativo) |
| 278 | — | ciclismo Z8 mantenimiento N2 | creciente_sin_senal_volumen | volumen_zona=creciente pero linealidad.volumen=0.478 (<0.5) |

### Veredicto

La capa semántica cubre 64% del catálogo actual (322/502), pero 0 bloques con espina completa (≥8 peldaños) se quedaron fuera — ninguno detectado hoy. De los 322 sembrados, 214 (66%) llevan confianza <alta o algún flag — es decir, se conocen y están declarados. Lo que SÍ es agujero silencioso son las 58 contradicciones de esta pasada sin flag correspondiente: contenido que hoy dice una cosa (`direccion`/`volumen_zona`) y mide otra en `hardness_span`/`progression_mechanic`, sin que nadie lo haya marcado.
