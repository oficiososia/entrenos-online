# Drift de la capa semántica

Escaleras cuya MEDIDA contradice lo que el entrenador describió, y que no lo declaran con el flag correspondiente. El detector no corrige nada: poner un flag es una decisión de doctrina.

- Bloques: **502**
- Con semántica: **322** · sin semántica: 180
- **Contradicciones sin declarar: 51**
- Flags declarados que la medida ya no sostiene: 36

## Por tipo

| flag que falta | n |
|---|---|
| `mecanica_contradice` | 23 |
| `dureza_ciega` | 14 |
| `senal_contradice_lectura` | 14 |

## Dónde se concentra

- natacion Z6 desarrollo_activar: 10
- ciclismo Z7 mantenimiento: 10
- natacion Z6 desarrollo_habilidad: 9
- ciclismo Z8 mantenimiento: 6
- carrera Z7 desarrollo_progresion: 5
- natacion Z6 desarrollo_progresion: 4
- natacion Z6 mantenimiento: 3
- carrera Z6 desarrollo_progresion: 2
- natacion Z5 desarrollo_habilidad: 1
- ciclismo Z5 desarrollo_habilidad: 1

## Detalle

| bloque | coordenada | flag | mecánica | dureza | motivo |
|---|---|---|---|---|---|
| 131 | natacion Z6 desarrollo_progresion N7 | `dureza_ciega` | consolidacion | 0.04285714285714286 | volumen creciente con recorrido de dureza 0.043 (< 0.05) |
| 286 | ciclismo Z8 mantenimiento N10 | `senal_contradice_lectura` | consolidacion | -0.10582068724925867 | dice hacia_continuo y el recorrido de dureza es -0.106 |
| 106 | natacion Z6 desarrollo_activar N2 | `mecanica_contradice` | densidad | 0.09999999999999999 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 108 | natacion Z6 desarrollo_activar N4 | `mecanica_contradice` | densidad | 0.09999999999999999 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 109 | natacion Z6 desarrollo_activar N5 | `mecanica_contradice` | densidad | 0.05555555555555555 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 111 | natacion Z6 desarrollo_activar N7 | `mecanica_contradice` | densidad | 0.041666666666666664 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 130 | natacion Z6 desarrollo_progresion N6 | `dureza_ciega` | consolidacion | 0.04285714285714286 | volumen creciente con recorrido de dureza 0.043 (< 0.05) |
| 72 | natacion Z5 desarrollo_habilidad N10 | `mecanica_contradice` | consolidacion | 0.08333333333333333 | la semántica dice rotación y la mecánica medida dice «consolidacion» |
| 110 | natacion Z6 desarrollo_activar N6 | `mecanica_contradice` | densidad | 0.05555555555555555 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 113 | natacion Z6 desarrollo_activar N9 | `mecanica_contradice` | densidad | 0.02962962962962963 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 114 | natacion Z6 desarrollo_activar N10 | `mecanica_contradice` | densidad | 0.03333333333333333 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 121 | natacion Z6 desarrollo_habilidad N7 | `mecanica_contradice` | densidad | 0.08888888888888888 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 122 | natacion Z6 desarrollo_habilidad N8 | `mecanica_contradice` | densidad | 0.033333333333333326 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 128 | natacion Z6 desarrollo_progresion N4 | `dureza_ciega` | consolidacion | 0.04166666666666666 | volumen creciente con recorrido de dureza 0.042 (< 0.05) |
| 129 | natacion Z6 desarrollo_progresion N5 | `dureza_ciega` | consolidacion | 0.04166666666666666 | volumen creciente con recorrido de dureza 0.042 (< 0.05) |
| 117 | natacion Z6 desarrollo_habilidad N3 | `mecanica_contradice` | densidad | 0.19999999999999998 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 119 | natacion Z6 desarrollo_habilidad N5 | `mecanica_contradice` | densidad | 0.08333333333333334 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 105 | natacion Z6 desarrollo_activar N1 | `mecanica_contradice` | densidad | 0.09999999999999999 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 120 | natacion Z6 desarrollo_habilidad N6 | `mecanica_contradice` | densidad | 0.08333333333333334 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 112 | natacion Z6 desarrollo_activar N8 | `mecanica_contradice` | densidad | 0.041666666666666664 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 115 | natacion Z6 desarrollo_habilidad N1 | `mecanica_contradice` | densidad | 0.19999999999999998 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 116 | natacion Z6 desarrollo_habilidad N2 | `mecanica_contradice` | densidad | 0.19999999999999998 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 107 | natacion Z6 desarrollo_activar N3 | `mecanica_contradice` | densidad | 0.09999999999999999 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 118 | natacion Z6 desarrollo_habilidad N4 | `mecanica_contradice` | densidad | 0.08333333333333334 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 142 | natacion Z6 mantenimiento N8 | `mecanica_contradice` | densidad | 0.03333333333333334 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 83 | ciclismo Z5 desarrollo_habilidad N10 | `senal_contradice_lectura` | mixta | -0.22249999999999992 | dice hacia_continuo y el recorrido de dureza es -0.222 |
| 123 | natacion Z6 desarrollo_habilidad N9 | `mecanica_contradice` | densidad | 0.045454545454545456 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 144 | natacion Z6 mantenimiento N10 | `mecanica_contradice` | densidad | 0.027777777777777776 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 143 | natacion Z6 mantenimiento N9 | `mecanica_contradice` | densidad | 0.03030303030303029 | la semántica dice rotación y la mecánica medida dice «densidad» |
| 282 | ciclismo Z8 mantenimiento N6 | `senal_contradice_lectura` | consolidacion | -0.07928571428571428 | dice hacia_continuo y el recorrido de dureza es -0.079 |
| 281 | ciclismo Z8 mantenimiento N5 | `senal_contradice_lectura` | consolidacion | -0.07928571428571428 | dice hacia_continuo y el recorrido de dureza es -0.079 |
| 283 | ciclismo Z8 mantenimiento N7 | `senal_contradice_lectura` | consolidacion | -0.19474980864906236 | dice hacia_continuo y el recorrido de dureza es -0.195 |
| 284 | ciclismo Z8 mantenimiento N8 | `senal_contradice_lectura` | consolidacion | -0.19474980864906236 | dice hacia_continuo y el recorrido de dureza es -0.195 |
| 285 | ciclismo Z8 mantenimiento N9 | `senal_contradice_lectura` | consolidacion | -0.10582068724925867 | dice hacia_continuo y el recorrido de dureza es -0.106 |
| 538 | carrera Z7 desarrollo_progresion N1 | `senal_contradice_lectura` | consolidacion | -0.08333333333333331 | dice hacia_continuo y el recorrido de dureza es -0.083 |
| 550 | carrera Z7 desarrollo_progresion N3 | `senal_contradice_lectura` | consolidacion | -0.05000000000000002 | dice hacia_continuo y el recorrido de dureza es -0.050 |
| 225 | ciclismo Z7 mantenimiento N1 | `dureza_ciega` | consolidacion | 0.010671936758893275 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 226 | ciclismo Z7 mantenimiento N2 | `dureza_ciega` | consolidacion | 0.010671936758893275 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 227 | ciclismo Z7 mantenimiento N3 | `dureza_ciega` | consolidacion | 0.010671936758893302 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 228 | ciclismo Z7 mantenimiento N4 | `dureza_ciega` | consolidacion | 0.010671936758893302 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 229 | ciclismo Z7 mantenimiento N5 | `dureza_ciega` | consolidacion | 0.010671936758893275 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 230 | ciclismo Z7 mantenimiento N6 | `dureza_ciega` | consolidacion | 0.010671936758893275 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 231 | ciclismo Z7 mantenimiento N7 | `dureza_ciega` | consolidacion | 0.010671936758893275 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 232 | ciclismo Z7 mantenimiento N8 | `dureza_ciega` | consolidacion | 0.010671936758893275 | volumen creciente con recorrido de dureza 0.011 (< 0.05) |
| 233 | ciclismo Z7 mantenimiento N9 | `dureza_ciega` | consolidacion | -0.0018280632411067366 | volumen creciente con recorrido de dureza -0.002 (< 0.05) |
| 234 | ciclismo Z7 mantenimiento N10 | `dureza_ciega` | consolidacion | -0.011550285463328952 | volumen creciente con recorrido de dureza -0.012 (< 0.05) |
| 556 | carrera Z7 desarrollo_progresion N4 | `senal_contradice_lectura` | consolidacion | -0.05000000000000002 | dice hacia_continuo y el recorrido de dureza es -0.050 |
| 544 | carrera Z7 desarrollo_progresion N2 | `senal_contradice_lectura` | consolidacion | -0.08333333333333331 | dice hacia_continuo y el recorrido de dureza es -0.083 |
| 562 | carrera Z7 desarrollo_progresion N5 | `senal_contradice_lectura` | consolidacion | -0.05000000000000002 | dice hacia_continuo y el recorrido de dureza es -0.050 |
| 555 | carrera Z6 desarrollo_progresion N4 | `senal_contradice_lectura` | consolidacion | -0.05000000000000002 | dice hacia_continuo y el recorrido de dureza es -0.050 |
| 561 | carrera Z6 desarrollo_progresion N5 | `senal_contradice_lectura` | consolidacion | -0.05000000000000002 | dice hacia_continuo y el recorrido de dureza es -0.050 |

## Flags que la medida ya no sostiene

No son necesariamente errores — el entrenador ve cosas que la medida no —, pero conviene revisarlos cuando la escalera cambia.

- 286 · ciclismo Z8 mantenimiento N10: `dureza_ciega`
- 164 · ciclismo Z6 desarrollo_habilidad N10: `mecanica_contradice`
- 125 · natacion Z6 desarrollo_progresion N1: `mecanica_contradice`
- 126 · natacion Z6 desarrollo_progresion N2: `mecanica_contradice`
- 127 · natacion Z6 desarrollo_progresion N3: `mecanica_contradice`
- 156 · ciclismo Z6 desarrollo_habilidad N2: `mecanica_contradice`
- 34 · carrera Z4 desarrollo_habilidad N2: `senal_contradice_lectura`
- 157 · ciclismo Z6 desarrollo_habilidad N3: `mecanica_contradice`
- 163 · ciclismo Z6 desarrollo_habilidad N9: `mecanica_contradice`
- 160 · ciclismo Z6 desarrollo_habilidad N6: `mecanica_contradice`
- 158 · ciclismo Z6 desarrollo_habilidad N4: `mecanica_contradice`
- 282 · ciclismo Z8 mantenimiento N6: `dureza_ciega`
- 159 · ciclismo Z6 desarrollo_habilidad N5: `mecanica_contradice`
- 281 · ciclismo Z8 mantenimiento N5: `dureza_ciega`
- 283 · ciclismo Z8 mantenimiento N7: `dureza_ciega`
- 284 · ciclismo Z8 mantenimiento N8: `dureza_ciega`
- 285 · ciclismo Z8 mantenimiento N9: `dureza_ciega`
- 538 · carrera Z7 desarrollo_progresion N1: `dureza_ciega`
- 155 · ciclismo Z6 desarrollo_habilidad N1: `mecanica_contradice`
- 245 · carrera Z7 mantenimiento N1: `senal_contradice_lectura`
- 35 · carrera Z4 desarrollo_habilidad N3: `senal_contradice_lectura`
- 36 · carrera Z4 desarrollo_habilidad N4: `senal_contradice_lectura`
- 33 · carrera Z4 desarrollo_habilidad N1: `senal_contradice_lectura`
- 162 · ciclismo Z6 desarrollo_habilidad N8: `mecanica_contradice`
- 550 · carrera Z7 desarrollo_progresion N3: `dureza_ciega`
- 161 · ciclismo Z6 desarrollo_habilidad N7: `mecanica_contradice`
- 556 · carrera Z7 desarrollo_progresion N4: `dureza_ciega`
- 544 · carrera Z7 desarrollo_progresion N2: `dureza_ciega`
- 562 · carrera Z7 desarrollo_progresion N5: `dureza_ciega`
- 537 · carrera Z6 desarrollo_progresion N1: `dureza_ciega`
- 543 · carrera Z6 desarrollo_progresion N2: `dureza_ciega`
- 549 · carrera Z6 desarrollo_progresion N3: `dureza_ciega`
- 555 · carrera Z6 desarrollo_progresion N4: `dureza_ciega`
- 561 · carrera Z6 desarrollo_progresion N5: `dureza_ciega`
- 567 · carrera Z6 desarrollo_progresion N6: `dureza_ciega`
- 573 · carrera Z6 desarrollo_progresion N7: `dureza_ciega`
