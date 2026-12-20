# Biblioteca rediseñada: plan por fases (20-dic-2026)

Fuentes, por orden de mando: `docs/auditoria-2026-12/DECISIONES-BIBLIOTECA.md`
(las decisiones del entrenador), el mockup (artifact «Biblioteca», pantallas
Mapa, Bloque, Ventana, Guardado, Varios, Historial, Piezas y Transiciones) y
`docs/auditoria-2026-12/BIBLIOTECA.md` (cómo está hoy el código).

Cada fase se entrega sola: deja la app funcionando y con sus tests. Ninguna
aplica nada en la base de datos de producción. Si una fase necesita migración,
se escribe en `supabase/migrations/` sin aplicar, con su archivo de revertir y
tests con PGlite, y se para a preguntar.

| Fase | Qué | ¿Base de datos? |
|---|---|---|
| 1 | El lector junta las series principales seguidas | No |
| 2 | La ventana centrada y una sola regla de guardado | No |
| 3 | Nivel lleno y «bajar a los otros niveles» en la misma ventana | No |
| 4 | «Últimos cambios» que sobrevive a recargar | **Sí** |
| 5 | Varios entrenos e importador de TrainingPeaks en la ventana | No (usa la tabla de la fase 4) |
| 6 | Piezas compartidas (calentamiento, suaves, vuelta a la calma) | **Sí** |
| 7 | Mapa de 40 bloques y pantalla del bloque con tarjetas | No |
| 8 | Vocabulario unificado | No |
| 9 | Transiciones multitransición | **Probablemente sí** (a confirmar al diseñarla) |
| 10 | Limpieza del código que sobra | No (después de todo lo anterior) |

## Fase 1. El lector junta las series principales seguidas

Fallo: `3x100z6 C/1'45 R=200Z1 + 6x50Z6 C/1' R=150Z1 + 12X25Z6 C/30"` se lee
como tres principales de 300 m y a la casilla solo va la primera.

- En `buildWorkout` (`lib/workouts/import-trainingpeaks.ts`), las partes
  principales **seguidas** que salen de trocear una sola línea se unen en UNA,
  con su texto original entero (conservando los `+` y los `R=` entre bloques).
  Se une solo si el lector entiende la unión igual de bien que las partes
  sueltas; si no, se quedan separadas.
- La parte unida guarda sus bloques (`bloques`), para que la ventana pueda
  enseñarlos y separarlos.
- Aviso cuando se unen y cuando quedan varias principales sin unir (hoy el
  empate se resuelve en silencio).
- Zona y nivel: la zona sale de la principal ya unida; el nivel por defecto es
  N10. Las dos se cambian en la ventana antes de guardar.
- Test que falla primero: `lib/workouts/import-trainingpeaks.test.ts` y
  `lib/library/lectura-de-entreno.test.ts` (900 m en zona).

## Fase 2. La ventana centrada y una sola regla de guardado

Sustituye el panel lateral (`escribir-entreno-panel.tsx`) por una ventana
centrada de dos columnas (pantalla «Ventana» del mockup):

- Izquierda: el texto (escribir, pegar, dictar) y «Dónde va» (zona, objetivo,
  nivel), deducido del texto y cambiable.
- Derecha: «Cómo lo he leído», con chips de zona, volumen en zona y suave.
  Cada parte con su papel en un desplegable; la principal de varios bloques
  enseña los bloques y los suaves entre ellos; «Separar bloques» y «Unir en una
  serie»; elegir cuál es la principal.
- Abajo: «Sustituir el #k» / «Añadir como #n» como dos botones, y Guardar.
- «No lo ha leído bien» siempre visible (hoy la IA solo sale con ámbar).
- Escape o un clic fuera no tiran el texto sin preguntar.
- En el iPad convive con el copiloto: se centra en el hueco que deja.
- **Una sola regla de guardado** en `lib/library/guardar-entreno/`: la usan
  todas las puertas que abren la ventana (rejilla, pantalla de niveles,
  «+ Nuevo», copiloto, planificación) y la hoja, cuyo editor de casilla deja de
  pisar el peldaño 1 y abre la misma ventana. «Pide un entreno» entra como la
  pestaña «Pídeselo a la IA» de la misma ventana en la fase 3, cuando la
  bajada a otros niveles sea un paso explícito para todos.

## Fase 3. Nivel lleno y bajar a los otros niveles

Pantalla «Guardado» del mockup.

- Nivel lleno: la lista de peldaños sale en la misma ventana, con el que menos
  se usa propuesto; los que tienen candado o atletas avisan.
- Tras guardar, en la misma ventana: cómo quedaría en cada nivel por debajo,
  marcar los que se quieran, tocar el texto y «Bajar a N niveles». Desde
  cualquier nivel hacia abajo, no solo desde N10.
- «Pide un entreno» guarda con esta misma regla (deja de bajar siempre y de
  abrir un segundo bloque cuando el nivel está lleno) y pasa a ser una pestaña
  de la ventana.
- Se unifican los dos «Generar para los diez» y las cuatro definiciones de
  `NIVEL_DE_REFERENCIA`.

## Fase 4. «Últimos cambios» (base de datos)

Pantalla «Historial». Genérico y reutilizable: la periodización tendrá el suyo
con el mismo componente.

- `lib/ultimos-cambios/` (registro por **ámbito**: `biblioteca`,
  `periodizacion`…; cada ámbito registra sus tipos de cambio y cómo se
  deshacen) y `components/ultimos-cambios/` (la lista, con «Deshacer»,
  «Recuperar» y «Rehacer»).
- Tabla nueva `ultimos_cambios` (dueño, ámbito, tipo, qué, dónde, datos para
  deshacer, deshecho o no, fecha) con RLS por dueño. Migración + revertir +
  test PGlite. **Para y pregunta antes de seguir.**
- Incluye los descartes de derivadas (se recuperan desde aquí).

## Fase 5. Varios entrenos e importador de TrainingPeaks

Pantalla «Varios».

- La ventana sabe guardar varios: lista de entrenos leídos, cada uno con dónde
  va, sus piezas y qué hace (nuevo, sustituye, duplicado, por revisar).
- El importador de TP usa la misma pantalla y guarda las piezas que promete.
- Todo lo de una importación se deshace de una vez desde «Últimos cambios».

## Fase 6. Piezas compartidas (base de datos)

Pantalla «Piezas» (opción A).

- Se escribe todo junto y se ve junto; al guardar, el calentamiento, los
  suaves entre bloques y la vuelta a la calma son piezas propias.
- Si ya existe una igual (por firma), se usa esa; una nueva lleva nombre
  opcional y «usarla también en» otros niveles y bloques.
- Aviso claro de que cambia la pieza del nivel para todos sus atletas.
- Necesita guardar la firma de la pieza y enlazar los suaves entre bloques con
  el peldaño (columna o tabla nueva). Migración + revertir + test PGlite.
  **Para y pregunta.**

## Fase 7. Mapa y pantalla del bloque

Pantallas «Mapa» y «Bloque».

- Mapa: los 40 bloques a la vista con filtro por zona y objetivo; avisos como
  un punto y el detalle dentro.
- Bloque: los 10 niveles arriba y sus peldaños como tarjetas; las variantes
  ±vol/±dens al abrir una tarjeta; un solo sistema de etiquetas (tuyo, de la
  máquina, en uso, bloqueado, nuevo); casillas vacías que dicen por qué.
- Se funden la celda y la ficha del bloque: dos niveles de navegación.

## Fase 8. Vocabulario unificado

Bloque (disciplina × zona × objetivo), Nivel (N1–N10), Peldaño (un entreno de
un nivel), Variante (±vol/±dens) y Pieza (calentamiento, suave, vuelta a la
calma). El desplegable «Bloque» pasa a «Objetivo». Se cambian textos de
pantalla, no nombres de tablas.

## Fase 9. Transiciones multitransición

Pantalla «Transiciones» (opción A, pestaña de la biblioteca).

- Se meten con la misma ventana: calentamiento (pieza), bricks repetidos con
  su «T» y un descanso propio entre bricks, y vuelta a la calma.
- Se guarda como UN entreno con tramos por disciplina; el volumen se cuenta
  una vez.
- Exportar por tramos cuando el destino no admite multideporte.
- Probablemente necesita guardar la repetición de los bricks y su descanso en
  `session_segments` (migración). Se confirma al diseñarla.

## Fase 10. Limpieza

Lo que sobre tras el rediseño (panel lateral, editores duplicados, código de
la §6 de la auditoría). Va al final, por decisión del entrenador.
