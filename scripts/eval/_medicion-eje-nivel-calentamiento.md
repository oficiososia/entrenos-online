# El eje de NIVEL en el calentamiento: ¿escala la pieza con el nivel?

> Medición cruda, solo lectura, sobre la BD. Rescatada de
> `scripts/tmp-medicion-eje-nivel-calentamiento.txt` (fichero suelto en la raíz
> de `scripts/`, que `docs/ESTRUCTURA.md` no permite). Salida literal del
> script, sin reinterpretar.

```
==============================================================================
1. EL PRINCIPAL: cómo escala de N1 a N10, coordenada a coordenada (natación)
==============================================================================
coordenada                             N1    N10      ×  curva N1..N10
Z4·desarrollo_habilidad               475   1900   4.00  475→600→800→975→1150→1350→1550→1650→1750→1900
Z8·desarrollo_generico                300    400   1.33  300→300→400→400→400→400
Z6·mantenimiento                       75   1150  15.33  75→150→450→550→600→750→850→950→1050→1150
Z1·desarrollo_progresion             2400   4800   2.00  2400→2700→2975→3225→3450→3700→3975→4275→4500→4800
Z7·mantenimiento                      200    500   2.50  200→200→200→200→300→300→400→400→500→500
Z2·desarrollo_generico               2000   4000   2.00  2000→2250→2475→2675→2875→3075→3325→3550→3750→4000
Z6·desarrollo_activar                 850   1500   1.76  850→850→850→850→1100→1100→1400→1400→1550→1500
Z4·desarrollo_progresion              475   1900   4.00  475→600→800→975→1150→1350→1550→1650→1750→1900
Z1·desarrollo_activar                1500   3000   2.00  1500→1675→1850→2000→2150→2300→2500→2675→2825→3000
Z7·desarrollo_generico                300   1000   3.33  300→300→400→400→600→600→700→800→900→1000
Z3·desarrollo_activar                 600   1400   2.33  600→700→800→900→1000→1000→1100→1200→1300→1400
Z6·desarrollo_progresion              300    700   2.33  300→300→300→400→400→500→500→700→700→700

→ n=12 coordenadas de natación medidas en metros. Ratio N10/N1: mín 1.33 · mediana 2.33 · máx 15.33

==============================================================================
2. EL CALENTAMIENTO: ¿escala con el nivel? (pieza enganchada, tal cual en BD)
==============================================================================
Z5·mantenimiento                  piezas distintas en los 10 niveles: 1  ·  calent 1200m → 1200m
Z8·desarrollo_generico            piezas distintas en los 10 niveles: 1  ·  calent 450m → 450m  ·  ratio calent:principal 150% → 113%
Z6·mantenimiento                  piezas distintas en los 10 niveles: 1  ·  calent 1200m → 1200m  ·  ratio calent:principal 1600% → 104%
Z5·desarrollo_activar             piezas distintas en los 10 niveles: 1  ·  calent 1200m → 1200m
Z7·mantenimiento                  piezas distintas en los 10 niveles: 1  ·  calent 400m → 400m  ·  ratio calent:principal 200% → 80%
Z6·desarrollo_activar             piezas distintas en los 10 niveles: 1  ·  calent 1200m → 1200m  ·  ratio calent:principal 141% → 80%
Z7·desarrollo_generico            piezas distintas en los 10 niveles: 1  ·  calent 1200m → 1200m  ·  ratio calent:principal 400% → 120%
Z3·desarrollo_activar             piezas distintas en los 10 niveles: 1  ·  calent 1200m → 1200m  ·  ratio calent:principal 200% → 86%
Z6·desarrollo_progresion          piezas distintas en los 10 niveles: 1  ·  calent 450m → 450m  ·  ratio calent:principal 150% → 64%

→ 9 coordenadas de natación tienen calentamiento enganchado. 0 cambian de pieza entre N1 y N10.
→ El ratio calent:principal NO es constante: se desploma. Peor caso Z6·mantenimiento: 1600% en N1 → 104% en N10 (÷15.3).

==============================================================================
3. EL MOTOR DE ESCALADO (resolveScaledWarmupSegments) contra su notación REAL
==============================================================================
Piezas de calentamiento de natación probadas: 72
  · reescritas con fidelidad (SÍ escalan por nivel): 0
  · se RINDEN y sirven el original (NO escalan):     72

Las que NO escalan (muestra de 12):
  preparation  Preparación natacion · 4x100/10". 75Z1-25DESC
  preparation  Preparación natacion · 4x100/15" Z1
  preparation  Preparación natacion · 800/20" AL PA Z1
  preparation  Preparación natacion · 400/20" TUBO PA Z1
  preparation  Preparación natacion · 8x50/10" 1 Z1 - 1 25M25Z1
  preparation  Preparación natacion · 4x200/15" 50Z2-150Z1. saltando estimulo
  preparation  Preparación natacion · 12x50/10". 1 Z1 - 1 PROG Z2
  preparation  Preparación natacion · 400/20"AL 25PN ESP - 75 Z1
  preparation  Preparación natacion · 2x 200 5CLPROG-5CLZ1
  preparation  Preparación natacion · 1000 variando entre pies y tecnica nado
  preparation  Preparación natacion · 4x150/10" 50Z1 - 25DESC
  preparation  Preparación natacion · 4x150/10" 50Z1-25 DESC-50Z1-25ESP
  … y 60 más```
