# Los 40 para etiquetar — criterio de selección y lista reconstruible

> Generado 2026-08-13 por `scripts/tmp-seleccion-etiquetado-objetivos.ts`.
> **Cero escrituras y cero conexión a BD.** Solo los dos CSV locales.
> El clasificador es el MISMO de `tmp-importacion-historico-pasada-seco.ts` (importado,
> no copiado), así que la columna «veredicto» es literalmente la de la pasada en seco.
>
> **PRIVACIDAD.** Los CSV de origen son datos personales y no están ni deben estar en el
> repositorio. Aquí solo aparecen **prescripciones de entrenamiento** con su fecha,
> disciplina y volumen planificado. Ningún dato fisiológico ni de salud (FC, potencia,
> peso, TSS, sensaciones o comentarios del atleta) se lee, se mide ni se reproduce; las
> filas escritas *a posteriori* por el atleta se descartan antes de seleccionar.

**La página para rellenar**: artifact `Etiquetar 40 entrenos — objetivo del catálogo`.
Muestra el texto crudo, la fecha, la disciplina, la zona detectada y el volumen —
**nunca el veredicto del clasificador**, que sesgaría la respuesta.

## Por qué estos y no 40 al azar

Universo: **486** entrenos únicos; **296** pasan el filtro de legibilidad
(texto de 18-420 caracteres, el parser no se rindió, <30 % de pasos basura, al menos una
serie o un bloque continuo reconocible, ≤8 líneas). El resto no se ofrece: gastar una
casilla en algo que no se entiende no compra nada.

| Bucket | qué compra | n |
|---|---|---:|
| A1 · frontera mant↔habilidad — ratio en el hueco (`banda_ambigua`) | el corte exacto de la densidad: el clasificador TIENE el ratio y aun así se niega porque cae en el hueco entre dos bandas. Su etiqueta dice dónde va el corte | 5 |
| A2 · frontera mant↔habilidad — unidad mixta, abanico de descanso | la regla para el 26 % del corpus que muere por `unidad_mixta`. Van ordenados por un abanico de descanso (1 → 35 s por 100 m de trabajo) para que el corte se pueda leer de sus respuestas | 8 |
| A3 · frontera mant↔habilidad — bloque continuo, sin descanso que medir | qué es un bloque continuo sin descanso que medir: ¿mantenimiento o habilidad? La densidad no puede decidirlo por definición | 3 |
| B1 · frontera progresión↔genérico — en cadena (esqueleto repetido) | si «pertenecer a una cadena» es de verdad lo que hace `desarrollo_progresion`. Son sesiones cuyo esqueleto se repite en semanas distintas | 5 |
| B2 · frontera progresión↔genérico — peldaño huérfano | el caso duro: forma de peldaño, pero esqueleto único en dos años. Si los llama `progresion`, la escalera no hace falta para etiquetar; si los llama `generico`, sí | 5 |
| B3 · frontera progresión↔genérico — mixto interno (perfil de genérico) | el retrato-robot de `desarrollo_generico` según el catálogo (varias formas de serie dentro de la misma zona). Contraste directo contra B1/B2 | 4 |
| C · CONTROL — el clasificador SÍ lo resolvió (no se le dice) | **calibración**. El clasificador ya decidió estos. Si él etiqueta distinto, las bandas del catálogo están mal y hay que saberlo antes de importar 486 entrenos | 6 |
| D · taxonomía — intención probablemente fuera de los 5 códigos | si la taxonomía de 5 códigos cubre su material de verdad. Son entrenos cuya intención parece otra (test, multi-zona, recuperación). Si caen en «ninguno de estos», el hallazgo es la taxonomía | 4 |
| **TOTAL** | | **40** |

Frontera A (mantenimiento ↔ habilidad, la que decide la densidad): **16**. Frontera B (progresión ↔ genérico, la indecidible): **14**. Control: **6**. Taxonomía: **4**.

### Reparto por disciplina y zona

| Disciplina | n | % | (referencia: % de los 405 indeterminados) |
|---|---:|---:|---:|
| natacion | 17 | 43 % | 45,9 % |
| ciclismo | 8 | 20 % | 16,5 % |
| carrera | 15 | 38 % | 37,5 % |

| Zona | n |
|---|---:|
| Z1 | 6 |
| Z2 | 3 |
| Z3 | 4 |
| Z4 | 7 |
| Z5 | 6 |
| Z6 | 5 |
| Z7 | 2 |
| Z8 | 5 |
| sin zona | 2 |

## La lista

`veredicto` es lo que el clasificador decidiría HOY. **No aparece en la página** que él
rellena: le sesgaría la respuesta. Está aquí para poder contrastar sus etiquetas después.

| # | disc | fecha | zona | vol | bucket | veredicto (motivo) | por qué está | texto |
|---|---|---|---|---|---|---|---|---|
| E01 | nata | 2026-05-28 | Z5 | 2700 m | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=6 descanso=70s/100m | `8x75/10" 2Z1-2EST ---- 2x 6x25/10" 1PROG-1suave 2x200/20" Z4 BR PA 6x50/15" Z5 200Z1` |
| E02 | nata | 2025-06-24 | Z3 | 3600 m | D | INDETERMINADO (unidad_mixta) | intención=multi-zona | `12x50/10". 1 Z1 - 1 PROG Z2 600 AL VLM 12x50/10". 1 Z3 - 1 Z1 600 PA res c3-c5 12x50/10" 1 25M25ESP -1 Z1 600 AL PA VML resp C3` |
| E03 | carr | 2024-09-01 | Z2 | 1 h 04′ | A1 | INDETERMINADO (banda_ambigua) | ratio=2.13 (hueco) | `2x 15'Z1 15' Z2 2' andando` |
| E04 | carr | 2025-06-01 | Z4 | 1 h 05′ | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=1 descanso=4s/100m | `1x2000Z4/1'. 2x1000Z4/1' *40" andando + 20" trote.` |
| E05 | cicl | 2024-10-15 | Z4 | 1 h 35′ | B2 | INDETERMINADO (sin_descanso_medido) | peldaño huérfano: esqueleto único, 12 reps homogéneas | `7x10" all out / 2' Z1 5x3' Z4` |
| E06 | cicl | 2025-11-19 | Z7 | 1 h 00′ | C | desarrollo_activar (ok) | resuelto=desarrollo_activar ratio=28.00 | `1º. 6'Z1 + 2x(5'z2+1'z1) 2º 6'Z1 + 3x(3'Z4+2'Z1) 3º 6'Z1 + 8x(15"Z7 + 45" suave) + 5' Z1` |
| E07 | nata | 2025-02-05 | Z3 | 5000 m | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=3 descanso=33s/100m | `pim pam pum 3x 50 20 salida tope 50 25 tope 3x50 c/1' rt200 32" 100 rt 200 49" 100 z3 min brazadas 50 rt400 34" 100 rt400 1'08 100 aer3 1'10 100 suave 200ps (25tope-25sv 50tope-50sv 25tope-25sc)` |
| E08 | nata | 2024-07-01 | Z1 | 3000 m | A3 | INDETERMINADO (sin_descanso_medido) | bloque continuo piezas=1 | `10x300 variando material en Z1` |
| E09 | nata | 2025-12-23 | Z8 | 4600 m | B3 | INDETERMINADO (unidad_mixta) | mixto interno: 5 formas de serie en Z8 | `4x150/10" 50Z1-25 DESC-50Z1-25ESP 800/20" AL PA Z1 2x 200 5CLPROG-5CLZ1 4x50 PROG 1-4 3x 5x100/15" Z4 4x25/30" Z8 200/20" 75Z1-25ESP` |
| E10 | carr | 2024-11-13 | Z1 | 51′ | D | INDETERMINADO (sin_descanso_medido) | intención=multi-zona | `20'Z1 3x(2'Z4-1'Z1-2x30"Z5/30"Z1-2'Z1) 10'Z1` |
| E11 | nata | 2024-09-04 | Z2 | 2200 m | B2 | INDETERMINADO (unidad_mixta) | peldaño huérfano: esqueleto único, 24 reps homogéneas | `8x100/10" 1 Z1 1 Z2 8x100/10" BR PA Z2 8x25 TOPE + 25 suave. /20" 200 Z1` |
| E12 | carr | 2025-12-24 | Z5 | 1 h 01′ | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=6 descanso=8s/100m | `6x1200Z5/1'30 muy facil.` |
| E13 | nata | 2024-12-28 | Z4 | 4700 m | B3 | INDETERMINADO (unidad_mixta) | mixto interno: 5 formas de serie en Z4 | `2x 400 AL. 25 PN ESP - 75 Z1 4x50/10" 25X-25Z1 8x25/10" 1Z4-1Z1 3x 2x200Z2/10"+3x100Z4/20" 200Z1` |
| E14 | carr | 2025-03-06 | Z5 | 49′ | B1 | INDETERMINADO (sin_descanso_medido) | en cadena: 3 variantes del mismo esqueleto | `15'Z1 4x40" progresivos -------- 7x600/1' Z5 -------- 5'Z1` |
| E15 | nata | 2024-07-10 | Z1 | 3000 m | B2 | INDETERMINADO (unidad_mixta) | peldaño huérfano: esqueleto único, 12 reps homogéneas | `6x200/10". 25 pn lat c/6pat - 75Z1 . 25 puños - 75Z1 2x400/20" 1º 100Z1-100progZ3 2º 100Z1-200progZ4-100Z1 4x200/20" Z4 200/40" Z1` |
| E16 | cicl | 2026-03-26 | Z4 | 55′ | C | mantenimiento (ok) | resuelto=mantenimiento ratio=1.75 | `15' Z1 6x20"Z7/1'40suave" 3x4'Z4/2'Z1` |
| E17 | carr | 2024-10-01 | Z6 | 57′ | A1 | INDETERMINADO (banda_ambigua) | ratio=1.00 (hueco) | `3x2'Z6/'2suave)5'Z1 6x1'Z6/1' suave` |
| E18 | nata | 2026-06-30 | Z6 | 3700 m | B3 | INDETERMINADO (unidad_mixta) | mixto interno: 5 formas de serie en Z6 | `3x300/20" 100.Z1 100. 25DESC-25Z1 100. 25 PUÑOS- 25 Z1-25 MANOS-25 PROG 500/40" AL PA. LOCOMOTOR Z1-Z2 2x200/20" 100Z1 100. 5CL PROG-5CL Z1 8x25/10" prog 1-4 3x 6x50/10" Z6 2x50/10" Z1 2x50/10" PN 4 pos.` |
| E19 | carr | 2024-10-07 | Z5 | 43′ | C | desarrollo_activar (ok) | resuelto=desarrollo_activar ratio=23.33 | `30’ z1 + 6x15” prog a z5 + 5’ z1` |
| E20 | cicl | 2025-03-20 | Z1 | 1 h 24′ | B2 | INDETERMINADO (sin_referencia_volumen) | peldaño huérfano: esqueleto único, 4 reps homogéneas | `4x(4x10" /1' suave ) 5'Z1` |
| E21 | carr | 2025-01-22 | Z8 | 1 h 06′ | B3 | INDETERMINADO (unidad_mixta) | mixto interno: 6 formas de serie en Z8 | `15'Z1 4x40" progresivos -------- 2x1000/1' Z6 2x800/1' Z6 2x600/1' Z6 2x400/1' Z6 5' Z1 6x30"Z8 / 30"andando. -------- 5'Z1` |
| E22 | carr | 2024-08-08 | Z4 | 48′ | A3 | INDETERMINADO (sin_descanso_medido) | bloque continuo piezas=1 | `2x 4'/3'/2'/1' * todo con 1' de recuperacion` |
| E23 | carr | 2024-09-24 | Z6 | 1 h 04′ | C | mantenimiento (ok) | resuelto=mantenimiento ratio=1.75 | `2x(5x1'20Z6/1'20 suave)5'Z1` |
| E24 | carr | 2025-12-29 | Z5 | 41′ | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=5 descanso=12s/100m | `5x500Z5/1' muy facil.` |
| E25 | nata | 2025-12-24 | Z1 | 4000 m | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=8 descanso=10s/100m | `8x100/10" Z1 3x800/30" 1º 150Z150Z2 (adelantando elestimulo) 2º LOCOMOTOR Z1-Z2 3º 100Z1-100Z2 4º 200Z1-200Z2` |
| E26 | carr | 2026-04-25 | Z1 | 58′ | B1 | INDETERMINADO (sin_descanso_medido) | en cadena: 3 variantes del mismo esqueleto | `20'Z1 4x20" PROGR 2x 8' PROG Z3-Z6` |
| E27 | cicl | 2026-01-19 | Z8 | 42′ | A1 | INDETERMINADO (banda_ambigua) | ratio=1.00 (hueco) | `3x(6x10"/10")2' suaves` |
| E28 | nata | 2024-07-09 | Z2 | 3400 m | D | INDETERMINADO (unidad_mixta) | intención=multi-zona | `2x300/20". 75Z1/25Z2 6x100/15". 1 prog Z2 1 50 Z6-50Z1 2x 10x50 C/50. 25Z7-25Z1 200Z1 RESP C/3 300 Z2 100 Z1 BR` |
| E29 | nata | 2025-08-04 | Z8 | 2800 m | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=4 descanso=220s/100m | `4x100/15" Z1 400/20"AL 25PN ESP - 75 Z1 4x100/15" 25prog Z6 - 75Z1 8x50/10" 25 Z8 - 25Z1 400/20" br pa tubo 8x50/10" 25 Z8 - 25Z1 400. 50 RECP C3/5 - 50Z1` |
| E30 | nata | 2025-06-26 | Z5 | 3000 m | B1 | INDETERMINADO (unidad_mixta) | en cadena: 3 variantes del mismo esqueleto | `1000 variando entre pies y tecnica nado Z1. 4x200/15" br tubo pa (25 rem - 25 prog) 8x50/10" prog 1-4 2x300/1' Z5` |
| E31 | nata | 2026-02-26 | Z4 | ~2500 m | C | desarrollo_habilidad (ok) | resuelto=desarrollo_habilidad ratio=0.09 | `2x 8x100 z4 6x50 z4 3x200PS(150tope-50sv) 200 z3 4x100 z4` |
| E32 | nata | 2025-07-28 | Z8 | 2400 m | B2 | INDETERMINADO (unidad_mixta) | peldaño huérfano: esqueleto único, 16 reps homogéneas | `4x100/15" Z1 400/20"AL 25PN ESP - 75 Z1 4x100/15" 25Z2 - 75Z1 400/20" 5CL PROG - 10CL Z1 8x50/10" 25 Z8 - 25Z1 400. 50 RECP C3/5 - 50Z1` |
| E33 | cicl | 2026-02-24 | Z7 | 1 h 09′ | C | desarrollo_habilidad (ok) | resuelto=desarrollo_habilidad ratio=0.25 | `20' Z1 3x 4x20"Z7/1'40suave" 3'PROG Z3-Z5/2'Z1` |
| E34 | cicl | 2025-06-28 | Z3 | 1 h 24′ | A3 | INDETERMINADO (sin_descanso_medido) | bloque continuo piezas=1 | `4 progresiones de 20" 4' Z3 controlado` |
| E35 | carr | 2026-02-05 | — | 50′ | B1 | INDETERMINADO (sin_medida) | en cadena: 14 variantes del mismo esqueleto | `30' suaves 5x40" progresivos 10' suaves` |
| E36 | carr | 2025-03-26 | Z3 | 1 h 00′ | A1 | INDETERMINADO (banda_ambigua) | ratio=2.00 (hueco) | `20' Z1 10x2'Z3/1' suave 10'Z1` |
| E37 | nata | 2024-11-25 | Z6 | 5000 m | D | INDETERMINADO (unidad_mixta) | intención=multi-zona | `600 vr 600al+tubo 50ps-50nado 400 est 300 negativo (z2-z4) 8x50 tec 4x100 c/1'30 (1z2-1z5) 3x200/1' (50 z6-50z2) 200sv 4x100/30" (25 z6-25z2) 200sv 4x50 c/1' z6 31-32-31-31 200sv 4x150 pull palas /15" z3 100sv` |
| E38 | cicl | 2025-02-16 | Z6 | 2 h 52′ | A1 | INDETERMINADO (banda_ambigua) | ratio=1.75 (hueco) | `2x 4x1' Z6 2x2' Z5 1x10' Z4` |
| E39 | nata | 2024-09-05 | Z4 | 1900 m | A2 | INDETERMINADO (unidad_mixta) | unidad_mixta piezas=3 descanso=13s/100m | `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1 2x 200/20" + 100/10"Z4 200 AL ESP/Z1 4x50 PN 100 Z1` |
| E40 | carr | 2024-12-27 | — | 44′ | B1 | INDETERMINADO (sin_medida) | en cadena: 3 variantes del mismo esqueleto | `2x10' entreumbrales` |

## Cómo reconstruir esto

```
npx tsx --tsconfig scripts/eval/tsconfig.json \
  scripts/tmp-seleccion-etiquetado-objetivos.ts \
  <ruta>/y2425/workouts.csv <ruta>/y2526/workouts.csv \
  <salida>.json docs/_archivo/specs/importacion-historico-coach/etiquetado-40-objetivos.md
```

La selección es **determinista** (semilla fija 20260813 solo para el orden de
presentación; la elección no usa azar en ningún punto).
