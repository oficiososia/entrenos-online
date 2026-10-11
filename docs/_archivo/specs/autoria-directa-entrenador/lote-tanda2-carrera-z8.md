# Lote tanda 2 — peldaños de carrera Z8 / mantenimiento (agente peldañista)

> **v2 — la v1 se descartó.** El juez la rechazó: la escalera estaba
> **invertida** (yo había tratado la única fila existente como techo/vi10 y
> generado 1-9 por debajo añadiendo anidamiento) y el anidamiento `Nx(Mx…)`
> no tiene precedente a esta escala de dosis. Verificación SQL del juez sobre
> la familia hermana `desarrollo_generico` (bl.287-294, escaleras completas de
> Borja): la fila existente es **estructuralmente el vi1 (suelo)**, no el
> vi10. Esta versión renumera y regenera desde cero calcando la mecánica real
> de esa hermana. Encargo original, doctrina y contexto de solo-lectura igual
> que v1 — ver [`doctrina-escalera.md`](../../../specs/autoria-directa-entrenador/doctrina-escalera.md) y
> [`informe-peldanos-unicos.md`](informe-peldanos-unicos.md) §4.3. Modelo:
> escaleras reales bl.287-294 (no ya 5N.x/4N.x — esos son de OTRA escala de
> dosis, ver duda 2 de la v1, confirmada por el juez).

## Identificación verificada por SQL

| Bloque | Nivel | Familia | canonical_block_id | Fila existente (ahora vi1) | Trabajo intervalo | `level_locked` | Asignaciones activas |
|---|---|---|---|---|---|---|---|
| 295 | N3 | `1b5f1c92-…` "Mantenimiento · Carrera Z8" | 302 | `6x10" prog a Z8 r=2’` | 60″ | true | 0 |
| 296 | N4 | ídem | 302 | `6x10" prog a Z8 r=2’` | 60″ | true | 0 |
| 297 | N5 | ídem | 302 | `6x10" prog a Z8 r=2’` | 60″ | true | 0 |
| 298 | N6 | ídem | 302 | `6x10" prog a Z8 r=2’` | 60″ | true | 0 |
| 299 | N7 | ídem | 302 | `6x20"prog a Z8 r=2’`* | 120″ | true | 0 |
| 300 | N8 | ídem | 302 | `6x20"prog a Z8 r=2’`* | 120″ | true | 0 |
| 301 | N9 | ídem | 302 | `6x20"prog a Z8 r=2’`* | 120″ | true | 0 |
| 302 | N10 | ídem (canónico) | 302 | `6x20"prog a Z8 r=2’`* | 120″ | true | 0 |

\* verbatim de BD sin espacio antes de "prog"; en las filas generadas uso
espacio por legibilidad. Verifiqué `workout_assignments` para los 8 bloques:
**0 asignaciones activas hoy** — renumerar vi10→vi1 no rompe nada en calendarios
reales.

**Molde real (familia hermana `desarrollo_generico`, misma disciplina/zona,
escaleras 1-10 completas de Borja)** — releído por SQL para esta versión:

```
bl.287 (N3, total 60") — mismo total que 295-298:
vi1  6x10"Z8 r=2’               vi6  30"Z8 r=3’+2x15"Z8 r=2’
vi2  20"Z8 r=2’+4x10"Z8 r=2’    vi7  2x30"Z8 R=3’
vi3  2x20"Z8 r=2’+2x10"Z8 r=2’  vi8  40"Z8 r=3’+20"Z8
vi4  3x20"Z8 r=2’               vi9  45"Z8 r=3’+15"Z8
vi5  30"Z8 r=3’+3x10"Z8 r=2’    vi10 60"Z8   ← continuo íntegro, sin fragmentar

bl.291 (N7, total 600m) — mismo NIVEL que 299-302, escala de dosis 5x mayor:
vi2  2x(3x100Z8 r=2’)R=5’Z1     vi7  3x200Z8 R=5’
vi3  6x100Z8 R=2’               vi8  300Z8 R=7’+3x100Z8 r=2’
vi4  200Z8 r=3’+4x100Z8 r=2’    vi9  300Z8 R=7’+200Z8 R=3’+100Z8
vi5  4x150Z8 R=3’               vi10 2x300Z8 R=6’  ← NUNCA llega a 1 pieza
vi6  2x(200Z8 r=3’+100Z8)R=4’

bl.294 (N10, total 1000m):
vi7  2x400Z8 R=7’   vi9  500Z8 R=8’+300Z8 R=5’+200Z8
vi8  500Z8 R=8’+5x100Z8 r=2’   vi10 2x500Z8 R=8’  ← tampoco llega a 1 pieza
```

**Dos lecturas clave que fijan la mecánica de esta v2:**

1. **Sin anidamiento a la escala de 60-120″.** `bl.287` (mismo total que
   295-298) NUNCA usa `Nx(Mx…)` — solo lo hace la hermana a partir de 600 m
   (bl.291/294). Confirmado: fuera el anidado.
2. **El descanso CRECE con la pieza (r=2′→3′), no decrece.** Es la ley §2.3
   general (descanso acoplado a la longitud, creciente), no la mecánica R6 de
   macro-descanso-que-se-evapora (esa es de otra escala). El descanso solo
   cae a **cero** cuando la fragmentación colapsa a **una sola pieza real**
   (bl.287 vi10). Cuando el total es demasiado grande para una sola pieza
   (bl.291/294, 600-1000 m), el techo se queda en **2 piezas** con el mayor
   `R=` de toda la escalera — nunca en continuo.

## El matiz "prog a Z8": trabajo de intervalo ≠ tiempo en zona

"Progresivo a Z8" = el atleta acelera DURANTE la pieza hasta tocar Z8 al
final; no está en Z8 el intervalo entero. Esto explica un dato que la v1 dejó
sin resolver: el bloque 295 (N3) tiene `notes='30"'` con un texto de 60″ de
intervalo (6×10″), y los bloques 299-302 declaran `zone_volume_seconds=60`
con 120″ de intervalo (6×20″) — **en los dos casos es exactamente el 50% del
intervalo.** Adopto esa razón (mitad del intervalo = tiempo real en Z8) como
regla constante para las 18 filas generadas, verificada fila a fila: el total
de intervalo queda CLAVADO (60″/120″) y el tiempo en zona resultante también
queda clavado (30″/60″) en las 10 filas de cada banda, sea cual sea el
reparto de piezas. Ver duda 1 — es una regla inferida de solo 2 puntos.

## Bloques 295-298 — carrera / Z8 / mantenimiento / N3-N6 (banda de nivel, total intervalo 60″ / zona 30″)

| vi | Origen | Texto | Piezas | Intervalo | Zona Z8 (≈50%) | Por qué el salto |
|---|---|---|---:|---|---|---|
| 1 | BORJA (**renumerado** de vi10→vi1, texto sin cambios) | `6x10" prog a Z8 r=2’` | 6 | 60″ | 30″ | suelo real: la pieza más corta y más fragmentada de la familia |
| 2 | **GENERADO** | `20" prog a Z8 r=2’ + 4x10" prog a Z8 r=2’` | 5 | 60″ | 30″ | calco de bl.287-vi2: una pieza de 10″ se funde en una de 20″, baja a 5 piezas |
| 3 | **GENERADO** | `2x20" prog a Z8 r=2’ + 2x10" prog a Z8 r=2’` | 4 | 60″ | 30″ | calco de bl.287-vi3: dos piezas de 20″, dos de 10″ |
| 4 | **GENERADO** | `3x20" prog a Z8 r=2’` | 3 | 60″ | 30″ | calco de bl.287-vi4: las 10″ desaparecen, todo a 20″ |
| 5 | **GENERADO** | `30" prog a Z8 r=3’ + 3x10" prog a Z8 r=2’` | 4 | 60″ | 30″ | calco de bl.287-vi5: aparece la primera pieza de 30″ (bump de descanso r=2′→3′ tras ella), sube a 4 piezas (toque no-monótono, igual que el original) |
| 6 | **GENERADO** | `30" prog a Z8 r=3’ + 2x15" prog a Z8 r=2’` | 3 | 60″ | 30″ | calco de bl.287-vi6: introduce la pieza de 15″ |
| 7 | **GENERADO** | `2x30" prog a Z8 R=3’` | 2 | 60″ | 30″ | calco de bl.287-vi7: primera vez en 2 piezas, simétrico |
| 8 | **GENERADO** | `40" prog a Z8 r=3’ + 20" prog a Z8` | 2 | 60″ | 30″ | calco de bl.287-vi8: 2 piezas ya asimétricas (40+20) |
| 9 | **GENERADO** | `45" prog a Z8 r=3’ + 15" prog a Z8` | 2 | 60″ | 30″ | calco de bl.287-vi9: asimetría más marcada (45+15) |
| 10 | **GENERADO** | `60" prog a Z8` | 1 | 60″ | 30″ | calco de bl.287-vi10: techo real, una sola pieza continua, sin descanso porque no hay transición |

## Bloques 299-302 — carrera / Z8 / mantenimiento / N7-N10 (banda de nivel, total intervalo 120″ / zona 60″)

| vi | Origen | Texto | Piezas | Intervalo | Zona Z8 (≈50%) | Por qué el salto |
|---|---|---|---:|---|---|---|
| 1 | BORJA (**renumerado** de vi10→vi1, texto sin cambios) | `6x20" prog a Z8 r=2’` | 6 | 120″ | 60″ | suelo real, ×2 la pieza de la banda N3-N6 |
| 2 | **GENERADO** | `40" prog a Z8 r=2’ + 4x20" prog a Z8 r=2’` | 5 | 120″ | 60″ | mismo molde que 295-298-vi2, piezas ×2 |
| 3 | **GENERADO** | `2x40" prog a Z8 r=2’ + 2x20" prog a Z8 r=2’` | 4 | 120″ | 60″ | ídem, ×2 |
| 4 | **GENERADO** | `3x40" prog a Z8 r=2’` | 3 | 120″ | 60″ | ídem, ×2 |
| 5 | **GENERADO** | `60" prog a Z8 r=3’ + 3x20" prog a Z8 r=2’` | 4 | 120″ | 60″ | ídem, ×2 (bump r=2′→3′ igual que la banda baja) |
| 6 | **GENERADO** | `60" prog a Z8 r=3’ + 2x30" prog a Z8 r=2’` | 3 | 120″ | 60″ | ídem, ×2 |
| 7 | **GENERADO** | `2x60" prog a Z8 R=3’` | 2 | 120″ | 60″ | primera vez en 2 piezas, simétrico (ídem ×2) |
| 8 | **GENERADO** | `80" prog a Z8 r=3’ + 40" prog a Z8` | 2 | 120″ | 60″ | 2 piezas asimétricas (ídem ×2) |
| 9 | **GENERADO** | `90" prog a Z8 r=3’ + 30" prog a Z8` | 2 | 120″ | 60″ | asimetría más marcada (ídem ×2) |
| 10 | **GENERADO** | `2x60" prog a Z8 R=6’` | 2 | 120″ | 60″ | **NO continuo** — a esta escala (nivel real 600-1000 m en la hermana) bl.291/294 nunca consolidan a 1 pieza; el techo vuelve a la forma simétrica de vi7 pero con el mayor descanso de toda la escalera (R=6′, calco directo del valor real de bl.291-vi10) |

Notación: 80″=1′20″, 90″=1′30″ — mantengo segundos puros porque ninguna de
las 8 filas de esta familia usa nunca el apóstrofo de minuto (ni siquiera
bl.287-vi10 con 60″), es su convención propia.

---

## Verificación de ley dura (§2 doctrina)

- **Trabajo de intervalo CLAVADO**: 60″ en las 10 filas de 295-298, 120″ en
  las 10 de 299-302 — sumado fila a fila.
- **Tiempo en zona clavado (derivado)**: 30″ / 60″ en las 10 filas de cada
  banda, aplicando el 50% a cada pieza (ver sección del matiz).
- **Reps <30**: máximo 6 en las 20 filas.
- **Tope continuo**: pieza más larga = 90″ (banda alta) / 45″ (banda baja),
  muy por debajo del equivalente temporal de 500 m en Z8.
- **Piezas redondas**: 10/15/20/30/40/45/60/80/90″, todas exactas, 0% de
  desvío sobre el total de cada fila.
- **Descanso creciente con la pieza** (§2.3, no la mecánica de anidado):
  r=2′ (piezas 10-20″) → r=3′/R=3′ (piezas 30-90″) → cero solo cuando
  fragmenta a 1 pieza real (banda baja, vi10) o al máximo (R=6′) cuando el
  total no permite 1 sola pieza (banda alta, vi10).
- **Sin anidamiento**: ninguna fila usa `Nx(Mx…)` — confirmado contra
  bl.287, que a este total tampoco lo usa nunca.
- **Dimensión** (§2.7): 100% segundos/notación temporal en las 20 filas,
  igual que el ancla — no convertí a metros.
- **Zona-relativo** (§2.8): ninguna fila lleva ritmo/pace embebido.
- **Seña de familia**: `"prog a Z8"` preservado verbatim en las 20 filas.

## Dudas para el coach (máx. 5)

1. La regla "50% del intervalo = tiempo en zona" para `"prog a Z8"` sale de
   **solo 2 puntos** (notes='30"' y zone_volume_seconds=60) y la extendí sin
   verificar a piezas nuevas de 15″/30″/40″/45″/60″/80″/90″ — pide confirmarla.
2. El techo de la banda N7-N10 (`2x60" R=6’`, sin continuo íntegro) es mi
   inferencia de que bl.291/294 (600-1000 m, 5-8x más dosis) nunca consolidan
   a 1 pieza — no hay ningún bloque real a 120″ que lo confirme a esta escala
   exacta; la alternativa mecánica sería `120" prog a Z8` continuo (doblar
   literal la banda baja).
3. Las piezas de 80″/90″ no tienen precedente en NINGUNA de las dos familias
   (la hermana ya usa metros desde N7) — son mi extrapolación ×2 de la banda
   N3-N6, no un valor medido.
4. Sigo tratando 295-298 y 299-302 como 2 bandas de nivel con escalera
   idéntica compartida (igual que la hermana en bl.287-290/292-293) — mismo
   supuesto que en v1, no específicamente auditado por el juez en el rechazo.
5. Solo 4 de los 8 bloques (299-302) tienen `zone_volume_seconds` poblado en
   BD; si el coach valida la regla del 50%, podría rellenarse también en
   295-298 (hoy en el campo `notes` como texto libre, no estructurado) como
   parte de la siembra de este mismo lote.

## Cómo se sembraría (sin ejecutar nada)

**Paso 1 — 8 UPDATE (renumerar, texto sin cambios):**
```sql
UPDATE workouts SET variation_index = 1
WHERE block_id IN (295,296,297,298,299,300,301,302) AND variation_index = 10;
```

**Paso 2 — 72 INSERT nuevos** (9 filas vi2-vi10 × 8 bloques; 18 textos únicos,
compartidos entre las 4 réplicas de cada banda). Mismo patrón que el lote
piloto de Z3: `structure` construido a mano, `structure_status='parsed'`,
`peldano_locked=false`, `parent_workout_id=null`, `source='peldanista_tanda2'`.

```jsonc
// bl.295 vi2 — 20" prog a Z8 r=2’ + 4x10" prog a Z8 r=2’
{ "steps": [
    { "type": "interval", "target": { "zone": "Z8" }, "duration_s": 20, "note": "progresivo a Z8" },
    { "type": "rest", "duration_s": 120 },
    { "type": "repeat", "reps": 4, "children": [
        { "type": "interval", "target": { "zone": "Z8" }, "duration_s": 10, "note": "progresivo a Z8" },
        { "type": "rest", "duration_s": 120 }
    ]}
], "version": 1 }

// bl.295 vi10 — 60" prog a Z8 (continuo, sin descanso)
{ "steps": [
    { "type": "interval", "target": { "zone": "Z8" }, "duration_s": 60, "note": "progresivo a Z8" }
], "version": 1 }

// bl.299 vi10 — 2x60" prog a Z8 R=6’ (techo de la banda alta, NO continuo)
{ "steps": [{ "type": "repeat", "reps": 2, "children": [
    { "type": "interval", "target": { "zone": "Z8" }, "duration_s": 60, "note": "progresivo a Z8" },
    { "type": "rest", "duration_s": 360, "target": { "zone": "Z1" } }
]}], "version": 1 }
```

(Nota: el último `rest` de un `repeat` de 2 sobra si no hay pieza después —
al insertar de verdad, recortar el rest final o dejarlo según convención del
parser; el lote piloto de Z3 señaló el mismo detalle para sus ejemplos.)
