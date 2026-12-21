# Barrido de estilo iPhone · todas las pantallas del entrenador

Rama `claude/estilo-todo-3e6528`, 21-dic-2026, desde `origin/main` (60d7909d). Sigue al rediseño Tritones «by Nexo» (`docs/rediseno-efectos.md`), que solo había llegado a Biblioteca, Temporada, Inicio, la ficha de grupo y la ventana de entreno.

**Estado**: **hecha** = cabecera de marca o tarjeta, color en chips y segmentados, y cifras en Barlow. **A medias** = tiene la cabecera, pero dentro quedan piezas grises. **Pendiente** = sin tocar. **Fuera** = la lleva otra sesión.

## Piezas compartidas (el color llega por aquí a muchas pantallas)

| Pieza | Qué cambia |
|---|---|
| `components/layout/page-header.tsx` | `PageHeader` ahora es la cabecera de marca compacta, con las acciones en una isla blanca. |
| `components/layout/cabecera-de-marca.tsx` | Nuevos `IslaDeAcciones` (cápsula blanca para los botones de siempre sobre el degradado) y `VolverDeCabecera` («‹ Atletas» en blanco). |
| `components/ui/badge.tsx` | Variantes de estado con color: `marca`, `exito`, `aviso`, `meta` (tinte con su tinta, AA). |
| `components/ui/lista-agrupada.tsx` | `ListaAgrupada` + `FilaDeLista`: la lista agrupada de iOS (rótulo de 13 px fuera, tarjeta blanca y filas de 50 px con chevron), como en el canvas. La usan Ajustes › Cuenta y Perfil; la bandeja de Mensajes copia su forma. |
| `components/domain/discipline-badge.tsx` | Acepta `label` para el nombre fino del deporte (Trail, Bici indoor…). |
| `components/competiciones/chip-del-deporte.tsx` | Chip del deporte de una carrera: disciplina, marca para triatlón y gris para el resto. |
| `components/ui/conmutador-de-enlaces.tsx` | `claseCapsulaSegmentada` / `claseSegmento(actual)`: el segmentado de iOS para los grupos de botones que no son `ConmutadorDeEnlaces`. |
| 37 tarjetas sueltas (`rounded-md/lg border border-border bg-card`) | Pasan a `rounded-xl bg-card shadow-tarjeta`, la sombra en capas sin filete gris. Se dejaron con borde las filas anidadas (pasos, segmentos de sesión), el compositor de mensajes y el mapa viejo de temporada, porque ahí el filete separa. |

## Pantalla por pantalla (`app/(app)/`)

| Ruta | Estado | Qué tiene / qué falta |
|---|---|---|
| `/dashboard` (Inicio) | **Hecha** (rediseño) | — La tabla «Mis atletas» es de `login-y-mis-atletas`. |
| `/library` | **Hecha** (rediseño) | — |
| `/library/celda/[disc]/[zone]/[obj]` | A medias | Su barra de una línea es compacta a propósito: el entrenador midió que el marco le quitaba filas de la matriz. No lleva degradado, porque los chips de zona no dan contraste encima. |
| `/library/piezas/[sessionId]` | **Hecha** | Cabecera en tarjeta, título en Barlow, chip de tipo con color y cifras en Barlow. |
| `/library/blocks/[blockId]` | **Hecha** | Cabecera en tarjeta, título en Barlow y los peldaños en segmentado compacto. |
| `/library/new` | **Hecha** | Cabecera de marca con «‹ Biblioteca». |
| `/library/reparto` | **Hecha** | Cabecera de marca. |
| `/library/admin/*` | **Hecha** | Cabecera de marca (son de soporte). |
| `/sessions/new` | **Hecha** | Cabecera de marca con «‹ Biblioteca». |
| `/athletes` | **Hecha** | Cabecera de marca, cuenta en Barlow y las cuatro acciones en la isla. |
| `/athletes/[id]` (ficha, layout) | **Hecha** | Cabecera de marca con avatar, nombre en Barlow, estado en chip y grupo en pastilla blanca. Vale para Resumen, PMC, Carga, Actividades y Segmentos. |
| `/athletes/[id]?tab=zones` · `?tab=carreras` | **Fuera** | Las lleva `login-y-mis-atletas`. |
| `/athletes/[id]/pmc` | **Hecha** | Hereda la cabecera; sus tarjetas tienen la sombra. |
| `/athletes/[id]/carga` | **Hecha** | Periodos, «Comparar», Semanas/Meses y las barras semanales en segmentado iOS (antes grupos con borde gris). |
| `/athletes/[id]/actividades` (+ detalle) | **Hecha** | Hereda la cabecera; la tabla lleva el chip de disciplina (gris para fuerza y otros). |
| `/athletes/[id]/segmentos` | **Hecha** | Hereda la cabecera; chip de disciplina y cifras en Barlow, como la lista del entrenador. |
| `/athletes/[id]/temporada` (vieja, «Editar bloques») | A medias | Hereda la cabecera; el mapa viejo conserva sus filetes. |
| `/athletes/[id]/temporada/reserva` | **Hecha** | `PageHeader` y tarjetas con sombra. |
| `/athletes/grupos/[id]` | **Hecha** (rediseño) | — |
| `/athletes/segmentos` | **Hecha** | Cabecera con «‹ Atletas», «N de 10» en Barlow, «Crear segmento» en blanco, tabla en tarjeta, chips por deporte y cifras en Barlow. |
| `/athletes/segmentos/[id]` · `/nuevo` | **Hecha** | Cabecera de marca; las acciones del segmento en la isla. |
| `/athletes/importar` | **Hecha** | Cabecera de marca; los pasos en tarjeta con sombra y las cajas anidadas con filete suave. |
| `/temporada/atleta/[id]` | **Hecha** | Ahora pinta la barra de pestañas de la ficha con «Temporada» marcada (el fallo, más abajo). |
| `/temporada/grupo/[id]` | **Hecha** (rediseño) | — |
| `/temporada/nueva` | **Hecha** | Cabecera de marca con «‹ Temporada del equipo». |
| `/periodization/comparar` | **Hecha** | Cabecera de marca. |
| `/competiciones` (las 5 vistas) | **Hecha** | `CabeceraDeCompeticiones` con la cabecera de marca y las acciones en la isla. La bandeja y el catálogo, en tarjeta con sombra; el catálogo, con chip de deporte desde md; D- en Barlow y «por enviar» en chip ámbar. |
| `/competiciones/[id]` (revisión) | **Hecha** | Cabecera de marca, «D-n» urgente en pastilla Meta y la fase y la versión en la isla con chips de color. |
| `/competiciones/[id]/imprimir` | Fuera de alcance | Es el A4 que se imprime y no lleva cabecera de app. |
| `/competiciones/catalogo/[id]` | **Hecha** | Cabecera con la edición en el verde claro de la marca y sus tres «+» en la isla. |
| `/competiciones/nuevo` | **Hecha** | Cabecera de marca, para el informe nuevo y para la nueva versión. |
| `/mensajes` | **Hecha** | Cabecera de marca, «N sin leer» en pastilla Meta y el interruptor de prueba en la isla. La bandeja, en lista agrupada (Grupos y Atletas), y el hilo en tarjeta. |
| `/sugerencias` | **Hecha** | Cabecera de marca y el segmentado debajo. |
| `/agentes`, `/knowledge`, `/knowledge/[id]`, `/metodologias` | **Hecha** | Vía `PageHeader`; el editor, con su cabecera de marca y «Guardar» en la isla. |
| `/settings` | **Hecha** | Cabecera de marca y pestañas en segmentado iOS (antes subrayadas grises). Cuenta, en lista agrupada con «Cerrar sesión» en rojo. Los formularios de las otras pestañas siguen como estaban. |
| `/perfil` | **Hecha** | Cabecera de marca; al entrenador, «Ajustes» y «Atletas» en lista agrupada. |
| `/usage` | **Hecha** | Cabecera de marca en sus tres estados. |
| `/dev/design` | Fuera de alcance | Es la página de muestra del sistema. |

## Selects e inputs nativos: cambiar a los de `login-y-mis-atletas` al integrar

No he creado ni Select ni Toast. Cuando entre su `Select` compartido, hay que cambiar a él:

- `components/competiciones/revision.tsx`: el `<select aria-label="Versión">` de la cabecera, ya en la isla blanca y con 36 px de alto (44 con el dedo).
- `components/carga/selector-periodo-curva.tsx`: los dos `<Input type="date">` de «Fechas» deberían ir al input compartido.
- Para ver el resto: `grep -rn "<select" components app`.

## Pendiente (siguiente vuelta)

- **Quedan a medias a propósito**: la barra de la celda (compacta por decisión del entrenador) y el mapa viejo de `/athletes/[id]/temporada` (el filete separa).
- **Otros candidatos a lista agrupada**: «Lo que decide» en la ficha del atleta y las bibliotecas de hidratos y productos. Mejor verlos en pantalla antes.
- **Selects**: cambiarlos al `Select` de `login-y-mis-atletas` al integrar (ver arriba).
- `components/competiciones/pintores-con-ocultas.test.tsx` falla igual en `origin/main` («sin ocultar nada, lo pinta»): no es de este barrido.

## El fallo de las pestañas en Temporada

La pestaña «Temporada» lleva a `/temporada/atleta/[id]` (pantalla propia, decisión 3), que vive fuera de `app/(app)/athletes/[id]/layout.tsx`, así que la barra desaparecía. Ahora `PestanasDeLaFicha` acepta `activa` y `PantallaDeTemporada` la pinta bajo su cabecera en los tres estados (error, sin plan y con plan). Test: `components/temporada/pantalla-de-temporada.test.tsx`.

## Sin ver en un navegador

Nada de esto se ha visto en pantalla. Las páginas con sesión leen la base de producción y no hay credenciales de prueba en el worktree, así que solo están comprobados tsc, vitest y build. Hay que mirar sobre todo:

- la isla blanca con botones `outline` encima del degradado;
- la ficha del atleta en el móvil, con el avatar, los botones de la foto y el chip de grupo encima del degradado;
- Ajustes, donde cinco segmentos se desplazan a 375 px.
