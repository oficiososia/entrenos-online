# Metas de grupo mensuales y de récord

Diseño del 8-nov-2026. **Solo documentación**: no se ha tocado código, BD ni IA.
Maquetas en móvil (390 px): [`maquetas-movil.html`](maquetas-movil.html).
Parte de [`../PLAN.md`](../PLAN.md) y del censo `docs/entregables/insignias-y-motivacion-grupos.html`
(idea 5, «Reto del grupo con fecha»).

## 0. Cómo he leído el encargo

> «las metas de grupo hay que diseñarlas; lo de mes de récord podemos hacerlo para cada
> deporte, y luego en total, y luego por tiempo en las diferentes zonas»

Son **dos cosas que comparten medición**, y por eso se diseñan juntas (su mayor miedo es
el mismo concepto medido en dos sitios, `feedback_un_concepto_un_sitio`):

1. **«Mes récord» ya existe** como insignia PERSONAL (`mes_record`: el mes con más horas de
   su historia). Él pide ampliarla por deporte, en total y por zonas.
2. **Las metas del grupo**, que hoy son solo semanales (% de lo planificado), pasan a tener
   una versión MENSUAL de volumen y de récord del grupo.

Los dos se alimentan de **una sola función** que da, por atleta, mes y familia, lo hecho
(§5). Si él lo entendía de otra forma, la pregunta 1 lo corrige.

Vocabulario fijado (para no repetir colisiones, `feedback_vocabulario_suyo_vs_codigo`):
**meta** = objetivo del mes del grupo · **récord** = mejor mes del grupo hasta hoy ·
**tu parte** = lo que has aportado tú (solo lo ves tú) · **Mes récord** = la insignia personal
que ya hay · **Meta común** = la semanal que ya hay (no cambia ni se renombra).

---

## 1. Resumen de una pantalla

En `/grupo`, debajo de la Meta común semanal, una tarjeta **«Metas de noviembre · día 8 de 30»**:

- **Total del grupo**: `212 de 240 h`, barra cooperativa con DOS marcas: **Meta** (raya noche,
  lo alcanzable) y **Récord** (raya latón con estrella, lo grande). Chip «Al ritmo» / «Por delante».
- **Cuatro filas, una por deporte**: Natación (km), Bici (h), Carrera (km), Fuerza (sesiones),
  cada una con su barra de dos marcas y debajo **«Tu parte: 6,4 km»**.
- **Tiempo en zonas** (fase 3): **Fondo** (Z1–Z2, con meta y récord) y **Calidad** (Z4 en adelante,
  que se llena hasta lo planificado y no más).
- Tocar una fila abre una hoja con la historia de los últimos 6 meses del grupo (el récord en estrella).
- Al llegar a la meta o batir el récord: celebración al abrir la app (la misma de las insignias),
  insignia y aviso push al día siguiente. El día 1, resumen del mes cerrado.

Nunca aparece «te faltan X», ni quién aporta más, ni quién no aporta, ni la palabra lesión.

---

## 2. Propuesta recomendada

### 2.1 Principios (los que ya decidió, aplicados)

1. **Cooperativo, no un ranking.** Una barra del grupo. Ya hay cinco rankings para competir;
   esto es lo contrario (`PLAN.md`: «motivar al resto»).
2. **Se mide lo HECHO por actividades reales**, no lo planificado, y nunca de Strava
   (`source <> 'STRAVA'`, igual que `private.grupo_hecho`). Nada de `training_load` de icu
   (`project_carga_nuestra_tss_eco`).
3. **Cada uno compite contra sí mismo.** Una barra de grupo se justifica con una referencia
   PERSONAL por atleta (su media de 3 meses), no con kilómetros absolutos.
4. **Positivo siempre.** Quedarse corto se dice «96 % de la meta»; el ritmo del mes solo tiene
   «Al ritmo» y «Por delante».
5. **Parámetros, no constantes** (`lib/grupo-social/parametros.ts` + `private.grupo_social_parametros`):
   el +5 %, el tope del 130 %, los 3 meses de referencia, las bandas de zonas.

### 2.2 Familia A · Meta por deporte

| Deporte | Qué suma el grupo | Por qué esa unidad |
|---|---|---|
| Natación | **km** (distancia de las actividades) | En piscina el reloj mide bien; es como se habla de nadar |
| Carrera | **km** | Idem. Los desniveles se ven como dato secundario («+8.420 m»), no como meta |
| Bici | **horas** (tiempo en movimiento) | El km en rodillo/virtual y con viento no es comparable; las horas sí, y son lo que el plan presupuesta |
| Fuerza | **sesiones** hechas | La fuerza no tiene km ni TSS (`motivo-sin-tss.ts`); la sesión es la unidad que él ya cuenta |

**Desnivel**: NO es meta fija. En interior es 0, el barométrico es ruidoso y premia vivir en
la montaña. Queda como **reto temático opcional** que el entrenador lanza desde el tablón
(«Everesting del grupo en noviembre»), con la misma maquinaria (§2.5) y su propia barra.

### 2.3 Familia B · Meta total

**Horas de todas las disciplinas** (natación + bici + carrera + fuerza, tiempo en movimiento).
No es una métrica nueva: es la del ranking «Horas» y la del Total de la tabla de volúmenes.

- Disponible en el 100 % de las actividades (no depende de umbrales; ECO y TSS son `null`
  sin FTP/CSS o sin umbral de pulso, y en fuerza).
- Lo «justo entre deportes» se resuelve por la **referencia personal** (§2.4), no por la unidad:
  cada atleta compite contra su propio mes típico.
- **El ECO (la moneda de Cejuela) queda para el entrenador**: columna «Carga ECO» en su panel
  y en el mes cerrado. Si el dueño prefiere ECO para todos, es la pregunta 3.

### 2.4 Cómo se fija el objetivo (automático, con el entrenador al volante)

Por atleta, deporte y mes:

```
referencia(atleta, deporte, mes) =
    media de lo hecho en sus 3 últimos meses CERRADOS (≥ 1 mes de datos;
    si hay menos de 3, la media de los que haya)
    — sin histórico en ese deporte: la mediana de las referencias del grupo
    — y si el plan del mes de ese atleta es menor, manda el plan (ver «lesiones»)

META del grupo   = Σ referencias de los participantes × 1,05      (parámetro)
RÉCORD del grupo = mejor mes histórico de la SUMA CON TOPE de los participantes de HOY
```

- **Se congela el día 1** (06:00 UTC, el cron que ya existe): el objetivo no se mueve si
  alguien entra o sale a mitad de mes (los que entran suman al mes siguiente).
- **Récord «con los de hoy»**: se calcula solo con lo que hicieron los miembros ACTUALES. Así un
  grupo que cambia de gente no tiene récords imposibles de gente que ya no está.
  Necesita ≥ 3 meses de histórico (`mesRecordMinimoMeses`, ya existe); sin él, solo hay meta.
- **El entrenador puede** (panel «Comunidad», pestaña nueva «Metas»): cambiar el objetivo de
  una familia, marcar el mes como **descarga** (meta ×0,75) o **sin meta**, y **excluir en
  silencio** a un atleta ese mes. Solo él ve los números por atleta.
- Pendiente de confirmar en código: que la fase «descarga/taper» del bloque (`descargas.ts`)
  pueda proponer sola el modo «descarga» del mes; si no, lo pone él.

### 2.5 Reparto del mérito: ni uno carga al grupo, ni se presiona a nadie

**Tope por atleta (130 % de su referencia).** Lo que cuenta de cada uno para la barra es
`min(real, 1,3 × su referencia)`. Ejemplo: Luis tiene referencia 12 km de nado y hace 30:
a la barra entran 15,6. Él ve sus 30 km reales en «Tu parte» (no se le recorta nada a él);
la barra común no depende de un solo atleta. El mismo tope se aplica al calcular el récord,
para que sea alcanzable sin el «fuera de serie».

**Lesionados** (la lesión no sale NUNCA hacia otro atleta; `private.grupo_semanas`
ya lo documenta):

1. La referencia es la MENOR entre la media de 3 meses y **lo planificado ese mes** (si hay plan).
   El entrenador ya adapta el plan por lesión (`adaptarPorLesion`, `carga-por-etapa.ts`), así
   que la referencia de un lesionado baja sola, sin que el sistema mire el campo lesión.
   Es la misma regla de las insignias: «lo que se mide es el plan ya adaptado».
2. Con referencia 0 (plan vaciado) el atleta no pesa en el objetivo y su aporte no se
   cuenta; en su pantalla solo ve «Tu parte», sin explicación ni juicio. Si hace un nado
   suave, ve el nado en «Tu parte».
3. **Nunca se muestra** un objetivo individual, un «te faltan», un puesto ni la cola.
4. En la insignia (§2.8): basta aportar **≥ 1 actividad** ese mes en el deporte para recibirla.
   Un lesionado que nada 2 km cuenta como parte del grupo.
5. Exclusión manual silenciosa del entrenador (viaje, enfermedad, lesión larga): el atleta ve
   su «Tu parte» y nada más.

**Grupos pequeños.** Igual que la meta común (`metaMinimoParticipantes` = 3): si quien mira
no tiene ≥ 3 OTROS con referencia dentro, la barra solo dice si se alcanzó la meta y NO enseña
cifras (en un grupo de 3, el total delata lo del otro). No se enseña nunca el número de
participantes en pantalla del atleta.

### 2.6 Familia C · Tiempo en zonas

Las zonas son las de la app: **8 bandas Z1–Z8** (`ZONAS_POR_DEPORTE`, `lib/zones.ts`; él dijo
Z1–Z7, la Z8 «potencia láctica» se agrupa con Z7 en la banda alta). Cada una en fracción del
umbral del atleta de ese día, así que **el tiempo en zona es comparable entre atletas y entre
deportes**: justo lo que no es el kilómetro.

Bandas por defecto (parámetro editable):

| Banda | Zonas | Tipo de meta | Por qué |
|---|---|---|---|
| **Fondo** | Z1+Z2 (hasta el umbral aeróbico, VT1; «Z2 son las del VT1») | Volumen: **meta + récord**, igual que A y B | Es el sustrato (macro-Z1 de Cejuela, 83–88 % del tiempo). Más tiempo aquí es seguro |
| **Calidad** | Z4 en adelante (Z4–Z8) | **Cumplimiento**: se llena hasta lo **planificado** por el entrenador en esas zonas, y **no hay récord** | Un récord de «más horas fuertes» empuja a ir más duro y a lesionarse, contra la doctrina (piramidal en base, polarizada en específico). Lo planificado ya lleva la fase y la lesión |

La Z3 («entre umbrales») no tiene meta: nadie la quiere de objetivo. (Nota de doctrina: el anclaje
de Cejuela dice gris = Z3+Z4, y él dijo «calidad Z4+». Está como parámetro; si Borja quiere
Z5+ es cambiar un número.)

**Dos condiciones antes de construirla** (por eso va la ÚLTIMA fase):

1. **Los minutos por zona no se guardan hoy.** `minutosPorZona` (`lib/actividades/eco-de-actividad.ts`)
   existe y es la fuente, pero solo se persiste el ECO resultante. Hay que guardar el reparto
   (columna `zonas_min`, §6). No usar las `hr_zone_buckets` de icu: no nos fiamos de intervals
   para cálculos y son solo de pulso.
2. **Calidad de la medida.** Sin streams, `minutosPorZona` mete TODO el tiempo de la actividad en
   la zona de su IF medio: una sesión de series se queda en Z2 y la Calidad sale subestimada
   (sobre todo en nado). Y el pulso se lee con las bandas del deporte de forma PROVISIONAL
   (`ECO_POR_PULSO_CON_LAS_BANDAS_DEL_DEPORTE`; dudas pendientes de Borja). **Antes de empezar,
   medir** qué porcentaje de actividades de los últimos 90 días tiene streams; con menos del
   70 % la Calidad no se lanza (el Fondo, que es robusto a esto, sí).

### 2.7 Cuándo se celebra

| Momento | Qué pasa | Cómo |
|---|---|---|
| Se alcanza la META | Sello dorado (la celebración MEDIA que ya decidió) | Al abrir la app; push al día siguiente |
| Se bate el RÉCORD | Pantalla de desbloqueo + insignia (maqueta 4) | Al abrir la app; push al día siguiente |
| Día 1, mes cerrado | Resumen «4 metas de 6» fijo arriba la primera semana | Cron 06:00 UTC; push |
| 5 días antes del fin | Empujón **solo si es alcanzable** (≥ 85 % y proyección ≥ 95 %) | Push, máx. 1 |

Los hitos los detecta el cron diario que ya existe (`/api/cron/grupo`, 06:00 UTC), así que el
push llega «al día siguiente por la mañana», no al instante. Acepto esa latencia a cambio de no
montar un disparador por actividad. La celebración EN PANTALLA es en vivo (se calcula al abrir).
Nunca hay aviso de «vais mal». Máximo un push de metas por día y por atleta.

### 2.8 Insignias de grupo que nacerían

Mismo molde que `primera_distancia` (una familia, un dorsal de color por deporte), para no
disparar los dibujos:

| Clave (por deporte: natacion · ciclismo · carrera · fuerza · total) | Cuándo | Quién la recibe |
|---|---|---|
| `meta_mes_*` · **«Meta del mes»** | El grupo alcanza la meta del mes | Quien aportó ≥ 1 actividad ese deporte y comparte |
| `record_grupo_*` · **«Récord del grupo»** | El grupo bate su mejor mes | Idem |
| `fondo_del_grupo` · `calidad_cumplida` (fase 3) | Banda Fondo en meta · Calidad cumplida | Idem |

- Periodo de la insignia = el mes (`YYYY-MM`, `claveMes`); `grupo_insignias` ya es único por
  atleta + clave + periodo. `inicioInsignias` se respeta (no se reparten meses pasados).
- **Además**, el `mes_record` personal se amplía a las mismas familias (por deporte, total, Fondo)
  con la MISMA función de medición (pregunta 1). Es lo que él pidió con esas palabras.
- **No se montan ahora**: otra sesión está editando `lib/insignias` y los dibujos (esmalte v2).
  Las claves y la regla pura (`lib/grupo-social/insignias.ts`) se añaden cuando esa sesión cierre;
  hasta entonces las metas se celebran con el sello y la pantalla, sin insignia.

### 2.9 Notificaciones push

Se reutiliza todo: emisor VAPID de Nexo, `grupo_avisos_enviados` para no repetir, el cron.
Tipos nuevos: `meta_mes` · `record_grupo` · `cierre_mes` · `empujon_mes`. Título «Tu grupo».
Destinatarios: los participantes que comparten (los demás no ven la sección). Textos en la maqueta 5.
Sin reintentos ni agrupación extra: son 4 al mes como mucho.

### 2.10 Qué ve el entrenador

Pestaña **«Metas»** dentro de «Comunidad» (tabla densa, sin leyendas — `feedback_tablas_sin_texto_ia`):
una fila por familia con objetivo, récord, hecho, ritmo, % y **columna por atleta** (aporte real,
aporte contado, referencia), modo del mes y botones **Descarga / Sin meta / Cambiar objetivo /
Excluir atleta**. Él ve a todos (ya los ve en los rankings); el atleta, nunca a los demás.

---

## 3. Qué datos hay ya y cuáles faltan

| Dato | Estado | Dónde |
|---|---|---|
| Tiempo y distancia hechos, sin Strava | **Hay** | `private.grupo_hecho` (segundos, metros por actividad/sesión) |
| Desnivel por actividad | Hay en la tabla, **no en `grupo_hecho`** | `intervals_activities.total_elevation_gain` |
| TSS y ECO nuestros | **Hay** (124/124 rellenos) | `intervals_activities.tss/eco`, `cargaDeActividad` |
| Quién es visible/consiente, mayores de 16 | **Hay** | `private.grupo_autores_visibles`, `grupo_social_ajustes` |
| Semanas/meses y Madrid | **Hay** | `lib/grupo-social/semana.ts` (`claveMes`, `mesCerrado`, `mesAnterior`) |
| Cron diario + push + dedupe | **Hay** | `/api/cron/grupo`, `grupo_avisos_enviados` |
| Parámetros configurables | **Hay** | `parametros.ts` + `private.grupo_social_parametros` |
| Histórico mensual por atleta y deporte | **Falta** (se calcula; hoy solo `meses[]` de segundos totales para `mes_record`) | función nueva, §6 |
| Minutos por zona | **Falta persistirlos** (la función existe) | columna `zonas_min` |
| Plan del mes por atleta y por zona (para referencia y Calidad) | Hay las piezas (`totales-por-disciplina.ts`, `porZona` de `carga-del-plan.ts`), **falta exponerlas por RPC** | RPC |
| Histórico de TrainingPeaks (años) para récords | Existe `trainingpeaks_activities` pero **`grupo_hecho` no lo lee** | decisión aparte |
| Consentimiento de zonas | **Falta** | columna nueva |

Aviso: sin ≥ 3 meses de histórico en intervals.icu de TODO el grupo, el récord no sale al principio
(solo la meta). Mirar cuántos meses tiene realmente cada atleta antes de prometerlo.

---

## 4. RGPD, privacidad y riesgos

(partiendo de `project_rgpd_derechos_nov` y `docs/legal/PENDIENTE-responsable.md`; nada de esto toca IA ni subencargados)

1. **El tiempo en zonas se deriva de pulso/potencia = dato de salud potencial (art. 9).** Por eso
   tiene **interruptor propio**, apagado por defecto y registrado en
   `grupo_consentimientos_historial`. Solo se guardan minutos por zona, **nunca** el pulso, la
   potencia, el ritmo ni el GPS. Las metas de volumen (A y B) usan el permiso que ya existe,
   «Compartir mis entrenos» (duración y distancia ya se comparten en el feed).
2. **Reidentificación en grupos pequeños.** Mitigado: mínimo 3 OTROS por familia, sin recuento de
   participantes, y las cifras de cada atleta no salen NUNCA de su propia pantalla (RPC solo del
   propio atleta). Con exclusión silenciosa del entrenador, la barra no delata a nadie.
3. **El récord «con los de hoy» reprocesa datos antiguos** de quienes hoy consienten. Es el mismo
   caso que `mes_record`. Hay que decirlo en el texto del permiso («incluye tu histórico»); si él
   prefiere que el récord solo cuente desde el consentimiento, es un cambio de una línea.
4. **Retirar el permiso** quita al atleta de la meta, del récord y de la referencia en la siguiente
   foto (si es a mitad de mes, la barra se recalcula con los que quedan; el objetivo congelado se
   reduce en su referencia). Su `private.grupo_metas_referencias` se borra en cascada con el atleta
   y entra en «Descargar mis datos» con lo del grupo.
5. **Lesiones**: nunca un campo lesión en una RPC que salga hacia otro atleta; la referencia usa
   el plan, no el flag (§2.5). Hay que añadir a la batería del validador un caso: «dos
   meses con la misma composición, uno con un lesionado, ¿se deduce quién?» con grupos de 3 a 5.
6. **Menores de 16 y Strava**: fuera, como en todo lo social.
7. **Presión social.** La barra es cooperativa, pero un grupo pequeño puede señalar al «que no
   llega». Mitigaciones: tope 130 %, sin cifras por debajo de 3 otros, sin «tu parte» vs «lo que
   falta», y el entrenador puede silenciar la sección o el mes.
8. **Entrada en `PENDIENTE-responsable.md`**: añadir el tratamiento «metas de grupo» (finalidad,
   base, retención de las fotos mensuales). Lo hace el dueño/oficiosos, no el código.
9. **Calidad de la medida de zonas** (§2.6): una Calidad mal medida premia o castiga sin razón.
   Va la última, tras medir cobertura de streams.

---

## 5. Lógica: un concepto, un sitio

Nada de código ahora; así quedaría, para que el encargo posterior no duplique nada:

- **Puro**: `lib/grupo-social/metas-mes.ts` (+ test, ESPEJO idéntico en Nexo como el resto de
  `lib/grupo-social/`): `referenciaDeAtleta`, `aporteConTope`, `objetivoDelMes`, `recordDelGrupo`,
  `ritmoDelMes`, `estadoDeMeta`. Lo ya existente se REUSA: `claveMes`, `mesCerrado`,
  `mesAnterior` (`semana.ts`), `PARAMETROS_GRUPO_SOCIAL`.
- **Una medición**: `private.grupo_mes_atleta(athlete_id[], desde, hasta, familia)` que devuelve lo hecho
  por atleta y mes (`grupo_hecho` + desnivel + fuerza + `zonas_min`). La usan las metas, el
  récord, el `mes_record` personal y «Mis aportes». Si ya existe algo parecido (`meses[]` de
  `grupo_estadisticas_para_insignias`), se **sustituye por esta**, no se añade al lado.
- **Parámetros** nuevos en el mismo sitio de siempre: `metasMesFactor` (1,05),
  `metasMesTope` (1,3), `metasMesMesesReferencia` (3), `metasMesBandas` (Fondo Z1–Z2, Calidad Z4+),
  `metasMesEmpujonDias` (5). `parametros.test.ts` los ata a la BD.

---

## 6. Tablas y migraciones (descritas, no aplicadas)

Una migración por fase. Recordatorio: `apply_migration` se corta con SQL grande; las pega el dueño
en el editor (`project_grupo_social`).

**Fase 1 (volumen: deportes + total).**

- `public.grupo_metas_mes` (`group_id`, `mes date` primer día, `clave` en
  `natacion|ciclismo|carrera|fuerza|total|fondo|calidad`, `unidad` km|h|sesiones, `objetivo numeric`,
  `record_previo numeric`, `modo` `auto|manual|descarga|sin_meta`, `fijado_por uuid null`,
  `meta_alcanzada_en timestamptz`, `record_alcanzado_en timestamptz`, `creada_en`).
  Único (`group_id`, `mes`, `clave`). RLS: lectura solo por RPC (como el resto de lo social).
- `private.grupo_metas_referencias` (`group_id`, `mes`, `clave`, `athlete_id` → cascada, `referencia`,
  `activa bool`, `excluida_por_entrenador bool`). **Privada**, nunca expuesta a otro atleta.
- RPC lectura: `grupo_metas_mes(p_group_id, p_mes)` (atleta o entrenador; agregado con tope; cifras a
  NULL si < 3 otros), `grupo_mis_aportes_mes(p_mes)` (solo lo propio),
  `grupo_metas_historial(p_group_id, p_n)` (agregados de los últimos meses, para la hoja).
- RPC entrenador: `grupo_metas_fijar(p_group_id, p_mes, p_clave, p_objetivo, p_modo)`,
  `grupo_metas_excluir(p_group_id, p_mes, p_athlete_id, p_excluir)`. Comprueban
  `fn_grupo_del_entrenador()`.
- RPC cron con secreto `grupo_cron`: `grupo_metas_abrir_mes` (día 1: congela objetivo y récord),
  `grupo_metas_hitos` (detecta meta/récord/cierre, devuelve a quién avisar y a quién dar insignia).
- Índice en `intervals_activities (athlete_id, start_date_local)` si no está (récord = leer meses).

**Fase 2 (insignias y avisos).** Sin tablas: claves nuevas en `lib/grupo-social/insignias.ts`
(`grupo_insignias` ya vale) y tipos de aviso en `grupo_avisos_enviados`. Espera a que cierre la
sesión que edita `lib/insignias`.

**Fase 3 (zonas).**

- `intervals_activities.zonas_min jsonb` y `trainingpeaks_activities.zonas_min jsonb`
  (`{"Z1": 31.2, "Z2": 18.0, …}` en minutos), más `zonas_min_motivo` si no se pudo calcular.
  Escritura por el mismo camino que `eco` (`grant update` + la función que ya escribe
  `{id,tss,if_factor,eco,carga_base,carga_motivo}`) y `scripts/rellenar-carga-nuestra.ts`
  ampliado, con su `--deshacer`.
- `grupo_social_ajustes.aporta_zonas boolean not null default false` + `aporta_zonas_en timestamptz`
  y la misma columna en `grupo_consentimientos_historial`. **Sin subir `consentimiento_version`**
  (no obliga a repetir los tres permisos): Nexo enseña el cuarto interruptor como tarjeta aparte
  (maqueta 3).
- `grupo_metas_mes` ya admite `fondo`/`calidad`; el objetivo de Calidad sale del plan
  (`porZona` de lo puesto) en `grupo_metas_abrir_mes`.

---

## 7. Fases

1. **Fase 1 · volumen** (sin permiso nuevo, sin dibujos): Total + 4 deportes con meta, récord, tope,
   hoja de detalle, celebración con sello, panel del entrenador, aviso de meta/cierre.
2. **Fase 2 · insignias y `mes_record` ampliado**, cuando cierre la sesión de insignias.
3. **Fase 3 · zonas**, tras medir cobertura de streams, tras la respuesta de Borja sobre zonas de pulso
   y con su interruptor propio.

Verificación como todo lo social: Nexo a 390 px con un grupo de 6+ atletas de prueba (uno
«lesionado» y uno «fuera de serie» para ver el tope y la exclusión), entrenador a 1366×1024, y un
validador que intente tumbarlo (deducir lesionados, fugas entre grupos, menores, Strava, columnas
prohibidas).

---

## 8. Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| **Ranking de aportes («MVP del mes»)** | Contradice «que motiven al resto», pone al que más hace como protagonista y señala al que menos. Ya hay cinco rankings |
| **Objetivo fijo escrito a mano cada mes por el entrenador** (estilo retos de TrainingPeaks) | Trabajo recurrente por grupo y deporte, no se adapta a la gente que entra o sale. Se queda solo como sobrescritura |
| **Total en TSS** | El sTSS de nado es el menos fiable, la fuerza no tiene TSS y depende de umbrales bien puestos; además el dueño rechazó el TSS de icu |
| **Total en ECO para todos** | Mejor en teoría (pondera intensidad y deporte), pero `null` sin umbrales y sin fuerza: dejaría atletas fuera de la meta sin que lo sepan. Se queda en el panel del entrenador |
| **Desnivel como meta fija** | Interior = 0, barométrico ruidoso, premia la geografía. Solo como reto temático |
| **Récord sin tope por atleta** | Un fuera de serie lo deja inalcanzable y el grupo deja de mirar la barra |
| **Excluir automáticamente a los lesionados** | Delata la lesión por ausencia y por el salto del objetivo mes a mes. Sustituido por «manda el plan adaptado» + exclusión silenciosa del entrenador |
| **Mostrar el objetivo individual («te faltan 12 km»)** | Presión sobre lesionados y quien tiene mala semana; el diseño del grupo es cooperativo |
| **Calidad como récord de volumen** (más horas en Z4+) | Empuja a ir más duro y a lesionarse, contra la doctrina polarizada/piramidal. Va como cumplimiento con techo |
| **Zonas desde `hr_zone_buckets` de icu** | Solo pulso, y el dueño no se fía de icu para cálculos; ya hay `minutosPorZona` nuestro |
| **Push en tiempo real al cruzar la meta** | Exige disparador por actividad; el cron diario basta. La celebración en pantalla sí es en vivo |
| **Sustituir la Meta común semanal por la mensual** | La semanal mide CUMPLIMIENTO del plan (% de sesiones); la mensual mide VOLUMEN. Son complementarias y baratas |
| **Récord con todos los que hubo alguna vez** | Imposible de batir cuando alguien se va; «con los de hoy» es más justo |

---

## 9. DECISIONES PARA EL DUEÑO

Seis preguntas cerradas, con mi recomendación en primer lugar.

1. **¿«Mes récord» son las dos cosas a la vez?** Ampliar la insignia personal `mes_record` (por
   deporte, total y por zonas) **y** crear las metas/récords del grupo con la misma medición.
   **Recomiendo: sí, las dos.** Alternativa: solo las metas del grupo.
2. **¿Objetivo automático con el entrenador al volante?** Meta = media de los 3 últimos meses del
   grupo + 5 %, récord como segunda marca, y él puede cambiarla, marcar descarga o silenciar un mes.
   **Recomiendo: sí.** Alternativa: lo fija él a mano cada mes.
3. **¿Meta total en horas (el entrenador ve además el ECO) o en carga ECO para todos?**
   **Recomiendo: horas** (existe en el 100 % de las actividades y en fuerza).
4. **¿Zonas con dos metas: Fondo Z1–Z2 como volumen con récord, y Calidad Z4+ como «cumplir lo
   planificado» sin récord, con interruptor propio y construidas las últimas?**
   **Recomiendo: sí.** Alternativa: solo Fondo, sin Calidad.
5. **¿Mérito repartido con tope del 130 % de la referencia propia, y la insignia para quien aporte
   al menos una actividad (sin mínimo mayor)?** **Recomiendo: sí.** Alternativa: exigir al menos
   el 50 % de su referencia para recibirla.
6. **¿Unidades por deporte: nado en km, carrera en km, bici en horas, fuerza en sesiones, desnivel
   solo como dato y reto temático?** **Recomiendo: sí.** Alternativa: todo en horas.

---

## 10. DECISIONES TOMADAS (8-nov-2026) y estado de la fase 1

El dueño aprobó las seis recomendaciones de §9 («sí» a todas) y pidió implementar.

| # | Decisión |
|---|---|
| 1 | «Mes récord» es doble: se amplía el `mes_record` personal (por deporte, total y zonas) **y** nacen las metas del grupo con la misma medición (`private.grupo_mes_atleta`). |
| 2 | Objetivo automático (Σ media de 3 meses × 1,05) con el entrenador al volante (cambiar, descarga, sin meta, excluir). |
| 3 | Total en horas; el ECO queda para el entrenador. |
| 4 | Zonas: Fondo Z1–Z2 con récord y Calidad Z4+ como cumplimiento, permiso propio, al final. |
| 5 | Tope del 130 % de la referencia propia; insignia a quien aporte ≥ 1 actividad. |
| 6 | Nado km, carrera km, bici h, fuerza sesiones; desnivel solo dato/reto. |

**Hecho en la fase 1 (sin commit, migración SIN aplicar):**

- Migración `supabase/migrations/20261108130000_metas_mensuales_grupo.sql` (el prefijo `…120000` ya lo usa la de insignias de desnivel). Tablas `public.grupo_metas_del_mes` y `private.grupo_metas_referencias`; medición `private.grupo_mes_atleta`; RPC `grupo_metas_mes`, y del entrenador `grupo_metas_detalle`, `grupo_metas_ajustar`, `grupo_metas_excluir`. Parámetros `metas_*` en `private.grupo_social_parametros`.
- Puro, idéntico en las dos apps: `lib/grupo-social/metas-mes.ts` (+ test). Fórmulas, ritmo, meses a mostrar, formato y vista.
- Nexo: `lib/grupo-social/metas-mes-lecturas.ts`, `components/grupo-social/metas-del-mes.tsx` (+ `.module.css`) y la tarjeta en `app/(app)/grupo/page.tsx`, debajo de la Meta común. Sin la migración aplicada la tarjeta no sale (`no_disponible`), no hay error.
- Entrenador: `lib/grupo-social/metas-mes-queries.ts`, `app/(app)/athletes/grupos/metas-mes-actions.ts`, `components/grupos/comunidad/metas-del-mes.tsx` y tarjeta «Metas del mes» en la pestaña Comunidad.
- Test de la migración sobre PGlite (`lib/grupo-social/migracion-metas-mes.test.ts`, 16 casos): referencia, plan que recorta, tope, Strava y no consentidos fuera, mínimo de 3 otros, récord, descarga, objetivo a mano, sin meta, excluir, retirar el permiso, otro grupo.

**Ajustes sobre el diseño que se decidieron al implementar** (todos baratos de cambiar):

1. **Sin datos en la ventana: referencia 0**, no «la mediana del grupo». Un atleta parado desde hace 3 meses o recién llegado no pesa ni suma ese mes y entra al siguiente. Evita inflar el objetivo con gente que no entrena.
2. **El mes se abre en la primera lectura del mes** (atleta o entrenador), no con un cron: congela referencias, parámetros y récord. Sin cambios en `/api/cron/grupo`. Quien se une o consiente después entra el mes siguiente; quien retira el permiso sale en el acto.
3. **El plan solo recorta si hay plan > 0 en ese deporte y unidad.** Un lesionado con el plan vaciado NO baja solo su referencia (media de 3 meses): el remedio es «Sacar del mes» del entrenador, en silencio. No se lee ninguna lesión.
4. **El récord no recorta por plan** (no hay plan histórico fiable) y exige ≥ 3 meses con actividad del grupo.
5. El entrenador ve también las metas en «sin meta» (para reactivarlas); el atleta no.
6. Los parámetros viven en `metas-mes.ts` y en `metas_*` de la base (un test los ata) hasta que la sesión de insignias suelte `parametros.ts`.

**NO hecho (fase 2):** insignias `meta_mes_*` / `record_grupo_*` y el `mes_record` ampliado (otra sesión edita `lib/insignias`); celebración con sello al cruzar la meta y push `meta_mes`/`record_grupo`/`cierre_mes`/`empujon_mes`; hoja de detalle con los 6 meses de historia (RPC `grupo_metas_historial`); zonas Fondo/Calidad (hay que persistir `zonas_min`, el permiso RGPD propio y medir la cobertura de streams); «Descargar mis datos» con las referencias; entrada en `PENDIENTE-responsable.md`.

---

## 11. Fase 2 (9-nov-2026) · hecho, sin commit y con las migraciones SIN aplicar

**Migraciones** (las pega el dueño; ver `docs/entregables/aplicar-en-supabase/LEEME.md`, punto 11):
`20261109110000_metas_insignias_avisos_historial.sql` (→ `11-…sql`) y, opcional y apagada,
`20261109120000_metas_zonas_preparada_apagada.sql` (→ `11b-…APAGADA.sql`). Las dos probadas en PGlite
sobre toda la cadena viva (`lib/grupo-social/migracion-metas-fase2.test.ts`).

1. **Insignias** `meta_mes_{total,natacion,ciclismo,carrera,fuerza}` y `record_grupo_{…}` (periodo `YYYY-MM`, sin cifras
   en el detalle). Regla pura `insigniasDeMetasDelMes` (`lib/grupo-social/insignias.ts`, espejo): mes CERRADO, que acaba
   desde `inicioInsignias`, y solo a quien comparte y aportó ≥ 1 actividad de ese deporte (en el Total, de cualquiera).
   Los hitos los da `grupo_metas_hitos(secreto, mes)` (solo el cron). El cron (`cron-insignias.ts`) mira cada día el mes
   anterior (lo repetido no entra: `grupo_otorgar_insignias` es único por atleta+clave+periodo), así que se otorgan el
   día 1. Un mes que nadie abrió no tuvo meta y no se abre a posteriori; el mes en curso lo abre el cron el día 1.
   Dibujo: el «emblema» de `components/insignias` (mes «NOV» + «META»/«RÉCORD» + disco del deporte; el Total, estrella),
   escudo de plata (oro en el Total) para la meta y cumbre de oro para el récord. Vitrina: «en camino» (se entrega el día 1)
   y «próxima» con el % del grupo si hay cifras.
2. **«Mes récord» ampliado**: `private.grupo_estadisticas` (versión viva de 20261108142000, md5 comprobado) saca los meses
   de `private.grupo_mes_atleta`: `segundos` = su Total y `por_deporte` = cada deporte en su unidad. El Total conserva su
   periodo (`2026-10`); los deportes van como `natacion-2026-10` (misma clave `mes_record`, sin claves nuevas).
3. **Celebración**: en vivo en la tarjeta (sello que se estampa una vez por meta, mes y dispositivo; anuncio para lectores
   de pantalla; quieto con `prefers-reduced-motion`). **Push** «Tu grupo» al día siguiente desde el cron, con el MISMO
   emisor de las insignias (`avisarDelGrupoSinSesion`, `lib/push/metas-push.ts`): uno por atleta y día; cada meta/récord
   se avisa una sola vez por mes (`grupo_metas_avisos_marcar` devuelve solo lo nuevo; índice único parcial en
   `grupo_avisos_enviados`). Sin claves VAPID no se apunta nada (se avisará cuando las haya) y la pasada no falla.
   El resumen del día 1 viaja en el aviso de insignias (las del mes cerrado). Pendiente: «empujón» 5 días antes.
   **Completado el 9-nov (migración `20261109130000`, → `12-avisos-metas.sql`, SIN aplicar):** el **cierre del mes** va en su
   propio aviso (días 1-7, «Octubre cerrado: el grupo consiguió 3 de 5 metas y batió su récord en natación», solo si hubo alguna
   meta o récord, a quien comparte, sin cifras) y el **empujón** (quedan 1-5 días, meta en modo auto por detrás del ritmo lineal
   pero con lo hecho ≥ 85 % de lo esperado y proyección ≥ 95 %; solo a quien participa en esa meta, no excluido, no de descarga
   esta semana —microciclo REC o mesociclo «descarga»— y con ≥ 3 OTROS en la meta; uno por atleta y mes, sin cifras ni «te faltan»).
   Como mucho UN aviso de metas por atleta y día (cierre > meta/récord > empujón; lo que no cabe se apunta otro día). Selección pura
   en `lib/grupo-social/avisos-metas.ts`; interruptores `metas_aviso_empujon` / `metas_aviso_cierre` en la base.
4. **Hoja de detalle** (Nexo): tocar una meta abre sus 6 últimos meses con escala común, la marca de la meta, la estrella
   del récord y «Tu parte» (`historialDeMeta`, RPC `grupo_metas_historial`: mes abierto = agregado de siempre; mes sin
   metas = solo lo propio).

**Zonas (§2.6): NO activadas.** Medido el 9-nov (solo lectura, últimos 90 días, sin Strava): 61 de 141 actividades
tienen streams (43 %; bici 28/62, carrera 33/62, **natación 0/17**), por debajo del 70 % que pide §2.6 para la Calidad,
y siguen pendientes las bandas de pulso de Borja. Queda preparado y apagado tras `metas_zonas_activas = 0`:
`zonas_min`/`zonas_min_motivo` en `intervals_activities` y `trainingpeaks_activities`, el permiso propio
`grupo_social_ajustes.aporta_zonas` (+ historial), `private.grupo_mes_zonas` (Fondo Z1..`metas_fondo_zona_max`,
Calidad `metas_calidad_zona_min`..Z8, solo de quien dio el permiso) y las claves `fondo`/`calidad` en
`grupo_metas_del_mes`. Para encenderlo: escribir `zonas_min` en el mismo camino que `eco` (`minutosPorZona`) y
ampliar `scripts/rellenar-carga-nuestra.ts`; ampliar `grupo_guardar_ajustes` y la tarjeta del permiso en Nexo;
unir `grupo_mes_zonas` a `grupo_mes_atleta`; que `grupo_metas_abrir` abra `fondo` (y `calidad` con su objetivo del
plan, `porZona`); el texto en `docs/legal/PENDIENTE-responsable.md`; y poner el parámetro a 1.
