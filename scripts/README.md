# `scripts/`

Herramientas de línea de comandos que se **vuelven a usar**: siembras del RAG,
baterías de evaluación, comprobaciones contra la base real y los censos que
generan documentos. Nada de aquí lo importa la aplicación.

## La regla

**Un script puntual no se versiona.** Una sonda de un día, una medición que
respalda una decisión, el generador de una migración ya aplicada o un snapshot
de rollback se trabajan en local (`scripts/eval/_*` y `scripts/tmp-*` están
fuera del `tsc` raíz para eso) y, cuando dejan de servir, **se archivan con
manifiesto**, no se commitean.

Si el código cita un script como prueba de una medida («medido con
`scripts/eval/_x.ts`»), la cita se queda y lleva al lado dónde está archivado,
p. ej. `(archivo 2026-10-11-scripts-versionados)`.

Lo que entra en el repo tiene que ser una herramienta: con su `npm run`, sin
`_` delante (para que el `tsc` raíz la vigile) y con una línea aquí abajo.

## Dónde está lo archivado

Fuera del repo, en `Desktop/entrenos-archivo/`:

| archivo | qué guarda |
|---|---|
| `2026-10-11-scripts-temporales.tar.gz` + `.manifiesto.txt` | las sondas que nunca llegaron a git |
| `2026-10-11-scripts-versionados.tar.gz` + `.manifiesto.md` | los 323 ficheros versionados que salieron el 2026-10-11, con su último commit y quién los cita |

Restaurar uno: `tar -xzf <archivo>.tar.gz <ruta>` desde la raíz del repo. Los
versionados también siguen en el historial: `git show f9e85e0:<ruta>`.

Los informes de diseño que antes vivían como `scripts/eval/_*.md` y que el
código cita están en [`docs/diseno/`](../docs/diseno/).

## Qué hay

```
scripts/
  ci/                     imports-huerfanos.mjs (CI: nada commiteado importa algo sin commitear)
  docs/                   documentos que siembra seed-knowledge-base.ts en el RAG
  *-doc.md                metodologías que siembran los seed-*-doc.ts
  seed-*.ts · enrich-*    siembras del RAG
  verify-* · backfill-* · reparse-* · detector-* · mapa-* · cleanup-*   mantenimiento contra la base
  eval/                   baterías, integraciones y censos
    shims/                sustitutos de auth/next/supabase-server para correr server actions fuera de Next
    tsconfig.json         evals que solo necesitan el shim de supabase
    tsconfig.v2.json      evals que llaman a server actions (auth, next/cache, next/navigation)
```

Las salidas que generan las baterías van a `reports/` o a `scripts/eval/_*.json`,
que no se versionan.

## Los `npm run`

Los que llevan `.env.local` lo cargan con `dotenvx`. Los que **escriben** en la
base van en seco por defecto; donde no, se dice.

### Salud y censos

| script | qué hace |
|---|---|
| `salud` · `salud:check` | todas las comprobaciones de salud; escribe `docs/salud/SALUD.md` (`:check` sale con 1 si algo empeora o no se pudo medir) |
| `salud:codigo` · `salud:codigo:check` | solo las comprobaciones de código, sin base de datos |
| `salud:precio` | dice qué cuesta cada comprobación y no corre nada |
| `inventario:biblioteca` · `:check` | regenera `docs/biblioteca/INVENTARIO.md` / falla si está desactualizado |
| `imports:check` | ningún fichero commiteado importa algo sin commitear (lo corre CI) |

### Evaluaciones

| script | qué hace |
|---|---|
| `eval:integration:planner` | integración determinista del planificador |
| `eval:integration:catalogo` | la ruta de escritura del catálogo contra la base; la deja limpia |
| `eval:plan-quality-battery` | calidad de los planes semanales generados |
| `eval:build-plans` | batería v2 del camino de producción de planes (atletas «(batería v2)») |
| `eval:coach-qa` | preguntas de entrenador al copiloto |
| `eval:banco-entrenador` | el banco con las decisiones reales del entrenador (seudónimo, sin salud, en `scripts/eval/_banco-entrenador/`, fuera de git): `exportar` y `medir` gratis; `responder` estima y solo gasta con `--gastar` |
| `eval:natacion` | genera sesiones de natación y las vuelca para el agente `entrenador-juez` (usa `.env.test` y `.env.local`; gasta) |
| `eval:calentamiento-agente` | el agente de calentamientos contra el modelo real (`-- --recon` gratis; gasta) → `reports/eval/` |
| `eval:calentamientos` | propuestas de calentamiento en las tres disciplinas (`-- --recon` gratis; gasta) → `reports/eval/` |
| `eval:variantes-agente` | las tres variantes del agente (`-- --recon` gratis; gasta) → `reports/eval/` |
| `eval:progresion-semana -- casos\|copiar\|codigo\|puntuar` | banco de la progresión semana N → N+1 del grupo Adarraga: casos y prompts (solo lectura), el motor de hoy, la base «copiar» y la puntuación contra lo que escribió él (no llama a ningún modelo) → `scripts/eval/_bucle/progresion/` |
| `ia:smoke` | comprueba que los IDs de modelo responden (1 token cada uno) |

### Dureza

| script | qué hace |
|---|---|
| `dureza:verificar` | recalcula la dureza desde `structure` y la compara con lo persistido (solo lectura) |
| `dureza:backfill` | **ensayo** del backfill de métricas de dureza (`--dry-run` fijo). Para escribir hay que llamarlo a mano: lee el aviso de su cabecera antes |
| `dureza:validar` | ¿reproduce la dureza el orden de sus escaleras? (Spearman por bloque) |
| `dureza:volcar -- <ruta.json>` | vuelca el catálogo a un JSON local (paso previo de `dureza:foto`) |
| `dureza:foto -- <catalogo.json> <salida.json> [--diff=<antes.json>]` | foto antes/después del catálogo al tocar parser o dureza |

### Catálogo e importación

| script | qué hace |
|---|---|
| `catalogo:procedencia -- <ids…>` | de dónde salió un bloque: dueño, familia, `source`, fechas |
| `catalogo:drift-semantica` | detector de deriva de `progression_semantics` (solo lectura) |
| `catalogo:reparsear` | re-deriva `structure` desde `description` (en seco; `-- --apply` escribe, salta las `manual`) |
| `parser:mapa` | el catálogo contra el parser: lo que Guardar destruiría, patrones que faltan |
| `tp:pasada-en-seco -- <fichero.csv\|.zip>` | pasada en seco de un export de TrainingPeaks (nuevos / pisan / idénticos) |
| `tp:auditar-titulos -- <ruta.csv…>` | audita un export de TP: texto byte a byte, coordenada por título |
| `demo:limpiar` | basura de test de la cuenta demo (en seco; `-- --apply` borra; incluye los planes `[DEMO]`) |
| `demo:atleta` | puebla al atleta de pruebas (`f9c80290…`) con un plan `[DEMO]` de 9 semanas (−3/+5) y asignaciones reales de la biblioteca de su entrenador, para ver la app del atleta. En seco por defecto; `-- --apply` crea (no duplica), `-- --clean` borra solo lo que cuelga de sus planes `[DEMO]` y deshace los emparejados con Strava, `-- --clean --apply` rehace. `-- --hoy=AAAA-MM-DD` mueve la ventana; `-- --volcar-estructuras=<ruta>` saca las `structure` elegidas; `-- --semana-real` cambia la semana del 2026-10-05 por la real de TrainingPeaks, toda hecha (biblioteca si casa, a medida si no, fuerza con sus ejercicios) y con la demo ya creada sustituye solo esa semana. No toca objetivos ni borra actividades |
| `entrenador:prueba` | la CUENTA DE ENTRENADOR DE PRUEBA para verificar en pantalla (`entrenador.prueba@entrenos.test`, rol `'prueba'`: lee la biblioteca compartida y no la escribe; migración `20261024120000`): el usuario de Auth con contraseña aleatoria (SOLO a `.env.local`, `E2E_TEST_COACH_EMAIL`/`E2E_TEST_COACH_PASSWORD`) y, con SU sesión (por la RLS), «Grupo de prueba» con cuatro atletas de prueba (una lesión con etapas), su temporada (Base con mini semana + Construcción), huecos del catálogo y Libres, «Aplicar», y tres semanas de Libres «de TP» con distancia, lo pasado hecho con su actividad de TP inventada; al final comprueba la RLS como ese usuario. En seco por defecto; `-- --apply` crea (no duplica), `-- --check` solo la RLS, `-- --clean` lo borra TODO (datos y usuario), `-- --clean --apply` rehace. Los atletas comparten definición y alta con `demo:grupo` (`scripts/demo/atletas-de-prueba.ts`) |
| `demo:grupo` | da de alta en el grupo «Adarraga» (`-- --grupo=<uuid>` para otro) cinco atletas de prueba (`is_test`, sin login, apellido «(prueba)»): veterana N8, principiante N3 de 4 días, vuelta de lesión de rodilla con excepción de días/horas, N6 con su A pendiente y nadadora N9 con limitador en carrera; niveles, umbrales (ancla de su nivel), lesión y pertenencia con el modelo y las funciones reales. `-- --carreras-grupo=<ruta.json>` añade el calendario REAL del grupo (`{ grupo: [...], subgrupos: [...] }`; los subgrupos se validan pero no se escriben hasta que exista la carrera compartida; lugar, fin, supersprint, relevos y `fuente: <url>` van a `notes`). En seco por defecto; `-- --apply` crea (no duplica), `-- --clean` borra solo esos cinco y conserva las carreras del grupo (`--borrar-carreras-grupo` las quita también). Ocultos en `/athletes` salvo con `?testAthletes=1` |
| `catalogo-carreras:importar` | carga los ficheros de `docs/specs/preparar-carrera/datos/` en el catálogo común `carreras_catalogo` (upsert por `clave`+`edicion`, conserva `fuentes`, no borra). En seco por defecto (nuevas / cambian / iguales); `-- --apply` escribe; `-- --sin-base` solo valida los ficheros; `-- --fichero=<ruta> --edicion=<año>` para otro |
| `catalogo:perfiles-de-desnivel` | el perfil de desnivel de cada carrera del catálogo (bici y carrera a pie) para la hoja «El recorrido» de la guía: cifras oficiales de la investigación (`-- --datos=<carpeta>` con sus JSON y `tracks/`) + track del organizador (GPX/KML/KMZ/TCX) o, sin él, la relación de OpenStreetMap; altitud del track si el DEM la confirma o de OpenTopoData (gratis, 1/s, caché en disco). Lo oficial manda, lo calculado queda de contraste (`lib/preparacion-carrera/perfil/`). En seco por defecto (informe y JSON en `--salida`); `-- --apply` escribe `extra.altimetria`, el D+ oficial si falta y `web_oficial` si es null |
| `catalogo:productos-nutricion` | los productos de nutrición de la investigación (`docs/specs/preparar-carrera/datos/productos-2026-11.json`: geles, bebidas, barritas y gominolas con cifras por unidad, `verificado`, fuente y fecha; `chew` → gominola; sodio «de la sal» marcado; los que no son producto o no tienen unidad o fuente se descartan con su motivo) en el catálogo común `productos_nutricion` (migración `20261129120000`, upsert por `clave`, nunca toca `activo`, no borra), y lo que da cada carrera (`valencia-2026-productos.json`) en `carreras_catalogo.avituallamientos.productos_ref` (certeza `confirmado`/`probable`): un puesto cuyos km no coinciden con los de la ficha, o que la ficha no tiene, se informa y no se toca (`lib/preparacion-carrera/productos-desde-json.ts`). En seco por defecto; `-- --apply` escribe; `-- --sin-base` solo valida; `-- --productos=<ruta> --carreras=<ruta>` para otros ficheros |
| `catalogo:alimentos-usda` | los alimentos de referencia (subconjunto de USDA FoodData Central que es fuente de hidratos, CC0: `docs/specs/nutricion/datos/usda-hidratos-2026-12.csv`, solo hidratos disponibles por 100 g, marca de fibra alta, unidad y ración; nombres en español NUESTROS) en `alimentos_de_referencia` (migración 53, upsert por `fdc_id`, no borra). En seco por defecto (nuevas / iguales / cambian); `-- --apply` escribe; `-- --sin-base` solo valida; `-- --desde-usda=<carpeta>` regenera el CSV desde las descargas OFICIALES de USDA (SR Legacy 2018-04 y Foundation 2026-04-30; hidratos disponibles = carbohidrato por diferencia − fibra) y cuenta lo descartado con su motivo (`lib/preparacion-carrera/bibliotecas/alimentos-desde-csv.ts`) |
| `intervals:verificar` | clave de intervals.icu y aceptación del atleta antes de «Al reloj» (solo lectura) |

### RAG

| script | qué hace |
|---|---|
| `seed:knowledge` | siembra los documentos de `DOCS` de `seed-knowledge-base.ts` |
| `seed:knowledge:cejuela` · `:carrera` · `:periodizacion` · `:triatlon` | las metodologías que no están en `DOCS` (Cejuela; Daniels y Pfitzinger; Issurin y Matveyev; triatlón) |
| `seed:knowledge:enriquecer` | añade «Números clave citados» a tres metodologías; **se pierde** si se vuelve a correr `seed:knowledge` y hay que repetirlo |
| `seed:reglamentos` | FETRI y World Triathlon en modo normativo (lee `.reglamentos/`, que no se versiona) |
