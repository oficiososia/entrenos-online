# Calendario 2027 de maratones y medias maratones de España

Fichero de datos: `medias-maratones-espana-2027.json` (60 entradas: 17 maratones, 43 medias).
Fuentes leídas el 2026-11-27. Primera ronda y segunda ronda el mismo día.

## Reglas
- Solo hechos con URL en `fuentes`. Desconocido = `null`. Nada estimado.
- Las fechas de 2027 vistas solo en agregadores (hdsports, intervals.icu, Finishers, running.life, trainerday) NO van en `fecha`: quedan en `notas`. `fecha_2026` puede venir de hdsports y se marca en `fuentes`.
- `fecha_estado`: `confirmada_oficial` (web o reglamento de la carrera), `confirmada_fuente_institucional` (AIMS, esmadrid, bizkaia.eus), `confirmada_nota_patrocinador`, `confirmada_fuente_prensa`, `confirmada_agregador`, `pendiente_anuncio`.

## Criterio de selección de medias
Todas las medias con sello World Athletics o RFEA que encontré, todas las de capital de provincia que encontré, y las de más de 2.000 finishers en su última edición cuando hay una página de resultados o prensa que lo cite (campo `criterio_inclusion` en las nuevas; Tenerife: 4.200 inscritos según https://rtvc.es/xii-media-maraton-santa-cruz-supera-4-200-atletas-10-noviembre-2026/). No se alcanzó el objetivo de 60-80 medias con verificación: hay 43, y varias solo como candidatas.

## Cobertura por campo (de 60 entradas)
fecha 2027: 15 · fecha_2026: 34 · web_oficial: 21 · url_reglamento: 14 · circuito: 2 · desnivel_positivo_m: 0 · tipo_circuito: 2 · avituallamientos: 14 · tiempo_corte: 14 · salida_hora: 16 · participantes_aprox: 11 · sello: 10

## Huecos conocidos
- Calendario RFEA 2027 (https://atletismorfea.es/sites/default/files/2026-01/009-2026%20Proyecto%20calendario%202027.pdf) solo lista campeonatos, no las carreras populares; no sirve para exhaustividad.
- Sin web oficial hallada: Murcia, Almagro, Ibiza, Castelldefels, Montserrat, Tenerife (media), y la mayoría de medias añadidas. Gran Canaria: no hay maratón de carretera con web oficial localizada (solo la Transgrancanaria, trail).
- Santander, Gijón, Pamplona, Reus, Cáceres: no se halló maratón de carretera con edición 2026/2027 oficial; Santander es media.
- Desnivel positivo: ninguna web consultada lo publica en texto (perfiles solo como imagen/PDF no leídos: Madrid, Toledo).
- Vitoria 21K: reglamento 2027 marcado PROVISIONAL.
- Valencia maratón: datos de logística son del reglamento 2026.

## Productos de nutrición (29-nov-2026)
- `productos-2026-11.json`: los 29 productos de la investigación del 29-nov TAL CUAL (cifras por unidad, `verificado`, `fuente_url`, `visto`, `nota`) más lo decidido a mano: `clave`, `nombre_catalogo`, `fuente_tipo`, `discrepancia` y `descartar` (con su motivo). Entran 24 (9 verificados); 5 se descartan.
- `valencia-2026-productos.json`: lo que da cada puesto con producto de la Maratón de Valencia 2026 y de su media 2026 (`da`, texto oficial, producto o null, certeza `confirmado` | `probable`, y los km de la investigación, que solo sirven para comprobar la ficha).
- Los carga `npm run catalogo:productos-nutricion` (`scripts/catalogo/productos-nutricion.ts`; diseño `../NUTRICION-TOMAS.md` §1).
