# Después de meta (R13) — brief corto de evidencia

> **Para qué.** Fijar, antes de escribir la regla, qué se puede decir en la primera hora después de
> meta de UNA carrera (paquete A7 de [`PLAN-INTEGRACION-PABLO.md`](../specs/nutricion/PLAN-INTEGRACION-PABLO.md);
> límites legales en [`VALIDACION-BIBLIOTECAS.md`](../legal/preparar-carrera/VALIDACION-BIBLIOTECAS.md) §9,
> CB12). Las referencias numeradas son las de [`preparar-carrera-evidencia.md`](preparar-carrera-evidencia.md)
> §11 (109–117 se añaden con este brief; [3] es la misma posición de consenso). Comprobadas en PubMed
> el 3-12-2026 (PMID y DOI en §11).
>
> **Escala de certeza:** la de `preparar-carrera-evidencia.md` §0.2 (alta · moderada · baja · muy baja).

## 1. Lo que dice el consenso

| Hallazgo | Certeza | Fuente |
|---|---|---|
| La recarga **rápida** de hidratos solo importa si hay **menos de 8 h** hasta la siguiente sesión exigente: entonces, empezar a comer hidratos en cuanto se pueda. | **MODERADA** | AND/DC/ACSM 2016 [3, 109] («speedy refuelling», < 8 h); Burke 2004 [114] (literal: «When the period between exercise sessions is < 8 h…») |
| Con **24 h o más** de recuperación, el orden y la hora de las tomas dan igual si el total del día es suficiente: **comidas normales** con hidratos. | **MODERADA** | Burke 2004 [114]; Burke 2017 [113] («the type, form, and pattern of intake being less important than total intake», 4–24 h) |
| Tras vaciar el glucógeno, la síntesis va en dos fases: una rápida de ~30–60 min y otra lenta de horas. Retrasar 2 h la primera toma baja la velocidad de síntesis en esas 2 h. | **MODERADA** (mecanismo; hombres entrenados, n pequeños) | Ivy 1988 [110] (n = 12 ciclistas); Jentjens 2003 [112] |
| Ese retraso de 2 h **no cambia** el glucógeno a las 8 h ni a las 24 h si luego se come lo suficiente. | **BAJA** (n = 6 hombres) | Parkin 1997 [111] |
| Beber según la sed; beber de más es el factor principal de la hiponatremia de los populares (ganar peso en carrera, carreras de más de 4 h). | **MODERADA** | Hew-Butler 2015 [115]; Almond 2005 [116] (Maratón de Boston, n = 488, 13 % con hiponatremia) |
| Reponer «el 150 % del peso perdido» sale de ensayos de laboratorio con pérdida medida en báscula y bebida con sodio; exige pesarse antes y después. | **BAJA** para un popular | Shirreffs 1996 [117] (n = 12 hombres, 2 % de pérdida inducida) |

**Población.** Casi todo en hombres jóvenes entrenados, en laboratorio. El salto al popular que
termina una carrera es extrapolación; lo que se mantiene sin extrapolar es lo cualitativo: **«si
vuelves a entrenar o competir en menos de 8 h, no lo retrases; si no, come normal»**.

## 2. Lo que NO se usa (y por qué)

| Fuera | Por qué |
|---|---|
| **g/kg o g/kg/h** de hidratos (las fuentes dan ~1–1,2 g/kg/h las primeras 4 h con < 8 h de margen) | Necesita el peso en el servidor (VALIDACION-PLAN-COMIDAS C7). Además, el caso < 8 h casi no se da tras una carrera objetivo de un popular. |
| **Proteína** («añade proteína», gramos) | X1 del plan; nivel 2 de §3.3 (exige un dietista-nutricionista firmante). Burke 2017 [113] y Jentjens 2003 [112] la reservan a cuando los hidratos no llegan. |
| **Cantidades de bebida** (litros, «repón el 150 %») | Exige pesarse (peso al servidor o al texto) y empuja a beber, contra H-04 y R-02 de la EIPD [115, 116, 117]. |
| «Recuperación muscular», «previene», «evita lesiones» | Promesa de salud (C13; RD 1907/1996 art. 4). Ninguna fuente lo sostiene para una toma de hidratos. |

## 3. La regla (R13, `lib/preparacion-carrera/reglas.ts`)

**Entrada:** si consta adulto (`REPARTO_SOLO_ADULTOS`), los parámetros y la biblioteca (raciones de R3).
**Salida:** una línea general fija (la pinta el código, `TEXTOS_DE_DESPUES_DE_META` en `informe.ts`) y
dos ideas de la biblioteca (`despues_de_meta`), **solo con el nombre del alimento, sin cantidades**.
A un menor o sin constar adulto: nada.

| Parámetro | Defecto | Grado |
|---|---|---|
| `R13.ventana_min` | 60 («la primera hora») | BAJA (Ivy 1988, Jentjens 2003: la fase rápida dura 30–60 min; solo importa con poco margen) |
| `R13.horas_recarga_rapida` | 8 | MODERADA (Thomas 2016; Burke 2004; Burke 2017) |
| `R13.ideas` | 2 | AUSENTE (PROPUESTA; VALIDACION-BIBLIOTECAS §9: «dos ideas») |
| `R13.plantillas` | `despues_de_meta` de `raciones-de-hidratos.json`: plátano y zumo; pan con mermelada y zumo | AUSENTE (PROPUESTA; alimentos USDA ya comprobados) |

**Texto** (fija el borrador de TEXTOS §4.6):

> En la primera hora después de meta, come algo con hidratos y bebe según la sed. Si vuelves a
> entrenar o a competir en menos de 8 horas, que no se te pase; si no, con tus comidas de siempre basta.
> Te dejo dos ideas: {idea 1}; o {idea 2}.
