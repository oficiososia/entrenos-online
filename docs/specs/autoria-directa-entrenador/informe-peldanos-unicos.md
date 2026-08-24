# Informe: peldaños únicos y parciales del catálogo

> [!IMPORTANT]
> **Sus cifras son una FOTO del 2026-08-01, no el estado de hoy.** Entonces contaba **411
> bloques en 45 columnas**; el censo del 2026-08-21 cuenta **502**. Todas las cuentas de aquí
> —los 243 intocables, los 90 a retirar, y sobre todo las filas **PENDIENTE-PLOMERÍA** y
> **PENDIENTE-CONTENIDO**— hay que remedirlas antes de actuar sobre ellas: varias de esas
> columnas se cerraron después (ver los `cierre-columna-*.md` de este mismo directorio).
>
> **Lo que no caduca es su criterio**: la clasificación en intocable / retirar /
> simple-por-niveles / escalera, y el porqué de cada una. Eso es la procedencia de decisiones
> que ya se ejecutaron. *Anotado el 2026-08-24.*

> Encargo del coach. Fuente de datos: Supabase (proyecto `nlxoxzvtykvjuzbwkubs`),
> solo lectura, vía `workout_blocks` / `workouts` / `workout_families` /
> `workout_assignments`. Criterios de doctrina: `doctrina-escalera.md` (§2 ley
> dura, §3 repertorio, §1 los dos ejes nivel/peldaño). No se ha tocado la BD.

## 0. Resumen ejecutivo

### Conteos por decisión propuesta

| Decisión propuesta | Bloques | Columnas |
|---|---:|---:|
| Ya con escalera completa (**INTOCABLE**, de Borja) | 243 | 26 |
| **RETIRAR** — filler autogenerado, sin dato de origen | 90 | 9 |
| **SIMPLE-POR-NIVELES** — entreno simple que escala por nivel, no necesita escalera semanal | 28 | 3 (+2 parcialmente, ver nota) |
| **ESCALERA** — completar peldaños con el agente peldañista | 16 | 4 (2 completas + 2 solo en N10) |
| **PENDIENTE-PLOMERÍA** — el contenido YA existe arriba, falta ejecutar la propagación de familia | 13 | 2 |
| **PENDIENTE-CONTENIDO** — vacío total, no hay ninguna semilla que propagar | 21 | 3 |
| **Total catálogo** | **411** | **45** |

Nota: `carrera/Z3/desarrollo_activar` y `carrera/Z3/mantenimiento` están "partidas":
los niveles N1–N9 (9 bloques cada una) van a SIMPLE-POR-NIVELES, y su nivel N10
(1 bloque cada una, ya con un principio de escalera real) va a ESCALERA. Por eso
aparecen contadas en ambos grupos.

Los 411 bloques y 45 columnas cuadran exactamente con el inventario completo del
catálogo (disciplina=gimnasio no tiene ningún bloque hoy, fuera de alcance).

### Los 10 casos de menor confianza (para revisar primero)

1. **`ciclismo/Z5/mantenimiento`** (block 84) — único bloque de toda la columna,
   vacío, sin hermanos ni escalera de referencia. No hay ninguna señal para
   decidir nada. Confianza **baja**.
2. **`natación/Z5/desarrollo_activar`** (10 bloques, 53-62) — vacío total,
   incluso el nivel canónico N10 no tiene contenido. Confianza **baja**.
3. **`natación/Z5/mantenimiento`** (10 bloques, 73-82) — idéntico al anterior.
   Confianza **baja**.
4. **`natación/Z5/desarrollo_habilidad`** y **`natación/Z6/mantenimiento`** — mi
   diagnóstico de causa raíz (`scaling_rule` nulo + `level_locked=true` de
   fábrica bloqueando `propagateFamily`) es lectura de código estático, no
   confirmada contra logs de ejecución real. Confianza **media** en el
   diagnóstico técnico.
5. **`carrera/Z8/mantenimiento`** (8 bloques, 295-302) — notación en
   **segundos**, no en metros, lo que contradice la regla de dimensión de la
   doctrina (§2.7: carrera Z4/Z6/Z8 va en metros); el `target_duration_seconds`
   guardado (30-60s) es incoherente con la duración real del entreno (varios
   minutos). Confianza **media-baja** en que `vi10` sea de verdad el techo.
6. **`natación/Z8/mantenimiento`** (6 bloques, 261-266) — las 3 filas existentes
   (`vi1-3`) probablemente haya que **renumerarlas hacia arriba** (8-10) si se
   completa la escalera, porque la pieza `vi3` ya toca el tope de zona (75 m) —
   no es solo "rellenar huecos por debajo". Confianza **media**.
7. **`natación/Z3/desarrollo_activar`** (10 bloques) — `vi1=vi2` duplicado
   exacto en las 10 filas; la posición final propuesta (`vi10`) es una
   convención mía una vez decidido "simple-por-niveles", no una señal dura (Z3
   no tiene tope codificado en doctrina, confianza ya media de por sí).
   Confianza **media**.
8. **Bloque 512** (natación Z3, nivel 3) — la `description` dice literalmente
   `"crol"`, pero el `structure` real es un `8x100Z3 c/1'45"` coherente con la
   progresión de la columna (6,7,**8**,9,10…). Probable defecto de
   transcripción nunca corregido. Confianza **media** en que sea un caso
   aislado (no auditué el resto del catálogo buscando descripciones huérfanas).
9. **`carrera/Z3` nivel 10** (bloques 10 y 20) — decidir si completar `vi1-4`
   con el agente peldañista o dejarlo como "vitrina" de variedad en el nivel
   más alto es preferencia de diseño del coach, no una señal dura. Confianza
   **media**.
10. **Los 90 FILLER** — la clasificación como filler es de confianza **alta**,
    pero tienen **182 asignaciones reales activas** en calendarios de atletas
    hoy. No verifiqué (fuera de alcance de solo-lectura) si "sesión computada"
    (doctrina §2.8) ya está implementada y lista para sustituirlas antes de
    retirar las filas. Confianza **baja** en el impacto de un retiro sin ese
    paso previo.

**Confianza global del informe: media-alta.** La clasificación de procedencia
(FILLER vs BORJA) es de confianza alta en el 100% de los 134 casos que el coach
pidió auditar — no quedó ningún caso genuinamente "dudoso" entre esas dos
categorías (ver §7.1). La incertidumbre real está en (a) las 34 columnas vacías
que nadie había mencionado y (b) las decisiones de diseño (ESCALERA vs
SIMPLE-POR-NIVELES) que son preferencia del coach, no hechos verificables.

### Hallazgo inesperado — 34 bloques sin ningún contenido

Además de los 243 + 134 = 377 bloques que describía el encargo, hay **34
bloques más** (`workout_blocks` sin ninguna fila en `workouts`) repartidos en 5
columnas, todas de natación Z5/Z6 y un caso suelto de ciclismo Z5. No son
filler (no tienen texto) ni son Borja (no tienen texto): están genuinamente
vacíos. Ver §6 para el detalle y la causa raíz encontrada (motor de propagación
de familias nunca ejecutado).

---

## 1. Método

1. Cada **bloque** (`workout_blocks`) es un nivel (N1-N10) de una **columna**
   = `(discipline_id, zone_id, objective_id)`. Cada **peldaño** es una fila de
   `workouts` con su `variation_index` (`vi`, 1-10) dentro del bloque.
2. Clasifiqué cada bloque por nº de peldaños: `ESCALERA_COMPLETA` (≥8),
   `PARCIAL` (2-7), `ÚNICO_ALTO` (1, en `vi≥8`), `ÚNICO_BAJO` (1, en `vi=1`),
   `SIN_WORKOUTS` (0) — los conteos cuadran exactamente con los que dio el
   coach (243/18/26/90) más el hallazgo de los 34 vacíos.
3. Procedencia: leí el texto literal (`workouts.description`) y, donde hacía
   falta, el `structure` (jsonb ya parseado) de cada bloque problemático,
   crucé con el rango de `block_id`, y validé contra §2 y §3 de la doctrina
   (topes de tramo continuo, dimensión de prescripción, repertorio por zona).
4. Detector de peldaño: para cada bloque Borja único o parcial anoté nº de
   repeticiones, tramo continuo (vs. el tope de su zona en §2.1), presencia de
   macro-descanso (`R'=`/`r=`), y si es compuesto/pirámide — con eso propongo
   posición 1-10 y confianza, aplicando el default del coach ("el único va
   arriba") salvo que las señales contradigan.
5. Comillas tipográficas normalizadas a rectas para legibilidad; el contenido
   es literal.

---

## 2. Panorama completo (411 bloques / 45 columnas)

| Bucket | Bloques | Columnas afectadas |
|---|---:|---:|
| `ESCALERA_COMPLETA` | 243 | 26 |
| `PARCIAL` | 18 | 4 |
| `ÚNICO_ALTO` (vi 8-10) | 26 | 3 |
| `ÚNICO_BAJO` (vi 1) | 90 | 9 |
| `SIN_WORKOUTS` | 34 | 5 |
| **Total** | **411** | **45** |

De las 26 columnas ya "buenas", 4 tienen además un hueco de **niveles** (no de
peldaños) que no pedía este informe pero que cito porque la propia doctrina
los señala (§5.5): `ciclismo/Z4/desarrollo_activar` y
`ciclismo/Z4/mantenimiento` solo tienen el nivel N10 (coincide exactamente con
"bici Z4: solo 2 bloques" del doctrina); `carrera/Z8/desarrollo_generico` y
`natación/Z8/desarrollo_generico` solo cubren niveles altos (3-10 y 5-10). No
lo desarrollo más — está fuera del alcance de "peldaño único", es un hueco de
nivel, no de escalera.

---

## 3. FILLER autogenerado — 9 columnas, 90 bloques → **RETIRAR**

Patrón 100% formuláico: `"N' continuo ZX"` (carrera/ciclismo, minutos) o
`"Nm continuo ZX"` (natación, metros), progresión aritmética casi perfecta
nivel a nivel, `structure_status='manual'`, `source=null`, sin macro-descanso,
sin repeticiones, sin nombre ni notas de bloque. Coincide exactamente con la
doctrina §2.8: *"Z1/Z2 (y en gran parte Z3): SIN escalera de catálogo […] Los
bloques-relleno 'continuo' de 1 peldaño se retiran del catálogo."*

**Señal de rango de ids**: los 90 bloques ocupan exactamente el rango
`block_id 395-511` (90 de los 117 ids de ese tramo; ningún bloque Borja
comparte ese rango — el siguiente bloque real, natación Z3, empieza en 512).
Inserción por lote, diferenciada del resto del catálogo.

| Columna | Nivel 1 (texto) | Nivel 10 (texto) | Paso |
|---|---|---|---|
| carrera / Z1 / desarrollo_activar | `30' continuo Z1` | `60' continuo Z1` | +30' en 9 niveles |
| carrera / Z2 / desarrollo_generico | `43' continuo Z2` | `85' continuo Z2` | +42' |
| carrera / Z2 / desarrollo_progresion | `68' continuo Z2` | `135' continuo Z2` | +67' |
| ciclismo / Z1 / desarrollo_activar | `43' continuo Z1` | `85' continuo Z1` | +42' |
| ciclismo / Z2 / desarrollo_generico | `85' continuo Z2` | `170' continuo Z2` | +85' |
| ciclismo / Z2 / desarrollo_progresion | `135' continuo Z2` | `270' continuo Z2` | +135' |
| natación / Z1 / desarrollo_activar | `1500m continuo Z1` | `3000m continuo Z1` | +1500m |
| natación / Z1 / desarrollo_progresion | `2400m continuo Z1` | `4800m continuo Z1` | +2400m |
| natación / Z2 / desarrollo_generico | `2000m continuo Z2` | `4000m continuo Z2` | +2000m |

**Propuesta**: RETIRAR, sustituir por sesión computada (zona + duración
derivada del presupuesto semanal, doctrina §2.8). **Antes de borrar filas**:
estos 90 bloques tienen hoy **182 asignaciones reales** en calendarios de
atletas (solo 8 workouts distintos de los 90 concentran ese uso). Retirarlos
sin que la sesión computada esté sirviendo ya esas 182 asignaciones dejaría
huecos reales en planes activos — no es un cambio inocuo de catálogo muerto.

---

## 4. BORJA real — columnas con peldaño único o parcial (detector)

Ninguno de estos 5 columnas quedó "dudoso": todas tienen notación reconocible
del entrenador (abreviaturas, `c/`, `r=`, `R'=`, distancias/tiempos con zona
pegada) y encajan con el repertorio de doctrina §3.

### 4.1 `carrera / Z3 / desarrollo_activar` — niveles 1-9 únicos, N10 parcial

| Nivel | vi actual | Texto | Repes | Tramo continuo | Compuesto | Posición propuesta | Confianza | Motivo |
|---|---|---|---:|---|---|---|---|---|
| N1 | 10 | `7000Z3` | 0 | 7000m (todo el volumen) | no | **mantener (vi10)** | Alta | 0 repes = máxima continuidad = techo del peldaño por definición (§1) |
| N2 | 10 | `8000Z3` | 0 | 8000m | no | mantener | Alta | ídem |
| N3 | 10 | `9000Z3` | 0 | 9000m | no | mantener | Alta | ídem — cita textual de doctrina §3 como ejemplo de "sesión-límite" |
| N4 | 10 | `11000Z3` | 0 | 11000m | no | mantener | Alta | ídem |
| N5 | 10 | `13000Z3` | 0 | 13000m | no | mantener | Alta | ídem |
| N6 | 10 | `15000Z3` | 0 | 15000m | no | mantener | Alta | ídem |
| N7 | 10 | `17000Z3` | 0 | 17000m | no | mantener | Alta | ídem |
| N8 | 10 | `19000Z3` | 0 | 19000m | no | mantener | Alta | ídem |
| N9 | 10 | `21000Z3` | 0 | 21000m | no | mantener | Alta | ídem |
| N10 (block 10) vi5 | 5 | `2x(10+8+6+4+2'Z3 r=3'Z1)r=2'Z1` | pirámide anidada×2 | tramo máx. ~10' | sí (pirámide) | mantener | Alta | máxima fragmentación de las 6 filas existentes → posición baja consistente |
| N10 vi6 | 6 | `10+9+8+7+6+5+4+3+2+1' r=3'Z1` | 10 tramos en cadena | tramo máx. 10' | sí (escalera descendente) | mantener | Media | orden vi5/vi6 es "toque", no regla dura |
| N10 vi7 | 7 | `8x(6'Z3+4'Z1)` | 8 | 6' | sí | mantener | Alta | 8 repes, descanso fijo — coherente con vi7<vi8<vi9 |
| N10 vi8 | 8 | `8x(7'Z3+3'Z1)` | 8 | 7' | sí | mantener | Alta | mismo nº repes, sube trabajo/baja descanso = un peldaño más duro que vi7 |
| N10 vi9 | 9 | `8x(8'Z3+2'Z1)` | 8 | 8' | sí | mantener | Alta | ídem, el más duro del trío de 8 repes |
| N10 vi10 | 10 | `80'Z3` | 0 | 80' continuo | no | mantener | Alta | 0 repes = techo, coherente con el resto del catálogo |

**Huecos** `vi1-4` de N10: no existen. Si se decide completar la escalera,
el agente peldañista debería proponerlos **más fragmentados** que `vi5`
(más repeticiones dentro de la pirámide o tramos más cortos) — no tengo señal
dura para la forma exacta, es justo el "toque" que la doctrina reserva al
agente (§4).

### 4.2 `carrera / Z3 / mantenimiento` — mismo patrón, dosis a la mitad

Idéntica estructura que 4.1 en las dos disciplinas del hallazgo (misma
progresión de forma, distinto volumen — coherente con "mantenimiento" pidiendo
menos que "desarrollo_activar" en la misma zona/nivel).

| Nivel | vi actual | Texto | Posición propuesta | Confianza | Motivo |
|---|---|---|---|---|---|
| N1 | 10 | `3000Z3` | mantener | Alta | 0 repes, techo |
| N2 | 10 | `4000Z3` | mantener | Alta | ídem |
| N3 | 10 | `4000Z3` (repetido) | mantener | Alta | valor repetido de N2→N3 es irregularidad orgánica (no formulaica) — refuerza que es Borja, no filler |
| N4 | 10 | `5000Z3` | mantener | Alta | 0 repes |
| N5 | 10 | `6000Z3` | mantener | Alta | ídem |
| N6 | 10 | `7000Z3` | mantener | Alta | ídem |
| N7 | 10 | `8000Z3` | mantener | Alta | ídem |
| N8 | 10 | `9000Z3` | mantener | Alta | ídem |
| N9 | 10 | `10000Z3` | mantener | Alta | ídem |
| N10 (block 20) vi5 | 5 | `10+8+6+4+2'Z3 r=3'Z1` | mantener | Alta | pirámide simple, máx. fragmentación de la fila |
| N10 vi6 | 6 | `7+6+5+4+3+2+1' r=2'Z1` | mantener | Media | orden vi5/vi6 es toque |
| N10 vi7 | 7 | `4x(6'Z3+4'Z1)` | mantener | Alta | 4 repes (mitad que activar) |
| N10 vi8 | 8 | `4x(7'Z3+3'Z1)` | mantener | Alta | sube trabajo/baja descanso |
| N10 vi9 | 9 | `4x(8'Z3+2'Z1)` | mantener | Alta | ídem, techo del trío |
| N10 vi10 | 10 | `40'Z3` | mantener | Alta | continuo, techo |

### 4.3 `carrera / Z8 / mantenimiento` — 8 bloques únicos, niveles 3-10

| Nivel | vi actual | Texto | Repes | Descanso | Posición propuesta | Confianza | Motivo |
|---|---|---|---:|---|---|---|---|
| N3 | 10 | `6x10" prog a Z8 r=2'` | 6 | fijo r=2' | mantener (con reserva) | Media | 6 repes = fragmentación moderada, no el 0-repes típico de un techo limpio |
| N4 | 10 | `6x10" prog a Z8 r=2'` | 6 | fijo r=2' | mantener | Media | ídem |
| N5 | 10 | `6x10" prog a Z8 r=2'` | 6 | fijo r=2' | mantener | Media | ídem |
| N6 | 10 | `6x10" prog a Z8 r=2'` | 6 | fijo r=2' | mantener | Media | ídem |
| N7 | 10 | `6x20" prog a Z8 r=2'` | 6 | fijo r=2' | mantener | Media | escala por NIVEL (10"→20") no por peldaño |
| N8 | 10 | `6x20" prog a Z8 r=2'` | 6 | fijo r=2' | mantener | Media | ídem |
| N9 | 10 | `6x20" prog a Z8 r=2'` | 6 | fijo r=2' | mantener | Media | ídem |
| N10 | 10 | `6x20" prog a Z8 r=2'` | 6 | fijo r=2' | mantener | Media | ídem |

**Alerta de dimensión**: la doctrina (§2.7) exige que carrera Z4/Z6/Z8 vaya en
**metros**; esta columna está en **segundos** (10"-20" por repetición), y el
`target_duration_seconds` guardado (30-60s) no cuadra con la duración real del
entreno completo (6 repes + 5 descansos de 2' ≈ 11-12 min). Recomiendo que el
coach confirme si esta columna es una excepción deliberada (series cortas de
técnica/potencia) antes de usarla como semilla de una escalera completa. La
columna hermana `carrera/Z8/desarrollo_generico` SÍ tiene escalera completa
(10/10) en metros — asimetría que sugiere que `mantenimiento` es simplemente
un hueco, no una decisión.

### 4.4 `natación / Z3 / desarrollo_activar` — 10 bloques parciales, vi1=vi2 duplicado

| Nivel | vi1 y vi2 (idénticos) | Repes | Descanso | Posición propuesta | Confianza | Motivo |
|---|---|---:|---|---|---|---|
| N1 (524) | `6x100Z3 c/2'` | 6 | c/2' | consolidar en vi10 | Media | progresión por nivel (repes↑, descanso↓), no hay eje de peldaño real dentro del nivel |
| N2 (525) | `7x100Z3 c/1'50"` | 7 | c/1'50" | consolidar en vi10 | Media | ídem |
| N3 (512) | `crol` (texto) / `8x100Z3 c/1'45"` (structure real) | 8 | c/1'45" | consolidar en vi10 | Media | **description desincronizada del structure** — corregir el texto, el dato real es correcto y sigue la progresión (6,7,**8**,9…) |
| N4 (526) | `9x100Z3 c/1'40"` | 9 | c/1'40" | consolidar en vi10 | Media | progresión por nivel |
| N5 (527) | `10x100Z3 c/1'35"` | 10 | c/1'35" | consolidar en vi10 | Media | ídem |
| N6 (528) | `10x100Z3 c/1'30"` | 10 | c/1'30" | consolidar en vi10 | Media | repes iguales a N5 (10), solo baja el descanso — irregularidad orgánica, no formulaica |
| N7 (529) | `11x100Z3 c/1'20"` | 11 | c/1'20" | consolidar en vi10 | Media | progresión por nivel |
| N8 (530) | `12x100Z3 c/1'15"` | 12 | c/1'15" | consolidar en vi10 | Media | ídem |
| N9 (531) | `13x100Z3 c/1'10"` | 13 | c/1'10" | consolidar en vi10 | Media | ídem |
| N10 (532) | `14x100Z3 c/1'5"` | 14 | c/1'5" | consolidar en vi10 | Media | ídem, techo de la columna |

**Duplicado exacto `vi1=vi2` en las 10 filas** — higiene de datos: recomiendo
quedarse con una sola fila por nivel (propongo `vi10`, por convención con el
resto del catálogo) y borrar la copia. Distancia fija en 100m — no hay tope de
zona codificado para Z3 con el que contrastar (doctrina confianza media, solo
Fuente A).

### 4.5 `natación / Z8 / mantenimiento` — 6 bloques parciales, niveles 5-10

Niveles 5-8 comparten **exactamente** las mismas 3 filas; niveles 9-10
comparten otras 3, ligeramente más duras. Es un diseño por "bandas de nivel",
no un olvido — lo señalo porque es distinto del resto del catálogo (1
texto/nivel) pero es coherente.

| Nivel | vi | Texto | Repes | Distancia/repe | Descanso | Posición propuesta | Confianza | Motivo |
|---|---|---|---:|---|---|---|---|---|
| N5-N8 (261-264) | 1 | `6x25 c/1'` (N5-7) / `8x25 c/1'` no, ver nota¹ | 6 | 25m | c/1' | **subir a vi8** | Media | más fragmentado del trío → aun así, no es el más bajo posible de una escalera de 10 |
| N5-N8 | 2 | `3x50 c/2 Z8` | 3 | 50m | c/2' | **subir a vi9** | Media | intermedio |
| N5-N8 | 3 | `3x75 c/3 Z8` | 3 | **75m = tope de zona Z8 nado (§2.1)** | c/3' | **subir a vi10** | Alta | toca el tope exacto → es el techo real, no debería quedarse en la posición 3 |
| N9-N10 (265-266) | 1 | `8x25 c/1'` | 8 | 25m | c/1' | subir a vi8 | Media | más repes que N5-8 → nivel más alto exige más volumen, coherente |
| N9-N10 | 2 | `4x50 c/1:45 Z8` | 4 | 50m | c/1:45 | subir a vi9 | Media | intermedio |
| N9-N10 | 3 | `3x75 c/2:45 Z8` | 3 | 75m (tope) | c/2:45 | subir a vi10 | Alta | toca el tope, descanso más corto que N5-8 = más duro, coherente con nivel más alto |

¹ Nivel N5=block 261, N6=262, N7=263, N8=264 — las 4 filas literalmente
idénticas.

**Hallazgo del detector**: esto NO es "rellenar huecos por debajo de vi3".
Como `vi3` ya toca el tope de zona (75m), las 3 filas existentes deberían
**renumerarse hacia arriba** (8-10) y el agente peldañista tendría que crear
`vi1-7` **más fragmentados** que el actual `vi1` (más repeticiones de 25m,
p.ej. 10x25, 12x25) para llenar la parte baja de la escalera. Zona de
confianza alta en el repertorio (Z8 nado = "arquitectura del descanso",
doctrina §3, doble fuente) pero media en el renumerado exacto.

---

## 5. Decisión por columna — resumen consolidado

| Columna | Bloques | Procedencia | Decisión propuesta |
|---|---:|---|---|
| carrera/Z1/desarrollo_activar | 10 | FILLER | RETIRAR |
| carrera/Z2/desarrollo_generico | 10 | FILLER | RETIRAR |
| carrera/Z2/desarrollo_progresion | 10 | FILLER | RETIRAR |
| ciclismo/Z1/desarrollo_activar | 10 | FILLER | RETIRAR |
| ciclismo/Z2/desarrollo_generico | 10 | FILLER | RETIRAR |
| ciclismo/Z2/desarrollo_progresion | 10 | FILLER | RETIRAR |
| natación/Z1/desarrollo_activar | 10 | FILLER | RETIRAR |
| natación/Z1/desarrollo_progresion | 10 | FILLER | RETIRAR |
| natación/Z2/desarrollo_generico | 10 | FILLER | RETIRAR |
| carrera/Z3/desarrollo_activar (N1-9) | 9 | BORJA | SIMPLE-POR-NIVELES |
| carrera/Z3/desarrollo_activar (N10) | 1 | BORJA | ESCALERA (completar vi1-4, opcional) |
| carrera/Z3/mantenimiento (N1-9) | 9 | BORJA | SIMPLE-POR-NIVELES |
| carrera/Z3/mantenimiento (N10) | 1 | BORJA | ESCALERA (completar vi1-4, opcional) |
| carrera/Z8/mantenimiento | 8 | BORJA (confirmar dimensión) | ESCALERA (recomendado; columna hermana ya completa) |
| natación/Z3/desarrollo_activar | 10 | BORJA | SIMPLE-POR-NIVELES (+ dedupe vi1/vi2, + fix texto N3) |
| natación/Z8/mantenimiento | 6 | BORJA | ESCALERA (renumerar 8-10 + rellenar 1-7) |
| ciclismo/Z5/mantenimiento | 1 | vacío, sin origen | PENDIENTE-CONTENIDO |
| natación/Z5/desarrollo_activar | 10 | vacío, sin origen | PENDIENTE-CONTENIDO |
| natación/Z5/mantenimiento | 10 | vacío, sin origen | PENDIENTE-CONTENIDO |
| natación/Z5/desarrollo_habilidad | 6 (+4 ya completas) | vacío, con semilla arriba | PENDIENTE-PLOMERÍA |
| natación/Z6/mantenimiento | 7 (+3 ya completas) | vacío, con semilla arriba | PENDIENTE-PLOMERÍA |

Criterio aplicado en la columna "Decisión": zonas con mecánica rica (Z4-Z8,
repertorio doctrina §3) → ESCALERA cuando hay contenido Borja parcial que
aprovechar; continuos aeróbicos/sesiones-límite (Z1-Z3) → SIMPLE-POR-NIVELES,
salvo que no exista ningún dato de origen (→ PENDIENTE-CONTENIDO) o exista
pero no esté propagado (→ PENDIENTE-PLOMERÍA).

---

## 6. Hallazgo no pedido: 34 bloques sin contenido (`SIN_WORKOUTS`)

No forman parte de los 134 "peldaños únicos" del encargo (no tienen ni una
fila en `workouts`), pero aparecieron al hacer el inventario completo y son,
si acaso, más urgentes: un atleta al que le tocara esa celda hoy no tendría
sesión ninguna.

| Columna | Bloques vacíos | Bloques con contenido | Causa raíz encontrada |
|---|---:|---:|---|
| ciclismo/Z5/mantenimiento | 1 (N10, único nivel que existe) | 0 | familia con 1 solo bloque, sin semilla nunca creada |
| natación/Z5/desarrollo_activar | 10 (N1-N10) | 0 | familia sin `scaling_rule`; ni siquiera el canónico tiene texto |
| natación/Z5/mantenimiento | 10 (N1-N10) | 0 | ídem |
| natación/Z5/desarrollo_habilidad | 6 (N1-N6) | 4 (N7-N10, escalera Borja real y rica) | `scaling_rule` nulo + `level_locked=true` en los huecos |
| natación/Z6/mantenimiento | 7 (N1-N7) | 3 (N8-N10, escalera Borja real y rica) | ídem |

**Diagnóstico técnico** (leyendo `lib/library/propagate-family.ts` y
`docs/specs/familia-propagacion-niveles/design.md`): las 5 familias
correspondientes tienen `workout_families.scaling_rule = NULL`. Según el
propio motor, si la familia no tiene `scaling_rule` calibrada,
`propagateFamily` **aborta sin escribir nada**. Y aunque se calibrara la
regla, los 34 bloques vacíos ya están `level_locked = true` (puesto así por la
migración retroactiva de familias, que bloquea "todo por defecto para no pisar
trabajo del coach" — `design.md` §7.1) — con lo cual el motor los saltaría
igualmente (`level_locked → SALTAR`, ver `propagate-family.ts`). Es decir: **el
contenido de N7-N10 (natación Z5 habilidad) y N8-N10 (natación Z6
mantenimiento) ya existe y es de calidad** (notación Borja completa, con `C/`,
`R=`, compuestos — encaja con doctrina §3 "Z6 nado: arquitectura del
descanso"), pero nunca se propagó hacia abajo porque falta calibrar la regla Y
desbloquear los niveles vacíos antes de ejecutar la propagación. Para
`ciclismo/Z5/mantenimiento` y los dos `natación/Z5/…` totalmente vacíos no hay
ningún atajo: no existe ninguna semilla, hace falta autoría nueva del coach.

---

## 7. Notas y límites

### 7.1 Sobre "dudoso"

El encargo pedía marcar como DUDOSO lo que no encajara claramente. No
encontré ningún bloque de los 134 cuya procedencia quedara genuinamente
indeterminada entre FILLER y BORJA: el patrón textual (formuláico vs.
notación real), el rango de `block_id` (395-511 puro filler, sin excepciones)
y el cruce con `structure` fueron suficientes en el 100% de los casos. El
único candidato real a "dudoso" (bloque 512, `"crol"`) se resolvió consultando
`structure`: es BORJA real con un defecto cosmético de transcripción en la
`description`, no un bloque roto.

### 7.2 Fuera de alcance (mencionado de pasada, no analizado a fondo)

- Huecos de **nivel** (no de peldaño) ya citados por la propia doctrina §5.5:
  `ciclismo/Z4` (solo N10 existe, en ambos objetivos) y los techos altos de
  `carrera/Z8/desarrollo_generico` (N3-N10) y `natación/Z8/desarrollo_generico`
  (N5-N10).
- No comprobé si "sesión computada" (§2.8) está ya implementada en el motor de
  generación — es la condición previa para poder ejecutar el RETIRAR de §3 sin
  romper las 182 asignaciones activas.
- No audité el resto de las 243 columnas "buenas" buscando más
  `description`/`structure` desincronizados como el del bloque 512.

### 7.3 Ficheros y tablas consultadas

`workout_blocks`, `workouts`, `workout_families`, `workout_assignments`,
`disciplines`, `zones`, `objectives`, `athlete_levels` (proyecto Supabase
`nlxoxzvtykvjuzbwkubs`, solo lectura) · `docs/specs/autoria-directa-entrenador/doctrina-escalera.md`
· `docs/specs/familia-propagacion-niveles/design.md` ·
`lib/library/propagate-family.ts`.
