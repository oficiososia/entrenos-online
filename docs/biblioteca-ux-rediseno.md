# Rediseño de la UX de la biblioteca — modelo de 3 ejes

> ## ⚠️ AVISO 2026-08-21 — la dirección se construyó; el «qué se elimina» no
>
> Comprobado contra el código: la matriz de cobertura (UX-2) existe
> (`components/library/catalog-map.tsx`), y la pantalla de familia con su escalera
> (UX-3) también (`/library/celda/[disc]/[zone]/[obj]`, `cell-levels-screen.tsx`,
> `block-ladder-view.tsx`).
>
> **El §5 no ocurrió.** Da por huérfanos y a eliminar `ProgressionEditor`,
> `/api/ai/propose-progression`, `resolveBlockFor` y la caché `workout_variations`:
> los cuatro siguen vivos y llamados desde producción. Y `progression_rules` se sigue
> escribiendo desde la UI, al contrario de lo que dice.
>
> Dos cosas que el §4 no recoge: hay una quinta pestaña (transiciones) y una cuarta
> disciplina (gimnasio).
>
> El §4 —el vocabulario **familia · peldaño · sesión · plantilla**— sí sigue siendo la
> nomenclatura buena, y es la razón de conservar este documento.


> Propuesta de rediseño completo de la biblioteca, alineada con el modelo de datos
> ya entendido (nivel / variación-escalera / volumen). Documento para validar antes
> de implementar pantallas.

---

## 1. La premisa: la UX debe reflejar la FAMILIA y su ESCALERA

El catálogo no son "bloques sueltos" — son **familias**:

```
FAMILIA = (disciplina, zona, objetivo, nivel)
  └── ESCALERA = variaciones ordenadas (variation_index)  ← progresión real, datos reales
        peldaño 1: 6×8'  Z4   (fragmentado)
        peldaño 2: 4×12' Z4
        …
        peldaño N: 50'   Z4   (continuo)
```

Tres ejes:
- **NIVEL** (1-10) — magnitud; categoría fija del atleta. *Hoy: invisible al navegar.*
- **VARIACIÓN** — la escalera ordenada; **datos reales** (no se computan). *Hoy: aplanada como "Var 0/1/2".*
- **VOLUMEN** — lo pone el motor. *No es UI de catálogo.*

**La UX debe hacer navegables el nivel y la escalera, que hoy están escondidos.**

---

## 2. Problemas de la UX actual (resumen del inventario)

| # | Problema | Efecto |
|---|---|---|
| G1 | La **escalera** se muestra como lista plana ("Var 0/1/2"), sin orden ni significado | El coach no ve la progresión |
| G2 | El **nivel** no se puede filtrar ni navegar (solo aparece como badge suelto) | No hay vista por nivel |
| G3 | "Bloque" significa **3 cosas** (fila DB / pieza / página detalle) | Confusión conceptual |
| G4 | No hay navegación por **zona × objetivo** (solo disciplina + buscador) | No se ve el catálogo por foco de entreno |
| G5 | La **progresión** vive enterrada en el detalle, y la maquinaria `progression_rules` está huérfana | Esfuerzo en algo que no se usa |
| G6 | Crear pieza pide campos que el coach no sabe en ese momento; el editor de intervalos es una tabla rígida | Fricción al crear |

**Lo que SÍ conservamos:** layout de dos paneles · badges de estructura (`StructureStatusBadge`) · builder de sesión flexible de N bloques · agrupación por disciplina · etiqueta "Canónico".

---

## 3. El rediseño

### 3.1 Navegación: del "tipo × disciplina" a los ejes reales

La barra lateral pasa a filtrar por los ejes de la familia:

```
BIBLIOTECA
  Disciplina:  [Natación] [Bici] [Carrera]        (segmented)
  Zona:        [Z1 … Z8]  (chips)
  Objetivo:    [Mantenimiento · Activar · Habilidad · Progresión]
  Nivel:       [N1 ─────●──── N10]  (slider/rango)
  Buscar:      [_______]
  ───────────────────────────────
  + Nuevo
```

Cualquier combinación filtra el grid. El nivel es por fin un eje de primera clase.

### 3.2 Vista "coverage matrix" (la pantalla estrella)

Una rejilla **zona × nivel** por disciplina, que muestra de un vistazo qué hay y
**dónde están los huecos** (resuelve G2/G4 y hace visible el hueco Z1-Z2):

```
NATACIÓN — nº de peldaños por celda
        N1  N2  N3  N4  N5  N6  N7  N8  N9  N10
  Z1     ·   ·   ·   ·   ·   ·   ·   ·   ·   ·     ← hueco visible
  Z2     ·   ·   ·   ·   ·   ·   ·   ·   ·   ·
  …
  Z6    10  10  10  10  10  10  10  10  10  10     ← lleno
  Z7    10  10  10  10  10  10  10  10  10  10
```

Clic en una celda → abre la **familia** (la escalera de ese (zona, objetivo, nivel)).
La celda vacía es un "+" para crear. *(Esto también guía cuándo rellenar el hueco Z1-Z2.)*

### 3.3 Pantalla de FAMILIA: la escalera como protagonista

Reemplaza el actual detalle de bloque. Muestra la escalera **ordenada y legible**
(datos reales de las variaciones), no la tabla de progression_rules:

```
‹ Natación · Z6 · Habilidad de mantener · N5

ESCALERA DE PROGRESIÓN  (de fragmentado a continuo)
  ①  3×(150 + 6×25)        ~1500m   ▓░░  fragmentado
  ②  3×(150 + 3×50)        ~1500m   ▓▓░
  ③  2×(3×150)             ~1350m   ▓▓░
  …
  ⑩  6×150 continuo        ~1350m   ▓▓▓  específico        ← pico

  [reordenar] [+ añadir peldaño] [editar peldaño]
```

- Cada peldaño: estructura legible + volumen/duración + indicador de continuidad.
- El coach **ve y edita la escalera real** (añadir/quitar/reordenar peldaños).
- Badge de estructura por peldaño (parsed/parcial/pendiente).
- **Se elimina** el panel de `progression_rules` y el editor por niveles (huérfano).

### 3.4 Builder de sesión: nivel por bloque + arrastrar de familias

Se conserva el builder flexible de N bloques, con dos mejoras:
- **Nivel por segmento** (no global): una sesión puede mezclar N5 nado + N6 bici.
- El panel lateral navega por **familia** y permite soltar un **peldaño concreto**.

### 3.5 Crear / editar: entrada por texto primero

Reusar lo de Fase 1 del builder: el coach **escribe la notación** (`4×8' Z4 r=2'`)
y ve la **vista previa parseada** al instante. La familia se infiere (disc/zona) y
solo confirma objetivo/nivel. Menos tabla rígida, más velocidad.

---

## 4. Terminología (resuelve G3)

| Término UI | Qué es | Tabla |
|---|---|---|
| **Familia** | (disciplina, zona, objetivo, nivel) | `workout_blocks` |
| **Peldaño** (variación) | un escalón de la escalera | `workouts` (`variation_index`) |
| **Sesión** | composición de bloques para un día | `workout_sessions` (kind=session) |
| **Plantilla** | calentamiento / vuelta a la calma | `workout_sessions` (piece_kind) |

Se deja de usar "bloque" para tres cosas distintas.

### 4.1 Bloque vs Entrenamiento completo — y anti-duplicidad

| | **BLOQUE** (pieza) | **ENTRENAMIENTO / SESIÓN** (día) |
|---|---|---|
| Es | Tramo reutilizable (serie principal, calentamiento, transición…) | Un día de entreno completo |
| Contenido | Propio (la escalera) | **Ninguno propio** — lista ordenada de **referencias** a bloques |
| Ejemplo | `4×8' Z4` | Lunes = [calent. Z1] + [`4×8' Z4` peldaño 3] + [vuelta a la calma] |
| Tabla | `workout_blocks` | `workout_sessions` + `session_segments` |

**Tres reglas para que NO haya duplicados (como antes):**

1. **Referencia, no copia.** `session_segments.workout_id` apunta a un peldaño de un
   bloque; no copia su texto. Una sola fuente de verdad: editar el bloque actualiza
   todas las sesiones que lo referencian.
2. **Dedup al crear.** "Guardar como bloque" pasa por `find-similar-blocks`; si existe
   uno parecido, ofrece **reutilizarlo** en vez de duplicar.
3. **Un solo catálogo de piezas.** Calentamiento/vuelta a la calma **son bloques**
   (tipo warmup/cooldown), no una tabla "plantillas" aparte. Elimina la duplicidad
   conceptual de antes (la pestaña "Sesión completa" que creaba un bloque de texto).

---

## 5. Qué se elimina / deprecia

- Panel `BlockDetailProgressionPane` + `ProgressionEditor` + `/api/ai/propose-progression` + `resolveBlockFor` + cache `workout_variations` → **huérfanos**, los reemplaza la escalera real + el motor (coordinado con el doc de progresión, fase P4).
- `progression_rules` deja de editarse desde la UI.

---

## 6. Plan de implementación por fases (UX)

| Fase | Qué | Depende de |
|---|---|---|
| **UX-1** | Filtros por eje en la barra lateral (zona, objetivo, nivel) + grid filtrable | — |
| **UX-2** | Vista **coverage matrix** (zona × nivel) por disciplina | UX-1 |
| **UX-3** | Pantalla de **Familia** con la escalera real (sustituye detalle de bloque); quitar panel de progression_rules | P4 del doc de progresión |
| **UX-4** | Builder: **nivel por segmento** + arrastrar peldaño de familia | — |
| **UX-5** | Crear/editar por **texto + preview** (reusa Fase 1 builder) | — |

**Verificación:** `tsc` · `npm test` · revisión visual con `/remote-control` · guías `web-design-guidelines`.

---

_Valida la dirección (familia + escalera + ejes navegables) y priorizamos las fases UX._
