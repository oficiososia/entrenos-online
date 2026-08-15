# Gramática de las escaleras — corpus de origen documentado

Filas totales leídas: 3416. En lotes de confianza: 2974.
Escaleras (celda × variation_index, ≥4 peldaños): **304**
Transiciones peldaño→peldaño: **2600**

## 1. Duplicados (peldaño idéntico al anterior)
1062/2600 = 41% de las transiciones NO cambian nada.

| celda | dup | total | % |
|---|---|---|---|
| carrera Z3 | 1 | 18 | 6% |
| carrera Z4 | 101 | 360 | 28% |
| carrera Z5 | 102 | 360 | 28% |
| carrera Z6 | 100 | 360 | 28% |
| carrera Z7 | 104 | 269 | 39% |
| carrera Z8 | 46 | 76 | 61% |
| ciclismo Z6 | 132 | 270 | 49% |
| ciclismo Z7 | 70 | 162 | 43% |
| ciclismo Z8 | 125 | 180 | 69% |
| natacion Z5 | 2 | 30 | 7% |
| natacion Z6 | 146 | 270 | 54% |
| natacion Z7 | 95 | 180 | 53% |
| natacion Z8 | 38 | 65 | 58% |

## 2. ¿El esqueleto aguanta? (R4 del histórico: andamio fijo + una casilla)
De las 1538 transiciones que SÍ cambian algo, 1088 (71%) mantienen el esqueleto exacto — solo cambian números.
Nº de números que cambian en esas transiciones: 1 → 876, 2 → 170, 3 → 30, 4+ → 12

## 3. Palancas: cuáles mueve y cuánto
| palanca | veces | sube | baja | ratio mediano | delta mediano |
|---|---|---|---|---|---|
| nReps | 700 | 618 | 82 | ×1.200 | +1 |
| repSize | 303 | 284 | 19 | ×1.250 | +60 |
| continuo | 153 | 149 | 4 | ×1.250 | +200 |
| series | 86 | 81 | 5 | ×1.250 | +1 |
| otro | 54 | 49 | 5 | ×1.200 | +60 |
| descanso | 36 | 26 | 10 | ×1.450 | +60 |
| salida | 31 | 5 | 26 | ×0.833 | -15 |

### 3b. Palancas por celda
| celda | pasos | continuo | repSize | nReps | series | salida | descanso | otro |
|---|---|---|---|---|---|---|---|---|
| carrera Z3 | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0 |
| carrera Z4 | 193 | 46 | 80 | 102 | 2 | 0 | 0 | 6 |
| carrera Z5 | 185 | 52 | 69 | 104 | 7 | 0 | 11 | 1 |
| carrera Z6 | 151 | 9 | 34 | 129 | 5 | 0 | 18 | 8 |
| carrera Z7 | 115 | 2 | 77 | 53 | 3 | 0 | 0 | 0 |
| carrera Z8 | 12 | 3 | 4 | 7 | 0 | 0 | 6 | 3 |
| ciclismo Z6 | 125 | 0 | 2 | 91 | 17 | 0 | 0 | 24 |
| ciclismo Z7 | 92 | 0 | 0 | 53 | 39 | 0 | 0 | 0 |
| ciclismo Z8 | 47 | 0 | 5 | 48 | 6 | 0 | 0 | 0 |
| natacion Z5 | 6 | 2 | 4 | 0 | 0 | 0 | 0 | 2 |
| natacion Z6 | 76 | 18 | 19 | 52 | 1 | 17 | 1 | 0 |
| natacion Z7 | 55 | 0 | 9 | 53 | 3 | 13 | 0 | 2 |
| natacion Z8 | 16 | 6 | 0 | 8 | 3 | 1 | 0 | 8 |

## 4. ¿Hay un ORDEN? (posición media del primer uso de cada palanca)
| palanca | escaleras que la usan | 1er uso (peldaño mediano) | todos los usos (mediano) |
|---|---|---|---|
| continuo | 47 | N5 | N7 |
| repSize | 116 | N4 | N6 |
| nReps | 202 | N4 | N7 |
| series | 31 | N5 | N7 |
| salida | 27 | N5 | N5 |
| descanso | 28 | N6 | N6 |
| otro | 21 | N7 | N7 |

### 4b. Precedencia por pares (¿A se mueve antes que B?, dentro de la misma escalera)
| par | A antes | B antes | veredicto |
|---|---|---|---|
| nReps vs repSize | 26 | 22 | sin orden claro |
| descanso vs nReps | 3 | 12 | nReps primero (80%) |
| descanso vs repSize | 1 | 12 | repSize primero (92%) |
| nReps vs series | 6 | 5 | sin orden claro |
| continuo vs nReps | 5 | 4 | sin orden claro |
| nReps vs salida | 1 | 8 | salida primero (89%) |
| continuo vs repSize | 5 | 2 | continuo primero (71%) |
| continuo vs descanso | 4 | 1 | continuo primero (80%) |
| repSize vs salida | 0 | 5 | salida primero (100%) |
| repSize vs series | 0 | 4 | muestra corta |
| continuo vs salida | 3 | 1 | muestra corta |
| continuo vs series | 0 | 2 | muestra corta |
| descanso vs series | 0 | 2 | muestra corta |
| salida vs series | 1 | 1 | muestra corta |
| descanso vs salida | 0 | 0 | muestra corta |

### 4c. 10 casillas, ¿cuántas formas distintas?
Sobre 269 escaleras completas: mediana 7 formas distintas de 10 casillas (min 3, max 10).
3 formas: 7 · 4 formas: 63 · 5 formas: 27 · 6 formas: 31 · 7 formas: 52 · 8 formas: 58 · 9 formas: 14 · 10 formas: 17

### 4d. Posición de las casillas repetidas (10 peldaños completos)
| peldaño | repetido | total | % |
|---|---|---|---|
| N2 | 235 | 269 | 87% |
| N3 | 112 | 269 | 42% |
| N4 | 145 | 269 | 54% |
| N5 | 60 | 269 | 22% |
| N6 | 99 | 269 | 37% |
| N7 | 72 | 269 | 27% |
| N8 | 102 | 269 | 38% |
| N9 | 49 | 269 | 18% |
| N10 | 97 | 269 | 36% |

## 5. Volumen en zona por peldaño (contraste con la mediana ×1,20 del histórico)
Transiciones con volumen medible: 2591. Suben: 1453 (56%), planas: 1111, bajan: 27
Ratio mediano de TODAS las transiciones: ×1.091 — de las que SUBEN: ×1.167

| celda | pasos | % que suben | ratio mediano (todas) | ratio mediano (subidas) | vol N1 → N10 |
|---|---|---|---|---|---|
| carrera Z3 o1 | 9 | 78% | ×1.143 | ×1.167 | ×0.80 |
| carrera Z3 o2 | 9 | 89% | ×1.133 | ×1.138 | ×0.69 |
| carrera Z4 o1 | 90 | 81% | ×1.104 | ×1.111 | ×2.50 |
| carrera Z4 o2 | 90 | 78% | ×1.111 | ×1.136 | ×2.75 |
| carrera Z4 o3 | 90 | 69% | ×1.154 | ×1.222 | ×3.88 |
| carrera Z4 o4 | 90 | 54% | ×1.111 | ×1.200 | ×2.60 |
| carrera Z5 o1 | 90 | 78% | ×1.125 | ×1.143 | ×2.83 |
| carrera Z5 o2 | 90 | 69% | ×1.125 | ×1.200 | ×3.33 |
| carrera Z5 o3 | 90 | 77% | ×1.143 | ×1.167 | ×3.33 |
| carrera Z5 o4 | 90 | 59% | ×1.080 | ×1.111 | ×2.00 |
| carrera Z6 o1 | 90 | 70% | ×1.134 | ×1.167 | ×3.33 |
| carrera Z6 o2 | 90 | 90% | ×1.157 | ×1.167 | ×3.43 |
| carrera Z6 o3 | 90 | 86% | ×1.088 | ×1.091 | ×2.00 |
| carrera Z6 o4 | 90 | 31% | ×1.000 | ×1.250 | ×1.88 |
| carrera Z7 o1 | 90 | 48% | ×1.000 | ×1.286 | ×3.00 |
| carrera Z7 o4 | 90 | 63% | ×1.100 | ×1.143 | ×2.29 |
| carrera Z7 o5 | 89 | 65% | ×1.100 | ×1.167 | ×2.46 |
| carrera Z8 o1 | 7 | 14% | ×1.000 | ×2.000 | ×2.00 |
| carrera Z8 o5 | 69 | 41% | ×1.000 | ×1.333 | ×16.67 |
| ciclismo Z6 o1 | 90 | 33% | ×1.000 | ×1.333 | ×2.50 |
| ciclismo Z6 o2 | 90 | 63% | ×1.111 | ×1.143 | ×2.50 |
| ciclismo Z6 o3 | 81 | 53% | ×1.091 | ×1.167 | ×2.50 |
| ciclismo Z7 o1 | 81 | 54% | ×1.125 | ×1.200 | ×2.50 |
| ciclismo Z7 o5 | 81 | 59% | ×1.125 | ×1.183 | ×2.50 |
| ciclismo Z8 o1 | 90 | 27% | ×1.000 | ×1.333 | ×2.33 |
| ciclismo Z8 o5 | 90 | 33% | ×1.000 | ×1.333 | ×2.50 |
| natacion Z5 o3 | 30 | 53% | ×1.063 | ×1.098 | ×1.14 |
| natacion Z6 o2 | 90 | 39% | ×1.000 | ×1.333 | ×2.50 |
| natacion Z6 o3 | 90 | 57% | ×1.091 | ×1.176 | ×2.40 |
| natacion Z6 o4 | 90 | 27% | ×1.000 | ×1.183 | ×1.33 |
| natacion Z7 o1 | 90 | 30% | ×1.000 | ×1.333 | ×2.11 |
| natacion Z7 o5 | 90 | 51% | ×1.106 | ×1.211 | ×2.68 |
| natacion Z8 o1 | 15 | 13% | ×1.000 | ×1.333 | ×1.33 |
| natacion Z8 o5 | 50 | 34% | ×1.000 | ×1.333 | ×1.64 |

### 5b. Solo transiciones que cambian algo (sin duplicados)
| celda | pasos reales | % que suben vol | ratio mediano subidas | vol N1→N10 (mediano) |
|---|---|---|---|---|
| carrera Z3 o1 | 8 | 88% | ×1.167 | ×0.80 |
| carrera Z3 o2 | 9 | 89% | ×1.138 | ×0.69 |
| carrera Z4 o1 | 74 | 99% | ×1.111 | ×2.50 |
| carrera Z4 o2 | 70 | 100% | ×1.136 | ×2.75 |
| carrera Z4 o3 | 66 | 94% | ×1.222 | ×3.88 |
| carrera Z4 o4 | 49 | 100% | ×1.200 | ×2.60 |
| carrera Z5 o1 | 71 | 99% | ×1.143 | ×2.83 |
| carrera Z5 o2 | 65 | 95% | ×1.200 | ×3.33 |
| carrera Z5 o3 | 69 | 100% | ×1.167 | ×3.33 |
| carrera Z5 o4 | 53 | 100% | ×1.111 | ×2.00 |
| carrera Z6 o1 | 67 | 94% | ×1.167 | ×3.33 |
| carrera Z6 o2 | 83 | 98% | ×1.167 | ×3.43 |
| carrera Z6 o3 | 80 | 96% | ×1.091 | ×2.00 |
| carrera Z6 o4 | 30 | 93% | ×1.250 | ×1.88 |
| carrera Z7 o1 | 43 | 100% | ×1.286 | ×3.00 |
| carrera Z7 o4 | 60 | 95% | ×1.143 | ×2.29 |
| carrera Z7 o5 | 62 | 94% | ×1.167 | ×2.46 |
| carrera Z8 o1 | 1 | 100% | ×2.000 | ×2.00 |
| carrera Z8 o5 | 29 | 97% | ×1.333 | ×16.67 |
| ciclismo Z6 o1 | 30 | 100% | ×1.333 | ×2.50 |
| ciclismo Z6 o2 | 57 | 100% | ×1.143 | ×2.50 |
| ciclismo Z6 o3 | 45 | 96% | ×1.167 | ×2.50 |
| ciclismo Z7 o1 | 44 | 100% | ×1.200 | ×2.50 |
| ciclismo Z7 o5 | 48 | 100% | ×1.183 | ×2.50 |
| ciclismo Z8 o1 | 25 | 96% | ×1.333 | ×2.33 |
| ciclismo Z8 o5 | 30 | 100% | ×1.333 | ×2.50 |
| natacion Z5 o3 | 28 | 57% | ×1.098 | ×1.14 |
| natacion Z6 o2 | 38 | 92% | ×1.333 | ×2.50 |
| natacion Z6 o3 | 56 | 91% | ×1.176 | ×2.40 |
| natacion Z6 o4 | 30 | 80% | ×1.183 | ×1.33 |
| natacion Z7 o1 | 28 | 96% | ×1.333 | ×2.11 |
| natacion Z7 o5 | 57 | 81% | ×1.211 | ×2.68 |
| natacion Z8 o1 | 3 | 67% | ×1.333 | ×1.33 |
| natacion Z8 o5 | 24 | 71% | ×1.333 | ×1.64 |

## 6. La escalera del coach (nado Z6 o3 v1) desglosada por palanca
| paso | dup | esqueleto igual | palancas | detalle | vol ratio |
|---|---|---|---|---|---|
| N1→N2 | sí | sí |  |  | 1.000 |
| N2→N3 | sí | sí |  |  | 1.000 |
| N3→N4 |  | sí | continuo | continuo 100→150 | 1.200 |
| N4→N5 |  | sí | salida | salida 45→30 | 1.000 |
| N5→N6 | sí | sí |  |  | 1.000 |
| N6→N7 |  | NO |  |  | 1.500 |
| N7→N8 |  | sí | continuo | continuo 150→200 | 1.111 |
| N8→N9 |  | sí | nReps | nReps 6→7 | 1.100 |
| N9→N10 |  | sí | nReps | nReps 7→8 | 1.091 |

## 7. Escaleras que NO progresan volumen (mecánica de densidad)
| celda | escaleras | de ellas, con volumen plano (N1==N10) |
|---|---|---|
| carrera Z3 o1 | 1 | 0 (0%) |
| carrera Z3 o2 | 1 | 0 (0%) |
| carrera Z4 o1 | 10 | 0 (0%) |
| carrera Z4 o2 | 10 | 0 (0%) |
| carrera Z4 o3 | 10 | 0 (0%) |
| carrera Z4 o4 | 10 | 0 (0%) |
| carrera Z5 o1 | 10 | 0 (0%) |
| carrera Z5 o2 | 10 | 0 (0%) |
| carrera Z5 o3 | 10 | 0 (0%) |
| carrera Z5 o4 | 10 | 0 (0%) |
| carrera Z6 o1 | 10 | 0 (0%) |
| carrera Z6 o2 | 10 | 0 (0%) |
| carrera Z6 o3 | 10 | 0 (0%) |
| carrera Z6 o4 | 10 | 0 (0%) |
| carrera Z7 o1 | 10 | 0 (0%) |
| carrera Z7 o4 | 10 | 0 (0%) |
| carrera Z7 o5 | 10 | 0 (0%) |
| carrera Z8 o1 | 1 | 0 (0%) |
| carrera Z8 o5 | 10 | 0 (0%) |
| ciclismo Z6 o1 | 10 | 0 (0%) |
| ciclismo Z6 o2 | 10 | 0 (0%) |
| ciclismo Z6 o3 | 10 | 0 (0%) |
| ciclismo Z7 o1 | 9 | 0 (0%) |
| ciclismo Z7 o5 | 9 | 0 (0%) |
| ciclismo Z8 o1 | 10 | 0 (0%) |
| ciclismo Z8 o5 | 10 | 0 (0%) |
| natacion Z5 o3 | 10 | 1 (10%) |
| natacion Z6 o2 | 10 | 0 (0%) |
| natacion Z6 o3 | 10 | 0 (0%) |
| natacion Z6 o4 | 10 | 0 (0%) |
| natacion Z7 o1 | 10 | 0 (0%) |
| natacion Z7 o5 | 10 | 0 (0%) |
| natacion Z8 o1 | 3 | 1 (33%) |
| natacion Z8 o5 | 10 | 0 (0%) |

## 8. Escaleras completas (10 peldaños) del corpus de confianza
Total: 269
- carrera Z3 o1: 1 escaleras
- carrera Z3 o2: 1 escaleras
- carrera Z4 o1: 10 escaleras
- carrera Z4 o2: 10 escaleras
- carrera Z4 o3: 10 escaleras
- carrera Z4 o4: 10 escaleras
- carrera Z5 o1: 10 escaleras
- carrera Z5 o2: 10 escaleras
- carrera Z5 o3: 10 escaleras
- carrera Z5 o4: 10 escaleras
- carrera Z6 o1: 10 escaleras
- carrera Z6 o2: 10 escaleras
- carrera Z6 o3: 10 escaleras
- carrera Z6 o4: 10 escaleras
- carrera Z7 o1: 10 escaleras
- carrera Z7 o4: 10 escaleras
- carrera Z7 o5: 9 escaleras
- ciclismo Z6 o1: 10 escaleras
- ciclismo Z6 o2: 10 escaleras
- ciclismo Z6 o3: 10 escaleras
- ciclismo Z7 o1: 9 escaleras
- ciclismo Z7 o5: 9 escaleras
- ciclismo Z8 o1: 10 escaleras
- ciclismo Z8 o5: 10 escaleras
- natacion Z6 o2: 10 escaleras
- natacion Z6 o3: 10 escaleras
- natacion Z6 o4: 10 escaleras
- natacion Z7 o1: 10 escaleras
- natacion Z7 o5: 10 escaleras