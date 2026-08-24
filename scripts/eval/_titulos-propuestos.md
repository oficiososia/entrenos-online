# Títulos de bloque — diagnóstico y propuesta

> [!IMPORTANT]
> **Repasado el 2026-08-24. NO se retira: lo cita código de producción.**
> `lib/library/nombre-de-celda.ts:13` y `:96`, y `lib/library/titulo-de-calentamiento.ts:17`,
> apuntan a su **§5** —los 56 títulos y el método de componerlos—, y
> `PROPUESTA_NO_APLICADA_titulos_por_familia.sql:9,167` al documento entero. **§5 sigue
> siendo el bueno, y los 56 títulos siguen sin aplicar.**
>
> **Lo que caducó es el diagnóstico de §1 y §2**, por `e7013bc` (2026-08-18):
>
> - «Bloques que hoy muestran un título de verdad: **0 de 502**» — **ya no**: la ficha
>   pinta una frase derivada de la coordenada.
> - «la ficha **ni siquiera pide la columna `name`**» — **falso hoy**:
>   `app/(app)/library/blocks/[blockId]/page.tsx:177` sí la pide.
> - «`queries.ts:162 → .select("id, notes")`» — **falso hoy**: es `"id, name, notes"`, y
>   `extractDisplayName` ya recibe el `name`.
> - «hay **tres** cómputos del título conviviendo» — **superado**: `nombre-de-celda.ts`
>   los unificó en uno.
>
> **Sigue vigente:** los bloques sin `name` son invisibles al buscador
> (`lib/search/global-search.ts` sigue filtrando por `name`); el patrón que escribe
> `Z · objetivo · N` dentro de `name` se sigue usando en `lib/library/catalog-cell-core.ts`;
> `workout_families.name` sigue sin leerse desde TypeScript; y los cuatro casos que este
> informe **se niega a nombrar** siguen sin nombre.

**Fecha:** 2026-08-17 · **Estado:** PROPUESTA. Cero escrituras en la base de datos.
**Fuente de todos los números:** consultas de solo lectura al proyecto `nlxoxzvtykvjuzbwkubs`.

---

## 1. Qué se ve hoy en pantalla (502 bloques, uno por uno)

`extractDisplayName(notes, "Bloque #<id>")` — **lee `notes`, no `name`**. Reparto real:

| Lo que se lee como titular | Bloques | Textos distintos | Largo medio | Largo máx |
|---|---:|---:|---:|---:|
| `Bloque #<id>` (ni `name` ni `notes`) | 336 | 336 | 11 | 11 |
| `Familia base aeróbica (marco Cejuela). N10 canónico; N1-N9 por curva aeróbica.` | 63 | **1** | 77 | 77 |
| `Base aeróbica (marco Cejuela). structure = serie principal; cal/enfriamiento aparte.` | 27 | **1** | 84 | 84 |
| Otras notas técnicas (`CORREGIDO…`, `Semilla…`, `Dosis observada…`) | 48 | 14 | 270 | **1294** |
| Notación cruda del peldaño (`+-300metros`, `2'30`, `30"`) | 26 | 12 | 10 | 15 |
| `Peldano EXTRAPOLADO: … Revisar.` | 2 | 1 | 96 | 96 |

**Bloques que hoy muestran un título de verdad: 0 de 502.**

90 bloques (63 + 27) comparten **dos** notas de migración repartidas entre 7 familias y 3 disciplinas.
El titular más largo mide **1294 caracteres** — es el bloque 512, el que él tiene abierto.

## 2. La avería es de lectura, no de datos

El bloque 512 **sí tiene** `name`:

```
workout_blocks 512 → name  = 'Z3 · desarrollo_activar · N3'      (28 caracteres)
                     notes = 'CORREGIDO 2026-08-12 -- este …'    (1294 caracteres)
```

La ficha pinta `notes` porque **ni siquiera pide la columna `name`**:
`app/(app)/library/blocks/[blockId]/page.tsx:167-189` lista `"notes"` en la 175; `"name"` no aparece.
Por eso la llamada de la 252 no puede pasar el tercer argumento aunque quisiera.

Lo mismo en `lib/library/queries.ts:162` → `.select("id, notes")` (la migaja de pan)
y en `app/(app)/library/adapt-levels-actions.ts:151`.

### Hay tres cómputos del título conviviendo

| Sitio | Campo | Fallback | Limpieza |
|---|---|---|---|
| Ficha + migaja + diálogo de niveles | `notes` | `Bloque #<id>` | ninguna |
| Mapa del catálogo (`components/library/catalog-map.tsx:141-164`) | `name` | la coordenada | **descarta `Z·obj·N` y recorta ` N10`** |
| Pantalla de celda (`cell-levels-screen.tsx:305`) y buscador (`lib/search/global-search.ts:296`) | `name` crudo | `Sin nombre` / `(sin nombre)` | ninguna |

El mapa ya trata `Z3 · desarrollo_activar · N3` como basura y ya recorta el sufijo de nivel.
Es la regla del entrenador **ya escrita en un sitio** — y contradicha en los otros dos.

Efecto colateral: el buscador global filtra por `.ilike("name", …)` (`global-search.ts:251`),
así que los **336 bloques sin `name` son invisibles a la búsqueda**.

El planificador y la vista de sesión nunca han enseñado el título: pintan `objectives.name`
(`components/periodization/*`, `components/sessions/session-segment-row.tsx:525`, y los
exportadores de `lib/export/`).

## 3. Los 166 `name` que existen tampoco son títulos

| Patrón | Bloques | Ejemplo |
|---|---:|---|
| A. Código de coordenada crudo | 40 | `Z3 · desarrollo_activar · N3` |
| B. Nombre de familia + sufijo de nivel | 100 | `Carrera recuperación N7` |
| C. Notación cruda del peldaño | 26 | `+-300metros`, `9' +-1000metros`, `2'30` |

Ninguno pasa la regla. El patrón A lo escribe la propia app
(`lib/library/catalog-cell-core.ts:441` y `:535`) cuando el coach no da nombre.

## 4. Dónde debe vivir el título: en la FAMILIA

Tres pruebas, todas de datos:

**(a) La forma del entreno es idéntica en los 10 niveles; solo cambia la dosis.**

```
Mantenimiento · Ciclismo Z6      Desarrollo · Natación Z7
N1  2x(60"PZ6/20"; 40"…) llano   N1  2x(3x50 c/2'  ) R';3' o 200Z1
N3  3x(60"PZ6/20"; 40"…) llano   N3  2x(4x50 c/1'30) R';3' o 200Z1
N6  4x(60"PZ6/20"; 40"…) llano   N5  2x(6x50 c/1'15) R';3' o 200Z1
N10 5x(60"PZ6/20"; 40"…) llano   N10 2x(10x50 c/1' ) R';3' o 200Z1
```

El núcleo (`60"/40"/20"`, `50 c/`) no se mueve. Un título por familia no es solo su
preferencia: es lo único que el dato sostiene.

**(b) La columna ya existe y ya está rellena.**
`workout_families.name` → **43 de 44 familias la tienen**. `workout_families.notes` → 1.

**(c) En TypeScript esa columna está muerta.** Ningún SELECT la pide, ningún INSERT la escribe.
`lib/library/resolve-or-create-family.ts:63` lo dice en un comentario: *"Esto NO toca
scaling_rule ni name ni notes."* Ver también `propagate-family.ts:563`,
`app/(app)/library/families/[familyId]/actions.ts:149`.

**Estado de los títulos por familia hoy:**

| | Familias |
|---|---:|
| Con algún `name` en sus bloques | 18 |
| …de ellas, con **título distinto en cada nivel** | **16** |
| Sin ningún `name` (todos sus bloques muestran `Bloque #id`) | 25 |
| **Familias con un título único compartido por sus 10 niveles** | **0** |

**Recomendación:** el título canónico vive en `workout_families.name`. El bloque puede
conservar `workout_blocks.name` como *excepción* (un peldaño con nombre propio), y la lectura
sería `block.name ?? family.name ?? coordenada`. El nivel **nunca** entra en el texto: ya tiene
su insignia N1…N10.

**Pendiente estructural:** 114 bloques no tienen `family_id`, pero forman **12 grupos limpios de
coordenada** (10 bloques cada uno salvo dos de 8 y 6). Son familias de hecho a las que les falta
la fila. Van marcadas abajo como *(implícita)*.

---

## 5. Títulos propuestos

Vocabulario tomado de lo que él ya escribe — en sus nombres de familia buenos
(`rodaje aeróbico`, `largo`, `recuperación`, `tempo`, `aeróbica base`, `umbral`,
`con progresivos`) y en su propia notación (`continuo`, `suaves`, `cuesta`, `llano`, `puerto`,
`al 100%`, `prog a`, `sensación`). Sin nivel, sin marketing, sin emojis.

**Columna "En pantalla hoy"** = lo que pinta la ficha ahora mismo.
**Notación** = peldaño canónico (N10 salvo donde se indique).

### Ciclismo — 15 familias

| # | Coordenada | Notación del peldaño canónico | En pantalla hoy | **Título propuesto** |
|---|---|---|---|---|
| 1 | Z1 · activar | `85' continuo Z1` | `Base aeróbica (marco Cejuela). structure = …` | **Ciclismo recuperación** *(ya era bueno)* |
| 2 | Z2 · genérico | `170' continuo Z2` | idem | **Ciclismo rodaje aeróbico** *(ya era bueno)* |
| 3 | Z2 · progresión | `270' continuo Z2` | idem | **Ciclismo largo** *(ya era bueno)* |
| 4 | Z3 · progresión | `2x25' Z3 r=6'Z1` | `Semilla ciclismo Z3 (tempo sostenido). N10 canonico; foto del nivel = 2x12' Z3 r=4'Z1. Ancla real (csv row 421).` | **Tempo Z3 en bloques largos** |
| 5 | Z4 · activar | `6x8' PZ4, subiendo puerto` | `Bloque #21` | **Umbral subiendo puerto** |
| 6 | Z4 · mantenimiento | `16x1' PZ4 en llano. R':1'PZ1` | `Bloque #22` | **Minutos de umbral en llano** |
| 7 | Z5 · habilidad | `Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6` | `Bloque #83` | **Puerto largo con final en Z6** |
| 8 | Z5 · mantenimiento | — *sin notación* | `Bloque #84` | ⛔ **NO NOMBRABLE** |
| 9 | Z6 · activar | `2x(5x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=3'))R'=10'PZ1` | `Bloque #154` | **Series descendentes Z6 por bloques** |
| 10 | Z6 · habilidad | `5x(2x2' cuesta 5-7% PZ6 r'=2' PZ2) r'=5'PZ1` | `Bloque #164` | **Repeticiones de 2' en cuesta Z6** |
| 11 | Z6 · mantenimiento | `5x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano` | `Bloque #174` | **Series descendentes Z6 en llano** |
| 12 | Z7 · genérico | `10x(60"Z6 r':60"Z1 + 40"Z7) R':3'Z1` | `Bloque #224` | **Z6 con remate en Z7** |
| 13 | Z7 · mantenimiento | `7x40"Z7 R':3'Z1` | `Bloque #234` | **Repeticiones de 40" en Z7** |
| 14 | Z8 · genérico | `3x(3x20" al 100% R'=3' + 4x10" al 100% R'=1') R'=5'Z1` | `Bloque #276` | **Sprints de 20" y 10" al 100%** |
| 15 | Z8 · mantenimiento | `5x10" al 100% R'=2'` | `2'30` | **Sprints de 10" al 100%** |

### Natación — 15 familias con fila + 2 implícitas + 1 vacía

| # | Coordenada | Notación del peldaño canónico | En pantalla hoy | **Título propuesto** |
|---|---|---|---|---|
| 16 | Z1 · activar | `3000m continuo Z1` | `Base aeróbica (marco Cejuela). structure = …` | **Natación suave continua** |
| 17 | Z1 · progresión | `4800m continuo Z1` | idem | **Natación largo continuo** *(ya era bueno)* |
| 18 | Z2 · genérico | `4000m continuo Z2` | idem | **Natación aeróbica base** *(ya era bueno)* |
| 19 | Z3 · activar | `8x100Z3 c/2'15"` *(canónico N3)* | `CORREGIDO 2026-08-12 -- este bloque era el "ancla" histórica…` ← **el que él vio** | **Series de 100 en Z3** |
| 20 | Z4 · habilidad | N1 `475m continuo Z4` · N5 `3x200Z4 r=15" R=100Z1 · 4x200Z4 r=15"` · N10 `1900m continuo Z4` | `Semilla Z4 natación (umbral). N10 canónico; …` | ⚠️ **Umbral nadado en tramos de 200** — *ver aviso* |
| 21 | Z4 · progresión | N1 `475m continuo Z4` · N5 `6x100Z4 r=10" · 3x200Z4 r=20" · 3x50Z4 r=10"` · N10 `1900m continuo Z4` | idem | ⚠️ **Umbral en escalera 100-200-50** — *ver aviso* |
| 22 | Z5 · activar | — *sin notación en los 10 niveles* | `Bloque #62` | ⛔ **NO NOMBRABLE** |
| 23 | Z5 · habilidad | `4x50/15" + 6x200/100Z1 + 12x100/50 Z1. (95%RZ6)` | `Bloque #72` | **Escalera 50-200-100 al 95%** |
| 24 | Z5 · progresión | — *familia sin ningún bloque* | — | ⛔ **NO NOMBRABLE** |
| 25 | Z5 · mantenimiento | — *sin notación en los 10 niveles* | `Bloque #82` | ⛔ **NO NOMBRABLE** |
| 26 | Z6 · activar | `3x(10x50Z6 C/1') R=200Z1` | `Bloque #114` | **Series de 50 en Z6 por bloques** |
| 27 | Z6 · progresión | `14x50/30" Z6` | `Bloque #134` | **50 en Z6 en serie única** |
| 28 | Z6 · mantenimiento | `6x50Z6 C/1' R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z5 C/1'` | `Bloque #144` | **50 y 25 en Z6 con cierre en Z5** |
| 29 | Z7 · genérico | `2x(10x50 c/1') R';3' o 200Z1` | `+-300metros` | **Series de 50 en Z7 por bloques** |
| 30 | Z7 · mantenimiento | `2x(5x50 c/1')r';200Z1` | `+-200metros` | **Series cortas de 50 en Z7** |
| 31 | Z8 · genérico | `4x(4x25/5"Z8)/10' o 600Z1` | `Bloque #260` | **25 en Z8 con recuperación larga** |
| 32 | Z6 · habilidad *(implícita)* | `3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1` | `Bloque #115` | **100 y 25 en Z6 encadenados** |
| 33 | Z8 · mantenimiento *(implícita)* | `6x25 c/1'` | `Bloque #261` | **Series de 25 en Z8** |

> ⚠️ **Aviso sobre las dos familias de natación Z4 (#20 y #21).** Son la única pareja donde
> la forma **no** es invariante al nivel: N1 y N10 son continuos e **idénticos entre las dos
> familias** (`475m` / `1900m continuo Z4`), y solo divergen en los niveles intermedios. O el
> peldaño canónico está mal elegido, o los extremos se generaron por extrapolación y borraron la
> forma. Los títulos que propongo describen el tramo medio, que es donde se ven distintas.
> **Esto conviene que lo mire él antes de fijar el título.**

### Carrera — 13 familias con fila + 10 implícitas

| # | Coordenada | Notación del peldaño canónico | En pantalla hoy | **Título propuesto** |
|---|---|---|---|---|
| 34 | Z1 · activar | `60' continuo Z1` | `Base aeróbica (marco Cejuela). structure = …` | **Carrera recuperación** *(ya era bueno)* |
| 35 | Z1 · mantenimiento | `50' suaves + 8x40" progresivos + 10' suaves` | `Dosis observada en el historico 2025-26.` | **Rodaje Z1 con progresivos** *(ya era bueno)* |
| 36 | Z2 · genérico | `85' continuo Z2` | `Base aeróbica (marco Cejuela)…` | **Carrera rodaje aeróbico** *(ya era bueno)* |
| 37 | Z2 · progresión | `135' continuo Z2` | idem | **Carrera largo** *(ya era bueno)* |
| 38 | Z3 · activar | `20x(1'Z3+3'Z1)` | `Bloque #10` | **Minutos de Z3 alternados con Z1** |
| 39 | Z3 · mantenimiento | `10x(1'Z3+3'Z1)` | `Bloque #20` | **Minutos de Z3 alternados con Z1** ⚠️ *colisión, ver abajo* |
| 40 | Z4 · activar | `11x5'Z4 r=2'Z1` | `Bloque #32` | **Series de 5' en umbral** |
| 41 | Z4 · habilidad | `16x1000Z4 r=1'30"` | `Bloque #42` | **Mil metros en umbral** |
| 42 | Z4 · mantenimiento | `2x(8x2'Z4 r=1'Z1) r=3'Z1` | `Bloque #52` | **Series de 2' en umbral por bloques** |
| 43 | Z5 · activar | `3x(6x500Z5 r=1')r=5'Z1` | `Bloque #94` | **Quinientos en Z5 por bloques** |
| 44 | Z7 · genérico | `3x(4x1'Z7 r=2')r=3'Z1` | `Bloque #244` | **Minutos en Z7 por bloques** |
| 45 | Z7 · mantenimiento | `3x(4x30"Z7 r=1'30)R=3'Z1` | `Bloque #254` | **Series de 30" en Z7 por bloques** |
| 46 | Z8 · mantenimiento | `6x20" prog a Z8 r=2'` | `30"` | **Progresivos de 20" hasta Z8** |
| 47 | Z4 · progresión *(implícita)* | `3x3'Z4 r=2'Z1` | `Bloque #533` | **Series de 3' en umbral** |
| 48 | Z5 · habilidad *(implícita)* | `2x800Z5 r=3' + 2x1600Z5 r=4' + 2x800Z5 r=3'` | `Bloque #534` | **Pirámide 800-1600-800 en Z5** |
| 49 | Z5 · progresión *(implícita)* | `10x1' Z5 r=1'Z1` | `Bloque #535` | **Series de 1' en Z5** |
| 50 | Z5 · mantenimiento *(implícita)* | `3x(2x1'Z5 r=1')r=5'Z1` | `Bloque #95` | **Series de 1' en Z5 por bloques** |
| 51 | Z6 · activar *(implícita)* | `3x(10x200Z6 r=20"Z1)R=5'Z1` | `Bloque #175` | **Doscientos en Z6 por bloques** |
| 52 | Z6 · habilidad *(implícita)* | `2x(3x1'20"Z6 r=2')R=5'Z1` | `Bloque #536` | **Series de 1'20" en Z6** |
| 53 | Z6 · progresión *(implícita)* | `4x300Z6 r=1'30` | `Bloque #537` | **Trescientos en Z6** |
| 54 | Z6 · mantenimiento *(implícita)* | `2x(5x30"Z6 r=45")R=3'Z1` | `Bloque #185` | **Series de 30" en Z6** |
| 55 | Z7 · progresión *(implícita)* | `3x200 Z7 r=2'` | `Bloque #538` | **Doscientos en Z7** |
| 56 | Z8 · genérico *(implícita)* | `2x(3x100Z8 r=2')R=5'Z1` | `Bloque #287` | **Cien metros en Z8** |

> ⚠️ **Colisión #38 / #39.** Carrera Z3 activar y Z3 mantenimiento hacen **exactamente lo mismo**
> (`20x(1'Z3+3'Z1)` y `10x(1'Z3+3'Z1)`): misma forma, mitad de dosis. Si el título dice qué se
> hace, ambos se llaman igual y la insignia de objetivo los separa. Es coherente con su regla,
> pero **es decisión suya**: si prefiere distinguirlos en el texto, la alternativa mínima sería
> `Minutos de Z3 alternados con Z1` vs `… (dosis corta)`.

### Lo que me niego a nombrar — 4 casos

| Coordenada | Bloques | Motivo |
|---|---:|---|
| Ciclismo Z5 · mantenimiento | 1 | Ningún nivel tiene notación |
| Natación Z5 · activar | 10 | Ningún nivel tiene notación |
| Natación Z5 · mantenimiento | 10 | Ningún nivel tiene notación |
| Natación Z5 · progresión | 0 | Fila de familia sin ningún bloque |

En total **27 bloques de 502 no tienen ninguna descripción en `workouts`**. No hay nada que leer:
inventarles un título sería adornar un hueco. La columna Z5 de natación está esencialmente vacía
de contenido, y eso es un hallazgo por sí mismo.

---

## 6. Cobertura

| | |
|---|---|
| Ciclismo | **15/15 familias** — completo |
| Natación | **18/18 grupos** (15 familias + 2 implícitas + 1 vacía) — completo |
| Carrera | **23/23 grupos** (13 familias + 10 implícitas) — completo |
| **Total** | **56 grupos de coordenada = los 502 bloques** |

Coste de IA: **$0**. No hice ninguna llamada al modelo: 56 títulos con la notación delante
caben en el propio razonamiento, y una llamada por familia habría añadido gasto sin añadir
criterio. Presupuesto de ~$2 sin tocar.

## 7. Si acepta la propuesta, el orden de trabajo

1. **Una línea de código arregla lo que él está mirando**: añadir `"name"` al SELECT de
   `app/(app)/library/blocks/[blockId]/page.tsx:175` y pasar `b.name` como tercer argumento en
   la 252. El bloque 512 pasaría de 1294 caracteres de nota a `Z3 · desarrollo_activar · N3`.
   Feo, pero ya no es una nota de migración.
2. **Unificar el cómputo**: que `extractDisplayName` sea el único, y que absorba lo que el mapa
   ya hace bien (descartar `Z·obj·N`, recortar ` N10`) más el respaldo a `family.name`.
3. **Aplicar los títulos** de la tabla de arriba sobre `workout_families.name`
   (`supabase/migrations/PROPUESTA_NO_APLICADA_titulos_por_familia.sql`).
4. **Crear las 12 familias implícitas** para que los 114 bloques huérfanos tengan dónde colgar
   el título.
5. Limpiar `workout_blocks.name` de los patrones A y C (166 bloques) para que no tapen al de la
   familia — y dejar de escribir `Z·obj·N` en `lib/library/catalog-cell-core.ts:441` y `:535`.
