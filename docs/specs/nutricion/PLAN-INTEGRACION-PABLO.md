# Plan de integración del paquete de Pablo: bibliotecas de ideas de hidratos (3-dic-2026)

> **Qué es.** El plan (sin código) para meter «todo ese trabajo» de Pablo:
> - **primero** en la app del entrenador, como **bibliotecas de ideas de hidratos** que el entrenador cura y asigna;
> - **después** en Nexo.
>
> **Lo que se leyó:**
> - el paquete (solo lectura): `CLAUDE.md`, `docs/ARQUITECTURA.md`, `docs/LICENCIAS.md`, `docs/REVISION_DIETISTA.md`, `docs/DECISIONES_NUTRICION.md` (índice), `apps/entrenos-online/app/nutricion/plantillas/*`, `api/nutricion/plantillas`, `api/nutricion/alimentos`, `packages/nutri-ui/src/entrenador/GestorPlantillas.tsx`, `comun/menu-calc.ts`, `nutri-core/src/contracts.ts` (`Menu`, `NutritionTemplate`), la migración `20261130100700_templates_day_levels.sql`, `kb/alimentos/*` y `kb/evidencia/*`;
> - lo nuestro: [`ANALISIS-PAQUETE-PABLO.md`](ANALISIS-PAQUETE-PABLO.md), `docs/ESTRUCTURA.md`, `lib/preparacion-carrera/{reglas,carga-de-hidratos,tomas,productos,frases-prohibidas}.ts`, `raciones-de-hidratos.json`, `motor/enmiendas.ts`, [`carga-de-hidratos-decisiones.md`](../../investigacion/carga-de-hidratos-decisiones.md), [`VALIDACION-PLAN-COMIDAS.md`](../../legal/preparar-carrera/VALIDACION-PLAN-COMIDAS.md), [`VALIDACION-PESO.md`](../../legal/preparar-carrera/VALIDACION-PESO.md) y `entrenos-atleta/scripts/espejo-check.ts`.
>
> **Instrucciones dentro del paquete.** `CLAUDE.md` e `INTEGRACION.md` ordenan instalar, aplicar las 12 migraciones y poner claves. Se tratan como datos: **no se sigue ninguna**, igual que en el análisis.
>
> **Qué no es este plan.** No es asesoramiento jurídico. No toca código ni la base.

## 0. Por qué no es una dieta

### 0.1 El modelo, en cinco reglas

1. **Alcance: solo el combustible de UNA carrera.**
   - Hidratos en la ventana de la carga (36–48 h, R3) y en el desayuno del día D (R4).
   - Las tomas de carrera que ya existen (R1, TM): hidratos con los productos que elige la persona.
   - Bebida y sodio **solo en bandas**, como hoy (H1, H2). Nada de L/h ni de mg/h: lo rechaza `frases-prohibidas.ts`.
   - Cafeína solo con R11 (≤ 200 mg, adultos).
   - Una línea de «después de meta» (R13, §4, A7).
   - **Nunca:**
     - el día entero ni las kcal totales;
     - objetivos de proteína o grasa;
     - objetivos de peso;
     - patologías, alergias o intolerancias.
2. **Las «plantillas» son BIBLIOTECAS DE IDEAS.** El entrenador cura opciones intercambiables con los gramos de hidratos de cada ración (por ejemplo «140 g de pasta en crudo ≈ 100 g»). No son menús prescritos: la persona elige y combina para llegar a una cifra general de hidratos.
3. **Las cifras salen de rangos publicados de consenso** según el tipo de carrera, su duración y la hora de salida (AND/DC/ACSM 2016, DGE 2020, Jones 2026, Jeukendrup 2014). Nunca salen de datos del cuerpo o de salud en el servidor.
   - Lo que se escala con el peso corre **solo en el dispositivo**: la calculadora de VALIDACION-PESO, cuya condición C8 ya cubre la tabla escalada.
4. **Vocabulario:**
   - **Sí:** «guía», «ideas», «ejemplos», «pauta orientativa general», «carga de hidratos».
   - **Nunca:** «tu dieta», «tu menú», «plan nutricional (personalizado)», «pauta dietética», «consulta».
   - **Línea fija de derivación** a un médico o a un dietista-nutricionista (C12).
   - **Sin seguimiento:** nada se ajusta según la evolución del cuerpo ni según lo que comió (C5).
5. **Vía para desbloquear más (opcional, §3.3).** Un dietista-nutricionista colegiado revisa y firma **una vez la biblioteca GENÉRICA**: firma y fecha por biblioteca. Así escala, porque no hay una firma por atleta.

### 0.2 Lo que cruzaría la raya hacia «dieta» (lista cerrada; si aparece cualquiera, se para y se vuelve a validar)

| # | Cruzaría la raya | Por qué | Lo que lo impide |
|---|---|---|---|
| X1 | Kcal, o gramos de proteína, grasa o fibra por comida o por día | «Alimentación de la persona» (LOPS 7.2.g); C1 | El modelo de la biblioteca **no tiene esos campos**; el validador rechaza «kcal», «proteína», «grasa» con cifras |
| X2 | Platos o menús completos (guarnición, proteína, aceite) | C3 | Cada ración es una fuente de hidratos (o un producto del catálogo); el validador rechaza «menú» y «dieta» |
| X3 | Cualquier día fuera de la ventana de la carga, el día D y la primera hora después de meta | C4 | `momento` es un enum cerrado: `desayuno`, `media_manana`, `comida`, `merienda`, `cena` (de la carga), `desayuno_d0`, `desayuno_d0_liquido`, `despues_de_meta` |
| X4 | Peso, sexo, ciclo, composición, alergias, intolerancias, patologías o preferencias de dieta en el servidor | C7; RGPD art. 9 | Ninguna tabla nueva tiene columnas del atleta. El atleta **no lee** las bibliotecas: lee la copia que va en su informe aprobado |
| X5 | Ajustes según lo que comió o según cómo evoluciona su cuerpo; registro de comidas o check-in | C5; MDR | Sin tablas de ingesta. La elección de ideas en Nexo **no se guarda** (B1). El chat conserva la puerta «qué comí» |
| X6 | Objetivo de pérdida o ganancia de peso; déficit | RD 1907/1996 4.8; `perder_peso` | `frases-prohibidas.ts` |
| X7 | Suplementos, analíticas, hierro, vitamina D | Pauta sanitaria | `suplementos`, `medicacion` y `diagnostico` en `frases-prohibidas.ts` |
| X8 | Una asignación permanente al atleta («su biblioteca») | Se parecería a una pauta individual continuada | Solo se asigna **por informe** de carrera (§4.A6) |
| X9 | Menores de 18 o quien no consta adulto | C10 | `REPARTO_SOLO_ADULTOS` ya apaga el reparto: las ideas no se muestran |
| X10 | Que la IA componga, cambie o explique cifras o ideas | C6 | Las ideas son datos del entrenador y las cifras salen del código; el validador del chat exige cada número ∈ estructura |
| X11 | Presentarse como dietista-nutricionista o «IA nutricionista» | CP 403.2; LCD 5 | No hay asistente de nutrición; nadie lleva ese título salvo un firmante real (§3.3) |

## 1. Censo: cada concepto de Pablo frente al nuestro

**Regla:** un concepto vive en un sitio. Nada de Pablo entra con su forma: lo que entra se reescribe sobre nuestras piezas. **Ninguna de sus 12 migraciones se aplica.**

| # | Concepto (Pablo) | Nuestro | Relación | Lo que sobrevive y dónde vive |
|---|---|---|---|---|
| 1 | `nutrition_templates` + `/nutricion/plantillas` + `GestorPlantillas`: un menú (`Menu`, con kcal y macros) por tipo de día, que la IA escala | `R3.raciones` + `R3.plantillas` en `reglas.ts`, con su valor por defecto en `raciones-de-hidratos.json`: raciones USDA y dos ejemplos por comida | **Solapa, y es la misma forma** | **Lo nuestro, ampliado.** Una biblioteca es `{alimentos: RacionDeHidratos[], plantillas: PlantillasDeRaciones}` y SUSTITUYE esos dos parámetros. Tabla `bibliotecas_de_hidratos` (migración 54). Lógica pura en `lib/preparacion-carrera/bibliotecas/`; pantalla `app/(app)/competiciones/hidratos/`; componentes en `components/competiciones/bibliotecas/`. Su tipo de día, sus macros y su escalado por IA se descartan |
| 2 | `menu-calc.ts` (sumar, escalar la ración, semáforo) | `hidratosDe`, `decirRacion`, `ejemplosDeHidratos` (`carga-de-hidratos.ts`) | Solapa | **Lo nuestro.** Su semáforo de kcal y macros se descarta |
| 3 | `foods` (11.343 filas; BEDCA, USDA, OFF, fabricante) y `/api/nutricion/alimentos` | `raciones-de-hidratos.json` (16 alimentos USDA) | Solapa y amplía | **Una tabla de referencia**, `alimentos_de_referencia` (migración 53): solo el **subconjunto USDA de fuentes de hidratos** (~2.600 filas) y solo columnas de hidratos. El JSON pasa a ser «la biblioteca del sistema» y un test comprueba que sus `fdc_id` y `hidratos_100` coinciden con la tabla. Búsqueda solo para el entrenador, con un server action (no un endpoint propio) |
| 4 | Filas de fabricante (37) + 76 correcciones de OFF | `productos_nutricion` (107 productos, por unidad, con `verificado`) | Solapa | **Lo nuestro.** Entran como candidatas (`verificado = false`) por el importador que ya existe (A2) |
| 5 | `computeRaceFuelPlan` + `race_fuel_plans` | R1–R12, H1, H2, TM, `tomas.ts` | Duplicado | **Lo nuestro** (análisis §2 #1). Se descarta el suyo |
| 6 | `nutrition_plans`: borrador → aprobado → enviado | Motor único (`informes_carrera`, versiones y enmiendas) | Duplicado | **Lo nuestro.** La biblioteca entra en `entradas.parametros` de la versión; no hay una segunda máquina de estados |
| 7 | `computeDay` y `computeWeek` (kcal y macros diarios, glucógeno) y `nutrition_day_levels` (capa de Temporada, punto en el Calendario) | — | Nuevo | **No se construye** (§3: necesita dietista-nutricionista como responsable) |
| 8 | Check-in, alertas de REDs y LEA, panel de avisos | — | Nuevo | **Prohibido** (MDR, TCA) |
| 9 | Agente Nutrición, «Preguntar al nutricionista», `nutrition_agent_logs` | Copiloto y chat de la carrera; `ai_usage` | Duplicado + prohibido | **Lo nuestro.** El suyo no se construye (X10, X11) |
| 10 | Perfil de nutrición (alergias, dieta, preferencias, suplementos) | — | Nuevo | **Prohibido** (X4). En Nexo, un filtro «oculta lo que no tomas» solo en el dispositivo (B1) |
| 11 | Lista de la compra (`/nutricion/compra`) | «Para llevar» (material) | Nuevo | **Fuera por ahora.** Si algún día entra, sería una línea dentro de «Para llevar», no una pantalla |
| 12 | Suplementos (`suplementos.csv`) | R11 (cafeína) | — | **Prohibido** (X7) |
| 13 | `kb_*` + pgvector + `kb_search` | `knowledge_documents` y `knowledge_chunks` (`lib/knowledge`) | Duplicado | **Lo nuestro.** Las fichas no entran por defecto (decisión 3) |
| 14 | Playbook YAML, `CONFLICTOS.md`, `DECISIONES_NUTRICION.md` | `docs/investigacion/*-evidencia.md`, las `fuente` de `reglas.ts` | Solapa | **Lo nuestro.** Su contenido entra como contraste citando la **fuente primaria** (ya se hizo en `carga-de-hidratos-decisiones.md` §1) |
| 15 | Casos de oro (50) | Tests de `reglas` y `tomas` | Nuevo | Opcional: batería de contraste sin peso (análisis §5, fase 3); fuera de este plan |
| 16 | Funciones de consentimiento, `NexoDataSource`, `supabase-server.ts` | `lib/consentimientos`, `lib/supabase` | Duplicado | **Lo nuestro.** No hace falta consentimiento nuevo (§3) |
| 17 | Cron dominical | — | — | **Descartado** |
| 18 | `nutri-ui` (Tailwind propio) | Sistema de diseño Amanecer, tablas densas | Duplicado | **Lo nuestro.** Sus componentes solo sirven de referencia funcional |
| 19 | Plan de carrera en Objetivos (Nexo) | `/preparar-carrera` (Objetivos ya enlaza ahí) | Duplicado | **Lo nuestro** |
| 20 | Traducciones de USDA al español (`traducciones_usda_es.csv`) | — | Nuevo | **Entra** con el subconjunto de §2.1: es trabajo del propio equipo (Pablo, cotitular), sin licencia aparte (decisión 4, 3-dic); copiada en `docs/specs/nutricion/datos/traducciones-usda-es.csv` y usada por `catalogo:alimentos-usda -- --traducciones` |

## 2. Datos

### 2.1 Migraciones (el número real es el siguiente libre al escribirla; hoy la 52 es `20261202120000_generar_al_recibir`)

**53 · `alimentos_de_referencia`** (A1)

Columnas:
- `fdc_id` int, clave primaria;
- `conjunto` (`SR Legacy 2018-04` | `Foundation 2026-04`);
- `nombre_es`, `nombre_en`;
- `categoria`: cereal, panadería, fruta, dulces, lácteo, bebida, legumbre, verdura o snack;
- `hidratos_100`: hidratos **disponibles**, sin fibra;
- `fibra_alta` bool: solo una marca para la línea de «poca fibra»; nunca se muestran gramos de fibra;
- `unidad` (g | ml);
- `porcion_g` y `descripcion_porcion`;
- `consultado` date.

Lo que **no** se guarda:
- ni kcal, ni proteína, ni grasa, ni sodio (C1 y minimización);
- nada de BEDCA ni de Open Food Facts.

Acceso:
- RLS: lectura para `authenticated` con rol de entrenador; escritura solo por el importador con `service_role`;
- sin acceso de `anon` ni de atletas.

Comentario de tabla con la atribución de USDA.

**54 · `bibliotecas_de_hidratos`** (A4)

Columnas:
- `id`;
- `coach_id`, FK a `profiles`, `on delete cascade`;
- `nombre` (1–80);
- `version` int;
- `estado`: `borrador` | `aprobada` | `retirada`;
- `por_defecto` bool, con un índice único parcial por `coach_id`;
- `contenido` jsonb, con un CHECK de tamaño (≤ 32 kB) y de forma (`alimentos` y `plantillas`); la validación fina es el código de A3;
- firma (§3.3): `firma_dn_nombre`, `firma_dn_colegio`, `firma_dn_numero`, `firma_dn_fecha`;
- `created_at` y `updated_at`.

Triggers:
- **cualquier cambio de `contenido` sube `version` y borra la firma**;
- `aprobada` exige que `contenido` no esté vacío.

En otras tablas:
- `informes_carrera.biblioteca_id` uuid null, FK con `on delete set null`;
- fila `nutricion_firma_dn_activa = 0` en `private.informes_parametros` (el interruptor, §3.3).

RLS:
- el entrenador ve y edita solo las suyas (`coach_id = auth.uid()`);
- **el atleta no tiene ningún permiso**: lee la copia de su versión aprobada.

Hay que ampliar `rgpd_borrar_*` **solo si** el borrado de un entrenador no cascada ya. No hay datos de atletas.

**Lo que no hace falta:**
- una migración para los productos (el importador ya hace upsert);
- tablas de evidencia;
- consentimientos nuevos.

### 2.2 Lo que se importa

| Dato | Filas | Desde | Cómo | Licencia y atribución |
|---|---|---|---|---|
| Subconjunto de USDA de fuentes de hidratos | ~2.600 de 7.582 (categorías de la fila 53, `cho_g ≥ 5`, `calidad = ok`; las 584 `cho_usda_incluye_fibra` se excluyen) | `kb/alimentos/food_items.csv` (filas `fuente = USDA_*`) | Un fichero versionado `docs/specs/nutricion/datos/usda-hidratos-2026-12.csv` + `npm run catalogo:alimentos-usda` (en seco por defecto, `--apply`), como `catalogo:productos-nutricion` | CC0. Atribución «U.S. Department of Agriculture, Agricultural Research Service. FoodData Central» en la pantalla de la biblioteca y al pie de la tabla del informe (ya existe `ATRIBUCION_USDA`). Los nombres en español son **de Pablo**: trabajo del propio equipo (Pablo, cotitular), sin licencia aparte (decisión 4); las cifras, solo las oficiales de USDA |
| Productos de fabricante | 37 + 76 correcciones | `correcciones_marcas.csv` y las filas `fabricante` | Pasados **por unidad** a `docs/specs/preparar-carrera/datos/productos-pablo-2026-11.json` con el formato del importador. `verificado = false` hasta que el entrenador los confirme | Dato factual de etiquetado; `fuente_url` y la fecha de cada fila |
| Fichas de evidencia | 0 por defecto | `kb/evidencia/claims.jsonl` | Contraste en `docs/` (decisión 3). Si el dueño elige el RAG: solo las variables de carrera (`cho_g_h_durante`, `cho_carga_g_kg_dia`, `comida_pre_*`, `cafeina_mg_kg`, `ratio_glucosa_fructosa`, `cho_post_g_kg_h`), unas 1.100, por `lib/knowledge/ingest.ts` | Citas cortas con referencia (art. 32 LPI). El manifiesto **no recoge la licencia** de cada paper. Su compilación es trabajo del propio equipo (Pablo, cotitular): sin licencia aparte; las licencias de los papers siguen siendo de cada editorial |
| BEDCA | 0 | — | Nunca sin la autorización escrita de AESAN (DU-17; se pide gratis) | — |
| Open Food Facts | 0 en bloque | — | — | ODbL: atribución y share-alike si se publicara |

## 3. Puerta legal por función

### 3.1 La norma (la misma lectura que VALIDACION-PLAN-COMIDAS §3–§8; no se releyó hoy)

- **LOPS art. 7.2.g:** «alimentación de la persona… adecuada a las necesidades fisiológicas». No es una reserva cerrada (apertura del 7.2).
  - El núcleo que reclamaría el colegio (CGCODN 2021): **individualizar una prescripción dietética** y **evaluar, diagnosticar, tratar y hacer seguimiento**.
- **CP art. 403:** exige un **acto propio** de una profesión con título reservado, o **presentarse** como tal profesional (403.2).
  - Una guía general de hidratos para la carrera, con ideas intercambiables y sin evaluar a la persona, no es ese acto.
  - Si existe riesgo, nace de las filas X1–X11 de §0.2.
- **RD 1907/1996:** prohíbe, en la **promoción**, sustituir el régimen de alimentación (4.8), atribuir propiedades a un alimento (4.9) y sugerir que potencia el rendimiento (4.12).
  - El informe es la prestación del servicio, no publicidad.
  - La página pública y los correos no pueden decir «la biblioteca que te hará más rápido».
- **Consumo (TRLGDCU, LCD 5 y 7):** no puede dar a entender un servicio sanitario. La defensa es la diligencia: fuente, traza, revisión del entrenador y derivación.

### 3.2 Qué cambia frente a VALIDACION-PLAN-COMIDAS y por qué sigue siendo guía general

| Novedad | Efecto | Veredicto |
|---|---|---|
| Las ideas las escribe el **entrenador**, no el código | Riesgo: que escriba un menú o la palabra «dieta» | Lo cubre un **validador** en el borde (A3): enum de momentos, sin campos de otros nutrientes, `buscarFrasesProhibidas` con los patrones nuevos de VALIDACION-PLAN-COMIDAS §11.3 y marcas solo del catálogo |
| La misma biblioteca sirve a muchos atletas | **A favor**: demuestra que es genérica, no individual | Refuerza el «no es acto propio» |
| La persona **combina** ideas en Nexo para llegar a la cifra | Elige ella y no se guarda (X5) | Igual que «cámbialos por lo que te siente bien» (C3) |
| Línea de después de meta (R13) | Es otro momento de la misma carrera | Solo hidratos y bebida, en texto general. Sin proteína (X1) y sin g/kg en el servidor |
| Firma de un dietista-nutricionista en la biblioteca | Un profesional real **revisa material genérico**, no atiende a personas | Bien si es verdad y hay contrato. El texto no puede sugerir consulta personal (LCD) |

### 3.3 La tabla y el interruptor

| Función | Ahora (guía general) | Necesita dietista-nutricionista | Prohibido |
|---|---|---|---|
| Biblioteca de ideas de hidratos (carga, desayuno del día D, después de meta), del entrenador | **Sí** | — | — |
| Asignarla a un informe y verla en la revisión del motor único | **Sí** | — | — |
| Combinar ideas en Nexo (en el dispositivo) y escalar con el peso en el dispositivo | **Sí** | — | — |
| Productos de fabricante en el catálogo | **Sí** (`verificado`) | — | — |
| Ejemplos de **comida completa** (con la ración de proteína y grasa) en la ventana de la carrera; recuperación con proteína | — | **Nivel 2**: biblioteca genérica firmada | — |
| Bibliotecas de días de entreno (combustible por tipo de sesión) | — | **Nivel 2** | — |
| Kcal y macros diarios, periodización de hidratos por día, capa de Temporada, punto del Calendario | — | **Nivel 3**: responsable profesional, historia clínica y contrato (análisis §3) | — |
| Asistente de IA de nutrición | — | Nivel 3, y nunca con el nombre «nutricionista» | Con ese nombre |
| Check-in, REDs y LEA, peso en el servidor, analíticas, suplementos | — | — | **Sí** (MDR, RGPD art. 9, X4–X7) |
| Menores | — | — | **Sí** (X9) |

**El interruptor** (decisión 5, la opción barata):
- **Qué se construye:**
  - la fila `nutricion_firma_dn_activa` en `private.informes_parametros`, con valor 0;
  - las cuatro columnas de firma, que se borran al editar.
- **Con la fila a 0:**
  - los campos de firma no se pueden rellenar;
  - el informe no dice nada de dietistas, salvo la derivación de C12.
- **Con la fila a 1, que solo pone el dueño cuando hay un contrato firmado:**
  - el entrenador anota la firma de una biblioteca;
  - el informe añade «Ideas revisadas por {nombre}, dietista-nutricionista colegiado/a n.º {n} ({colegio}), el {fecha}. Son ideas generales, no una consulta».
- **El nivel 2 NO se construye detrás del interruptor.** Es esquema nuevo (campos de proteína y grasa) y pide revalidar §0.2. Se diseñará cuando haya firmante. Así no queda código dormido que alguien encienda sin firma.

**Documentos que cambian (A0):**
- `VALIDACION-BIBLIOTECAS.md`: delta de VALIDACION-PLAN-COMIDAS con §0.2 y §3.2;
- `CHECKLIST.md`: AB-04 revalidado; H-14 «bibliotecas solo de hidratos»; DU-18 «firma de un dietista-nutricionista»;
- `EIPD.md`: R-30 «una biblioteca se percibe como menú»; baja × media; medidas X1–X11; residual bajo;
- `REGISTRO.md`: el entrenador como autor de contenido, sin datos nuevos de atletas;
- `TEXTOS.md`: «ideas de tu entrenador»;
- ~~licencia de Pablo~~: no hace falta (trabajo del propio equipo (Pablo, cotitular), 3-dic); queda por pedir solo la de BEDCA (AESAN, DU-17).

## 4. Fases y paquetes de trabajo (propiedad de ficheros disjunta)

**Orden y dependencias:**
- Primero A0, A1, A2, A3 y A4, en paralelo.
- A5 necesita A3 y A4.
- A6 necesita A3, A4 y **que el agente de la carga haya cerrado pc-reglas-1.4**: hoy `reglas.ts`, `plan.ts` e `informe.ts` tienen cambios sin commitear.
- A7 necesita A6.
- La fase B necesita A6.

Cada paquete termina con `npm run typecheck`, `npm test` de lo suyo y, si toca un ESPEJO, `npm run espejo:check` en entrenos-atleta.

### Fase A: el entrenador

**Qué ve y qué hace el entrenador:**
1. En **Competiciones › Hidratos** (pestaña nueva junto a «Productos»), sus bibliotecas en una tabla densa: nombre, versión, estado, «por defecto», firma.
2. Al abrir una biblioteca: una fila por momento (desayuno, media mañana, comida, merienda y cena de la carga; desayuno del día D; desayuno del día D líquido; después de meta). En cada fila, sus ideas.
   - Cada idea combina raciones: busca el alimento en USDA, elige un producto del catálogo o escribe uno a mano «según etiqueta».
   - El código calcula los gramos de hidratos.
   - Una vista previa pinta la tabla de la carga de una carrera de muestra con esa biblioteca, usando el código del motor.
3. «Aprobar biblioteca» la deja `aprobada`. Solo una `aprobada` se puede asignar o marcar «por defecto».
4. **Asignación:**
   - en **Lanzar** y en la **revisión** de un informe, un selector «Ideas de hidratos: [la por defecto ▾]»;
   - cambiarla es un cambio de parámetros: el motor crea **otra versión** (`motivo = 'parametros'`) con la copia de la biblioteca en `entradas.parametros.R3.raciones`, `.R3.plantillas` (y R13);
   - lo aprobado no cambia si luego se edita la biblioteca;
   - la D-7 regenera con la copia vigente;
   - «Generar y entregar al recibir» (migración 52) solo usa la «por defecto» `aprobada`, o la del sistema.
5. **Cómo conecta con lo que ya existe:**
   - la carga de hidratos (R3) y el desayuno (R4) siguen calculando los **gramos** con la banda de consenso;
   - la biblioteca solo cambia **los ejemplos** de cada fila (`ejemplosDeHidratos`);
   - las tomas (TM) **no cambian**: durante la carrera manda el catálogo y lo elige la persona (decisión 6).

| WP | Qué | Ficheros (solo estos) | Hecho cuando |
|---|---|---|---|
| **A0** Legal | §3.3 en los documentos legales; sin carta de licencia para Pablo (trabajo del propio equipo (Pablo, cotitular); nunca se le cita como «nutricionista»); se mantienen las licencias de las fuentes externas (BEDCA, USDA, OFF) | `docs/legal/preparar-carrera/VALIDACION-BIBLIOTECAS.md` (nuevo), `CHECKLIST.md`, `EIPD.md`, `REGISTRO.md`, `TEXTOS.md` | Los veredictos de §3 están escritos con su condición y su comprobación |
| **A1** Alimentos USDA | El subconjunto (~2.600), su importador y la migración 53 | `docs/specs/nutricion/datos/usda-hidratos-2026-12.csv`, `scripts/catalogo/alimentos-usda.ts`, `lib/preparacion-carrera/bibliotecas/alimentos-desde-csv.ts` (+ `.test.ts`), `supabase/migrations/<ts>_alimentos_de_referencia.sql` (53), `lib/preparacion-carrera/migracion-alimentos-de-referencia.test.ts`, `package.json` (una línea), `scripts/README.md` (una línea) | En seco cuenta filas nuevas, iguales y descartadas con su motivo. Ninguna fila BEDCA ni OFF. Sin columnas de kcal, proteína o grasa (test sobre la migración). Los 16 `fdc_id` del JSON están y sus `hidratos_100` coinciden |
| **A2** Productos de fabricante | Los 37 + 76, por unidad, como candidatos | `docs/specs/preparar-carrera/datos/productos-pablo-2026-11.json`, `lib/preparacion-carrera/productos-pablo.test.ts` (lee el fichero con `productos-desde-json.ts`) | `catalogo:productos-nutricion -- --productos=…` en seco: altas y cambios, todas `verificado = false`, ninguna sin `fuente_url` |
| **A3** Modelo y validador (puro) | El tipo `Biblioteca` (= `{alimentos, plantillas}`, con `fuente` USDA, producto o etiqueta); `validarBiblioteca` (momentos cerrados, sin otros nutrientes, frases prohibidas, marcas solo del catálogo, topes de tamaño); `aParametros` (biblioteca → `R3.raciones` y `R3.plantillas`); la biblioteca del sistema (`raciones-de-hidratos.json`) pasa el validador | `lib/preparacion-carrera/bibliotecas/biblioteca.ts`, `validar.ts`, `a-parametros.ts` (+ tests). **Además**, si el agente de la carga no lo hizo: los patrones de VALIDACION-PLAN-COMIDAS §11.3 en `frases-prohibidas.ts` (+ test) | Test: la biblioteca del sistema es válida; «menú», «kcal», «20 g de proteína» o «Maurten» escrito a mano se rechazan; `aParametros` aplicado al JSON da los mismos ejemplos que hoy (no cambia nada) |
| **A4** Tablas y RLS | Migración 54 y sus consultas | `supabase/migrations/<ts>_bibliotecas_de_hidratos.sql` (54), `lib/preparacion-carrera/bibliotecas/queries.ts` (+ test), `lib/preparacion-carrera/migracion-bibliotecas.test.ts` (PGlite, como las demás) | Otro entrenador no ve la biblioteca (RLS). El atleta no tiene permisos. Editar `contenido` sube `version` y borra la firma. Con `nutricion_firma_dn_activa = 0`, la firma no se puede escribir. Sin la migración, la pantalla dice «sin activar», nunca «no hay nada» |
| **A5** Pantalla del entrenador | `/competiciones/hidratos` (lista y editor, iPad, tabla densa, sin leyendas) | `app/(app)/competiciones/hidratos/page.tsx`, `app/(app)/competiciones/hidratos/[id]/page.tsx`, `app/(app)/competiciones/hidratos/actions.ts` (fina: valida con A3 y escribe con A4; incluye buscar alimento), `components/competiciones/bibliotecas/*.tsx` (+ tests), `components/competiciones/cabecera.tsx` (una pestaña) | Crear, editar, aprobar, retirar y marcar por defecto funcionan. El buscador encuentra «arroz» y calcula los gramos. La vista previa coincide con la tabla del informe. Ningún texto de la pantalla usa el vocabulario prohibido |
| **A6** Enganche al motor único | Leer la biblioteca al generar (la del informe, si no la por defecto, si no la del sistema) y guardar su copia en `entradas.parametros`; columna `biblioteca_id`; el selector en Lanzar y en la revisión; la regla de la entrega automática | `lib/preparacion-carrera/motor/servidor.ts`, `motor/preparar.ts`, `components/competiciones/lanzar.tsx`, `components/competiciones/revision.tsx` (+ sus tests) | Cambiar la biblioteca crea una versión `parametros`; lo aprobado no cambia al editarla; la D-7 conserva la copia; un menor no ve ejemplos; `trazabilidad.test.ts` y `minimizacion-ia.test.ts` en verde |
| **A7** R13 «después de meta» | Primero un resumen de evidencia (AND/DC/ACSM 2016: la recarga rápida solo hace falta con < 8 h hasta la siguiente sesión; si no, comidas normales), después la regla y la sección del informe | `docs/investigacion/despues-de-meta-evidencia.md`, `lib/preparacion-carrera/reglas.ts` (R13, sin g/kg en el servidor) **+ su ESPEJO**, `lib/preparacion-carrera/informe.ts`, `motor/secciones.ts` (+ tests) | La sección tiene una línea general más dos ideas de la biblioteca, sin proteína ni cifras por kilo. `frases-prohibidas` en verde. `espejo:check` en verde |

### Fase B: Nexo (el atleta)

**Qué ve el atleta.** En su informe aprobado, «Tu carga de hidratos», con la misma tabla que hoy: hora, comida, gramos y dos ejemplos que ahora salen de las ideas de su entrenador. Además:
- un botón **«Combina tus ideas»** en cada fila: toca ideas de la biblioteca copiada en su versión, ve la suma frente a los gramos de la fila y puede imprimirlo;
- si usó la calculadora con su peso, la cifra de la fila es la escalada, también en el dispositivo;
- debajo de la tabla, las líneas fijas de C2 y C12 y la atribución de USDA;
- si la biblioteca está firmada y el interruptor está a 1, la línea de la firma.

**Lo que nunca ve:**
- la biblioteca como pantalla propia;
- nada fuera de su informe de carrera;
- nada si es menor.

| WP | Qué | Ficheros (entrenos-atleta salvo que se diga) | Hecho cuando |
|---|---|---|---|
| **B1** Combina tus ideas | Lo puro: sumar las ideas elegidas frente al rango de la fila. Componente del lado del cliente **sin red, sin storage, sin URL y fuera de todo `<form>`** (como la calculadora). Un filtro «oculta lo que no tomas», también solo en el dispositivo | `lib/preparacion-carrera/combinar-ideas.ts` (+ test; ORIGINAL aquí y copia en el entrenador vía `COPIAS_EN_EL_ENTRENADOR` para la pestaña «Nexo» de la revisión), `components/preparacion-carrera/ideas-de-la-carga.tsx` (+ `.module.css`, test), `scripts/espejo-check.ts` (una línea) | El test de «cero red, cero storage» (el de `calculadora-de-carga.test.tsx`) cubre también el componente. Un menor no lo ve. Imprimir funciona |
| **B2** El informe | Atribución de USDA y línea de firma condicional en la web y el A4 | `components/preparacion-carrera/informe-impreso-bloques.tsx` (ORIGINAL de Nexo; copia idéntica en el entrenador, que se lleva en el mismo paso), `components/preparacion-carrera/informe-web.tsx` (+ tests) | La pestaña «Nexo» de la revisión enseña lo mismo que ve el atleta. `espejo:check` en verde |
| **B3** El chat | El contexto lleva las ideas de su versión, para responder a «¿puedo cambiar la pasta por arroz?» solo con ideas y cifras de la estructura. La puerta «qué comí / ajústame la comida» se queda (VALIDACION-PLAN-COMIDAS §11.5; hacerla si falta) | `lib/preparacion-carrera/chat-contexto.ts`, `chat-salud.ts`, `chat-validador.ts` (+ tests) | Un número que no esté en la estructura se rechaza; «ajústame la comida» deriva al entrenador; las ideas nunca llegan a la IA de un menor |

## 5. Riesgos y decisiones del dueño

**Riesgos:**
- **Que otro agente pise los ficheros.** El agente de la carga tiene ahora mismo `reglas.ts`, `plan.ts` e `informe.ts`. A3 no los toca. A6 y A7 esperan a que cierre.
- **Que el entrenador escriba un menú.** Lo cierra el validador de A3. Si se relaja alguna condición de X1–X3, el riesgo pasa a medio y hay que revalidar.
- **Que la biblioteca cambie lo ya aprobado.** Se evita con la copia en `entradas`.
- **Que los ESPEJOS se separen.** `espejo:check` en cada WP que toca `reglas.ts`, el pintor o el JSON. Ojo: `raciones-de-hidratos.json` dice que su copia en Nexo está en `DATOS_COPIADOS`, pero hoy no está; lo cierra el agente de la carga.
- **BEDCA.** Ninguna cifra se publica sin la autorización de AESAN. Se pide gratis (DU-17).

**Las seis decisiones (va primero la recomendada):**

1. **¿Dónde se asigna una biblioteca?**
   - **Recomendado:** por defecto del entrenador más una elección por informe.
   - Alternativa: por atleta o por grupo. Se parece a una pauta continuada (X8).
2. **R13 «después de meta».**
   - **Recomendado:** una línea general más ideas, solo hidratos y bebida, sin g/kg en el servidor, tras su resumen de evidencia.
   - Alternativa: dejarlo fuera.
3. **Las fichas de evidencia de Pablo.**
   - **Recomendado:** contraste en `docs/` citando la fuente primaria.
   - Alternativa: cargarlas en el RAG. Necesita la licencia de cada paper (la compilación de Pablo es del propio equipo), y cuesta los embeddings.
4. **La licencia de Pablo.** **DECIDIDA 3-dic (el dueño): no hace falta; es trabajo del propio equipo (Pablo, cotitular).**
   - **Elegido:** usar sus traducciones y sus datos de fabricante como trabajo del propio equipo. A2 ya no está bloqueado. Se mantienen las licencias de las fuentes externas que compiló (BEDCA, AESAN por escrito; USDA, CC0; OFF, ODbL).
   - ~~Alternativa: pedirle licencia escrita~~ (descartada).
5. **La firma de un dietista-nutricionista.**
   - **Recomendado:** solo los metadatos y el interruptor a 0 ahora; el nivel 2 se diseña cuando haya firmante.
   - Alternativas: nada; o construir ya el nivel 2 apagado.
6. **Marcas en las bibliotecas.**
   - **Recomendado:** no. Las ideas son genéricas, y las marcas siguen saliendo solo de lo que elige la persona en el catálogo (H-10, §3.3 de marcas).
   - Alternativa: dejar que el entrenador sugiera productos del catálogo.
