# Mis rutas, mapa, segmentos y reimportación de TrainingPeaks: relevo (27-nov-2026)

Parado a petición del dueño para que lo siga su compañero. Todo el código está en `main` de los dos repos y desplegado.

## Qué está en producción

| Pieza | App | Diseño |
|---|---|---|
| Mis rutas con el tiempo en ruta (GPX o pueblos de paso) | Nexo `/rutas` | `DISENO.md` |
| Mapa de entrenos y rutas con botón 3D (MapLibre + OpenFreeMap + Mapterhorn); Leaflet retirado | Nexo `/rutas/mapa`, detalle de actividad en las dos | `FASE2-MAPA-3D.md` |
| Traza resumida por actividad (`actividad_trazas`), escrita sola en cada entreno nuevo de intervals.icu | las dos | `FASE2-MAPA-3D.md` §9 |
| Segmentos: crear desde un entreno o una ruta, medir pasos, subidas propuestas, un paso por vuelta | Nexo `/rutas/segmentos` | `MIS-SEGMENTOS.md` §9 |
| Segmentos del entrenador y pasos de todos sus atletas | entrenador `/athletes/segmentos` y pestaña en la ficha | `MIS-SEGMENTOS.md` §9.8 |
| La pantalla de importar TrainingPeaks guarda también el recorrido (`tp-<uuid>`) | entrenador `/athletes/importar` | `REIMPORTAR-FIT-TP.md` §6 |

Migraciones 19–23 aplicadas en Supabase. Next 16.4.5 en las dos apps.

Estado de la base el 27-nov: 190 trazas de intervals.icu, **0 de TrainingPeaks**, 0 segmentos, 0 rutas guardadas. Nadie lo ha usado todavía con datos reales: todo se verificó con datos de ejemplo, tests y mediciones de solo lectura.

## Lo que queda: reimportar el histórico de TrainingPeaks

**El dueño confirmó en el chat el 27-nov-2026 que tiene el consentimiento de los 7** (Del Álamo, Ezquerro, Ganzabal, Martínez, Ruiz, Langarica y él mismo) para importar su histórico incluidos los recorridos GPS, y pidió que se haga.

- Ficheros: 15 `WorkoutFileExport-*.zip` en `C:\Users\migue\Downloads\` (copia verificada por sha256 en `C:\Users\migue\Documents\TrainingPeaks-ZIP-originales\<apellido>\`). No se suben al repo ni a la nube: son datos de salud de terceros.
- Falta el ZIP del propio dueño de jul-25 a jun-26: lo exporta él desde TrainingPeaks.

**Camino A (el que ya funciona):** en la app del entrenador, `/athletes/importar`, soltar los dos ZIP de un atleta, revisar la pasada en seco («Recorridos (GPS) · bici y carrera al aire libre: N nuevos…»), marcar la casilla (ya nombra los recorridos GPS) y pulsar «Importar N recorridos (GPS)». Un atleta cada vez. Cada importación se deshace desde «Importaciones anteriores». Para los cinco importados en octubre puede decir «se completarán N» de potencia: recalcula sus umbrales y TSS, como siempre.

**Camino B (empezado, NO terminado):** `scripts/reimportar-tp.ts`, que haría lo mismo desde la carpeta de Descargas sin navegador. Se paró antes de escribir nada en disco. El encargo era reutilizar los mismos *-core de `lib/importacion-tp/` que las server actions (sin segunda implementación), pasada en seco por defecto, `--apply` atleta a atleta como un `tp_importaciones` cada uno, y registrar el consentimiento igual que la casilla.

Medición previa (solo lectura, 19-nov): el 100 % de los ficheros casa con su sesión guardada, la hora de salida coincide al segundo, distancia 100 % a ±2 %, y las 90 salidas con gemela en intervals.icu dan lo mismo. Detalle en `REIMPORTAR-FIT-TP.md`.

Tras importar: `select count(*) from actividad_trazas where actividad_id like 'tp-%'` (se esperan unas 3.600).

## Otras cosas abiertas

- Umbrales de subidas en bici: se quedan en 20 m de desnivel (decisión delegada por el dueño); medidos sobre 154 salidas reales.
- En carrera, un tramo con subida un día solo se vuelve a detectar el 30 % de las veces (no causa duplicados).
- Segmentos del entrenador: el paso de origen no se ancla en circuitos de varias vueltas (su `origen_ref` va vacío por privacidad).
- Nutrición: diseño empezado y parado, ver `docs/specs/nutricion/PROPUESTA.md` (borrador).

## Normas del dueño que hay que respetar

Gratis primero; no gastar OpenAI sin permiso; un concepto en un solo sitio; tablas densas sin textos explicativos; móvil primero en Nexo e iPad en el entrenador; no leer `.env`; el MCP de Supabase rechaza migraciones con `drop` o con `delete` dentro de funciones (esas las pega el dueño en el editor SQL); tras tocar `lib/` en el entrenador, `npm run inventario:biblioteca`; antes de subir, mirar el código de salida real de tsc y build.
