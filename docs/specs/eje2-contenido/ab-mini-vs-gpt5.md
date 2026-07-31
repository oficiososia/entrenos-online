# A/B de modelo — generadores de CATÁLOGO (columna + escalera) · para juicio de Claude
> Modelos: gpt-5-mini, gpt-5.6-sol. Misma ancla/coach como referencia. NADA sembrado.

## COLUMNA · carrera Z4 desarrollo_habilidad
N10 (ancla dada): 16x1000Z4 r=1’30"

### REAL coach (N1..N9)
N1: 8x500Z4 r=1’
N2: 8x500Z4 r=1’
N3: 10x500Z4 r=1’
N4: 10x500Z4 r=1’
N5: 7x1000Z4 r=1’30
N6: 9x1000Z4 r=1’30
N7: 11x1000Z4 r=1’30"
N8: 8
N9: 15x1000Z4 r=1’30"

### gpt-5-mini (55s)
N1: 10x500Z4 r=1'30"
N2: 10x500Z4 r=1'30"
N3: 10x500Z4 r=1'30"
N4: 10x1000Z4 r=1'30"
N5: 10x1000Z4 r=1'30"
N6: 12x1000Z4 r=1'30"
N7: 12x1000Z4 r=1'30"
N8: 12x1000Z4 r=1'30"
N9: 14x1000Z4 r=1'30"
_rationale:_ Escalado en peldaños: primero se reduce repeticiones (16→14→12→10x1000) y en el último peldaño se fracciona la distancia manteniendo el mismo número de repeticiones (10x1000 → 10x500) para ofrecer niveles bajos con series más cortas; la zona (Z4) y el recupero se conservan.

### gpt-5.6-sol (52s)
N1: 10x500Z4 r=45"
N2: 10x500Z4 r=45"
N3: 14x500Z4 r=45"
N4: 14x500Z4 r=45"
N5: 14x750Z4 r=1’
N6: 14x750Z4 r=1’
N7: 14x1000Z4 r=1’30"
N8: 14x1000Z4 r=1’30"
N9: 15x1000Z4 r=1’30"
_rationale:_ Escalado por peldaños, alternando únicamente el número de repeticiones y su distancia, siempre en Z4. N1 parte de 5 km —aproximadamente el 31% de N10— y las recuperaciones se ajustan a la longitud de cada repetición.

## ESCALERA · carrera Z4 desarrollo_habilidad N10
Referencia (peldaño 1): 16x1000Z4 r=1’30"

### REAL coach (peldaños)
P1: 16x1000Z4 r=1’30"
P2: 4x(1000+2000+1000 r=1’30/2’) R=3’
P3: 2x(3000Z4 r=3’+2000Z4 r=2’+ 3x1000Z4 r=1’30)R=4’Z1
P4: 2x(4000Z4 r=4’ + 4x1000Z4 r=1’30)R=3’
P5: 2x(4000Z4 r=4’ + 2x2000Z4 r=2’)R=3’
P6: 5000+4000+3000+2000+1000Z4 R=4’/3’/2’/1’
P7: 4x4000Z4 r=4’
P8: 3x5000Z4 r=4’
P9: 10000Z4 r=5’ + 6000Z4
P10: 16000 Z4

### gpt-5-mini (59s)
P1: 40x400Z4 r=2'
P2: 32x500Z4 r=1'45"
P3: 20x800Z4 r=1'30"
P4: 16x1000Z4 r=1'30"
P5: 10x1600Z4 r=1'15"
P6: 8x2000Z4 r=1'00"
P7: 5x3200Z4 r=0'45"
P8: 4x4000Z4 r=0'40"
P9: 2x8000Z4 r=0'30"
P10: 16000Z4
_rationale:_ Progresión monotónica desde máxima fragmentación (más repeticiones, repeticiones cortas y más descanso) hacia continuidad (menor número de repeticiones, repeticiones más largas y menos descanso), manteniendo en cada peldaño exactamente 16.000 m en Z4.

### gpt-5.6-sol (22s)
P1: 32x500Z4 r=2’
P2: 20x800Z4 r=1’45"
P3: 16x1000Z4 r=1’30"
P4: 16x1000Z4 r=1’
P5: 10x1600Z4 r=1’
P6: 8x2000Z4 r=45"
P7: 5x3200Z4 r=30"
P8: 4x4000Z4 r=20"
P9: 2x8000Z4 r=10"
P10: 16000Z4
_rationale:_ Todos los peldaños acumulan exactamente 16000 m en Z4. La progresión aumenta de forma monótona la longitud de las repeticiones, reduce su número y acorta las recuperaciones hasta alcanzar el bloque continuo.

## ESCALERA · natacion Z6 desarrollo_habilidad N10
Referencia (peldaño 1): 3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1

### REAL coach (peldaños)
P1: 3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1
P2: 3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1
P3: 2x(6x150 Z6 r=100Z1)R=200Z1
P4: 2x(3x200Z6 r=100Z1 + 3x100 C/1’45)200Z1
P5: 8x50 Z6 c/1’+ 7x200 Z6 r=200 Z1
P6: 3x(300Z6 r=100Z1 + 6x50 Z6 C/1’) R=200Z1
P7: 3x(300Z6 r=100Z1 + 200Z6 r=100Z1 + 100Z6)R=200Z1
P8: 2x(2x300 Z6 r=100Z1 + 6x50 Z6C/1’) R=200 Z1
P9: 2x300 Z6 r=100Z1 + 3x200 Z6 r=100Z1 + 6x100 C/1’45
P10: 6x300 Z6  r’=2’30 o 100 Z1

### gpt-5-mini — ✗ ERROR: No object generated: response did not match schema.

### gpt-5.6-sol (24s)
P1: 92x25Z6 r=1'
P2: 46x50Z6 r=1'30"
P3: 23x100Z6 r=2'
P4: 20x115Z6 r=2'
P5: 10x230Z6 r=3'
P6: 5x460Z6 r=5'
P7: 4x575Z6 r=5'
P8: 2x1150Z6 r=8'
P9: 2x1150Z6 r=4'
P10: 1x2300Z6
_rationale:_ Todos los peldaños suman exactamente 2300m en Z6, aumentando de forma no decreciente la distancia de cada repetición y reduciendo el número de repeticiones. Entre P8 y P9 se mantiene la estructura y se recorta el recupero antes de culminar con el bloque continuo.