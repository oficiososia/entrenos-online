# Gimnasio: gestionar — lo que no existe, medido y diseñado

**Encargo**, en sus palabras: *«Lanza el de gimnasio. Hay que crear también **la interfaz mejorada
para gestionar toda esta parte**, y que **la información se vea mucho mejor que lo que se ve
ahora**.»*

Este documento es la **segunda** mitad. La primera —convertir la lista de 39 tarjetas en una tabla
que se mira desde una fase y una semana— estaba diseñada en
[`_diseno-gimnasio.md`](./_diseno-gimnasio.md) y **está construida**; lo que se construyó y cómo se
verificó va al final, en el §8.

Aquí se diseña lo otro: **gestionar**. Y la primera conclusión de medirlo es que *«mejorar la
gestión»* no es pulir nada.

**Lienzo (5 artboards)**: <https://claude.ai/code/artifact/b5b93db5-76aa-43a9-8ad9-5ef1f91e40a7>

> **Nadie ha tocado nunca esta sección.** 39 ejercicios, **0 editados jamás** desde la pantalla,
> **0 líneas de sesión de fuerza** en toda la base, **0 asignaciones de fuerza de 2.724**, y
> **1 atleta de 28** con material de gimnasio declarado.

---

## 1. Población de cada cifra

Todo lo de aquí se midió el **2026-08-26** contra el proyecto `nlxoxzvtykvjuzbwkubs` con
service-role, **paginando con `.range()`** (PostgREST corta en 1.000 filas y `.limit()` no lo
levanta). El script que las produce es
[`scripts/eval/_gym-medicion-diseno.ts`](./_gym-medicion-diseno.ts).

| Qué | Cuánto | Sobre qué población |
|---|---|---|
| `strength_exercises` | **39** | tabla entera, paginada |
| Idénticos a `lib/strength/catalog.ts` | **39/39** (antes de la corrección de tildes) | los 6 campos comparados uno a uno |
| **Editados alguna vez desde la pantalla** | **0/39** (`updated_at == created_at`) | ídem |
| Con `media_url` | **36/39** | ídem |
| Fotos marcadas «análogas» por el seed | **6/6 aplicadas** | ídem |
| Huecos de foto deliberados | **3** (`skipping_alto`, `bird_dog`, `tiron_gomas_nado`) | ídem |
| `strength_session_items` | **0 filas** | tabla entera |
| `workout_assignments` | **2.724** | tabla entera, paginada |
| … de ellas, de fuerza | **0** (`workout_id is null` = 0; `custom_description` con `1RM` = 0) | ídem |
| `periodizations` / `mesocycles` / `microcycles` | **27 / 107 / 363** | tablas enteras |
| `athletes` | **28**, de los cuales **26 son `is_test`** | tabla entera |
| … con `includes_gym = true` | **2** | ídem |
| … con material de gimnasio declarado | **1** | ídem |
| … con `body_weight_kg` | **1** | ídem |

### 1.1 Dos cifras del documento anterior estaban caducadas

`_diseno-gimnasio.md` decía **«2/15 atletas»** y **«8 asignaciones totales»**. Hoy son **2 de 28** y
**2.724**. La base ha crecido en cinco días.

Eso no invalida aquel diseño —los números que usa la pantalla salen de la consulta, no del
documento— pero **es la prueba de su propio aviso**: *«no des por buena ninguna cifra de producción
de este dominio sin volver a contarla»*. Se cumplió consigo mismo en menos de una semana. Por eso en
lo construido **no queda ni un literal**: los 39, los 24, los 36/39, los 22/16/4 y el «ninguno está
prescrito» los cuenta la pantalla cada vez.

### 1.2 Los dos atletas que hacen gimnasio, con nombre

| Atleta | ¿De prueba? | Horas/sem | Peso | Material declarado |
|---|---|---|---|---|
| DEMO-QA Rampa y Fuerza | sí | 6 | — | **ninguno** → el motor le asume gimnasio completo |
| Miguel Benito Castellanos | no | 9,5 | 72,5 kg | **barra + gomas** |

Y lo que eso hace, ejecutando el motor:

```
                        catálogo completo   con barra+gomas
elegibles (4 fases)            69                 43       −38 %
elegibles en fuerza máxima     16                 11
```

Las cuatro sesiones **siguen saliendo enteras** (salvo conversión, que ya iba corta) — pero
**cambian las piezas**:

- adaptación anatómica pone **remo con barra** en vez de dominada (no hay barra fija),
- conversión pone **el CMJ** en vez de salto al cajón (no hay cajón).

Y ahí está el remate: **el CMJ es justo el ejercicio cuya foto no es suya** — enseña a alguien
parado en el fondo de una sentadilla. La foto mala no es un caso hipotético: es lo que le tocaría al
único atleta real con material declarado.

---

## 2. El diagnóstico: cuatro cosas que gestionar, una superficie y media

| Qué hay que gestionar | Superficie hoy | Estado |
|---|---|---|
| **El catálogo** — nombre, aviso, régimen | Biblioteca > Gimnasio, 4 campos | existe · **0 usos en toda su vida** |
| **La media** — foto o vídeo de cada movimiento | Subir / quitar | existe · **no se puede decir «esta foto vale»** |
| **Los parámetros de doctrina** — reparto, bandas, suelo de intensidad | 2 etiquetas de aviso en `/periodization/[id]` | **434 + 411 líneas con citas, invisibles** |
| **El puente a un atleta** — de mirar el catálogo a prescribirle algo | — | **no existe** |

La tentación es construir una quinta pantalla de «administración de gimnasio». **No.** El diseño de
aquí cierra los cuatro bucles **desde donde ya se está**, porque el problema no es que falte una
pantalla: es que las que hay no llevan a ninguna parte.

---

## 3. Bucle 1 — el material del atleta (CONSTRUIDO)

**El agujero**: el entrenador marca material en `/athletes/[id]` y **no ve nunca el efecto**. La
decisión de `availableGymEquipment` (sin flags = sin restricción = gimnasio completo) está
documentada y es correcta, pero significa que a 27 de 28 atletas el motor les prescribiría barra sin
saber si la tienen. Y a nadie se lo dice.

**Lo construido**: el filtro de material de la tabla trae una lista de **los atletas que hacen
gimnasio**, con lo que cada uno tiene declarado. Al elegir uno, el catálogo entero se recalcula con
**su** material —el mismo `availableGymEquipment` que usa el motor— y sale una línea contada:

> Estás mirando el catálogo con el material de **Miguel Benito Castellanos**. Con barra + discos,
> gomas / bandas el motor puede elegir **11** para fuerza máxima en vez de **16**, y la sesión sale
> de **4** ejercicios. *El material se cambia en su ficha, no aquí.*

Y para quien no declaró nada:

> No tiene material declarado, así que el motor le **asume gimnasio completo** — le prescribiría
> barra sin saber si la tiene.

**Por qué así y no con un botón que lo arregle**: el material vive en la ficha del atleta y ahí se
edita. Duplicar el editor aquí crearía dos sitios para el mismo dato. La pantalla **enseña la
consecuencia y dice dónde se cambia**.

---

## 4. Bucle 2 — lo que la ficha no puede guardar

`strength_exercises` tiene exactamente estas columnas (leídas, no supuestas):

```
id · code · name · pattern · priority · equipment · regimen · phases · media_url · note
created_at · updated_at
```

**No hay ninguna columna para «esta foto la he mirado y vale».** Por eso la ficha construida **no
tiene el botón «Vale, es esta»** que pedía el lienzo: sería un botón que no puede funcionar. Dice, en
su lugar:

> Marcarla como revisada no se puede guardar: `strength_exercises` no tiene ninguna columna para eso.

Y las 6 quedan marcadas para siempre, cada vez que abre la pantalla.

### 4.1 La propuesta: dos columnas, no cinco

```sql
-- PROPUESTA_NO_APLICADA_…_strength_media_revisada.sql
alter table public.strength_exercises
  add column if not exists media_reviewed_at timestamptz,
  add column if not exists media_reviewed_by uuid references auth.users(id);
```

Con eso el aviso amarillo de las 6 se apaga **una a una, cuando él las mira**, y queda constancia de
quién y cuándo. Sin eso, el aviso es permanente y acaba siendo ruido.

> **No la he escrito.** Es un cambio de esquema y toca el GRANT de columna
> (`20260811200000_strength_media_bucket_and_coach_writes.sql`), que hoy solo deja escribir `name`,
> `note`, `regimen` y `media_url`. **Es decisión suya si le interesa el rastro o prefiere quitar las
> 6 fotos dudosas y no guardar nada.** Esa es la pregunta 5 del §7.

### 4.2 Lo que NO se toca, y por qué la pantalla lo dice con palabras

Patrón, material, prioridad y fases **no se editan** desde la pantalla — no por descuido: el GRANT de
columna lo impide en la base. Un formulario que los ofreciera fallaría con `42501`.

La ficha lo dice, nombra el fichero donde viven (`lib/strength/catalog.ts`), y ofrece **la única
acción que sí funciona**: copiar al portapapeles la ficha completa del ejercicio con un hueco para
escribir qué quiere cambiar. No un botón muerto, no un formulario que finge.

---

## 5. Bucle 3 — los parámetros que calibra ÉL

`lib/periodization/doctrina-gimnasio.ts` son 434 líneas con sus citas y `reparto-gimnasio.ts` otras
411. De todo eso asomaban **dos etiquetas de aviso** en la pantalla de periodización.

**Lo construido**: la pestaña «La sesión que sale» los enseña enteros, y **cada uno con su
procedencia**, separando lo que es evidencia de lo que es propuesta:

- **Los dos diales** (fase y horas) con selector de fase y campo de horas: se ve el `min(·)` y el
  resultado. Con el cartel:

  > **Sin confirmar por él.** Los cortes de horas —10 h → 3 días, 5 h → 2 días, por debajo 1— están
  > marcados en el código como `[PROPUESTA]`. Salieron de su «con poco tiempo, 2 sesiones ya dan
  > beneficio» más el coste en tiempo de una sesión, no de ningún ensayo. Para cambiarlos hay un solo
  > sitio: `GYM_TOPE_POR_HORAS`.

- **El orden de cesión** (compartir día → recortar gym → recortar horas → frecuencia), con la zona
  máxima compartible (Z2), las separaciones (3 h mínimo, 6 preferido) y el recorte (10-20 %). Todos
  leídos de las constantes, ninguno escrito a mano en la pantalla.

- **El suelo de intensidad**, que solo aparece **cuando la semana que estás mirando lo incumple**:

  > La doctrina fija el suelo en 80 % de 1RM (Llanos-Lagos 2024: entre 40 y 79 % no hay efecto
  > significativo), y el aviso del plan lo dice como absoluto. Pero la escalera medida arranca en
  > 65 % — esta semana prescribe por debajo del suelo que ella misma enuncia. **Es una pregunta para
  > él.**

- **El accesorio más pesado que el principal**, con los dos números delante y sin veredicto:

  > Ninguna de las dos fuentes está mal por separado. Lo que nadie ha decidido es qué pasa cuando se
  > ven en la misma sesión — **es una decisión suya**, no un fallo que se arregle aquí.

**El principio de diseño, explícito**: la pantalla **expone con procedencia, no elige**. Ni un
control que cambie un valor de doctrina. La razón está escrita en el propio código
(*«si el entrenador prefiere otros, se cambian AQUÍ y en ningún otro sitio»*): meter esos valores en
una tabla editable crearía una segunda fuente de verdad para algo que hoy tiene una sola, y las citas
—que son la mitad del valor— se quedarían en el fichero.

### 5.1 Lo que sí haría falta el día que él quiera cambiarlos desde la app

Hoy: se cambia la constante y se despliega. Si algún día molesta, el camino mínimo es una tabla
`doctrine_params (clave, valor, quien, cuando, por_que)` que **haga sombra** a la constante, con la
constante como defecto y la pantalla enseñando siempre cuál de los dos manda. **No lo propongo
todavía**: con 2 atletas de gimnasio y 0 sesiones prescritas, el coste de mantener dos fuentes es
mayor que el de editar una línea.

---

## 6. Bucle 4 — el puente a prescribir

**El agujero**: `buildStrengthSession` tiene **un solo llamante**, `assign-strength-sessions.ts`, en
periodización. Y `app/(app)/periodization/strength-actions.ts` tiene el CRUD completo de la
prescripción, que pinta `assignment-detail-sheet.tsx`. **Un ejercicio se edita en dos sitios
distintos con dos alcances distintos** —el catálogo en Biblioteca, la prescripción en
Periodización— y no hay navegación entre ellos ni mención de que el otro existe.

**Lo construido**: la pestaña «La sesión que sale» enseña lo que se prescribiría, marcada **Solo
lectura**, y lo dice en la primera línea: *«Esto no escribe nada… el botón que prescribe sigue
estando donde está, en la periodización»*.

**Lo que falta y propongo (no construido)**: un enlace de ida y vuelta, en los dos sentidos.

1. Desde «La sesión que sale», con un atleta elegido en el filtro de material: **«Prescribírsela a
   Miguel»** → lleva a su periodización activa, a la semana que toca, con la sesión ya compuesta.
   No un prescriptor nuevo: **el que ya existe, alcanzado desde aquí**.
2. Desde `assignment-detail-sheet`, en cada línea de fuerza: **«Ver este ejercicio en el catálogo»**.

**Por qué no lo he construido**: el paso 1 cruza a `lib/periodization/**`, que este encargo marca
como territorio de otro. El paso 2 toca `assignment-detail-sheet.tsx`, que no es `gym-*`. Los dos son
pequeños; los dejo escritos aquí para que se hagan sin adivinar el diseño.

---

## 7. Qué le pregunto

Las tres primeras son de doctrina y **son suyas**; ninguna se ha tocado.

1. **Conversión se queda sin core.** Esa fase pide 4 patrones y solo puede llenar 3: ningún ejercicio
   de core declara `conversion`, así que la sesión sale de 3 en silencio. ¿Le damos conversión a la
   plancha lateral y al pallof, o esa fase va sin core a propósito?
2. **El accesorio pesa más que el principal, las tres semanas.** El principal toma su escalera medida
   (65 / 75 / 80 %) y el accesorio el techo de la banda de la fase (85 %). ¿Es lo que quieres, o el
   accesorio debería seguir al principal?
3. **`INTENSIDAD_MINIMA_PCT_1RM = 80` contra una escalera que empieza en 65.** El aviso del plan dice
   que por debajo del 80 % el efecto desaparece; el motor prescribe 65 y 75 en dos de tres semanas.
   ¿La rampa es la excepción, o el suelo hay que revisarlo?
4. **Los cortes de horas** —10 h → 3 días, 5 h → 2, menos → 1— están marcados en el código como
   propuesta sin confirmar. ¿Son los tuyos?
5. **Las 6 fotos análogas.** La del CMJ enseña a alguien parado en el fondo de una sentadilla, y es
   justo la que le tocaría al único atleta con material declarado. ¿Quieres que quede el rastro de
   cuáles has revisado (dos columnas nuevas, §4.1) o prefieres que quitemos las dudosas y ya está?
6. **Las tildes.** He corregido 11 nombres y 17 avisos en el código (solo tildes y eñes, ni una
   palabra distinta) y la migración que lo lleva a la base **está escrita y sin aplicar**.
   ¿La aplico?
7. **Los 3 de natación en seco.** Están en el catálogo y ninguna fase llena su patrón: el motor no los
   coloca nunca. ¿Los quieres alcanzables, o son para poner a mano?
8. **¿Falta algún movimiento?** El comentario del catálogo dice que si detectamos uno que falta —la
   cargada, por ejemplo— hay que decirlo, no añadirlo. No he detectado ninguno.

---

## 8. Qué se construyó, y con qué prueba

Todo verificado **en pantalla**, en `http://localhost:3000/library?disc=gimnasio`, con sesión
iniciada y en modo oscuro, a 1.280 px. Las medidas de ancho están **medidas en el navegador**, no
estimadas.

| Defecto medido | Qué se hizo | Prueba |
|---|---|---|
| «Catálogo de 39 ejercicios» era un **literal** en `page.tsx` | El subtítulo ya no cuenta nada; los números los cuenta el panel | En pantalla: «Tienes **39** ejercicios… el motor puede elegir **24**… los otros **15**». `resumirCatalogo` + test |
| **6 de 36 fotos son de otro ejercicio** y nada las distinguía | Marca «?» en la miniatura, chip de filtro «Foto por confirmar (6)», y en la ficha qué enseña la foto de verdad | En pantalla, ficha del CMJ: *«Se sembró el vecino más parecido que había: Jump squat, y en la posición de abajo»* |
| **La regla que se calcula, se enseña y no se aplica** (`INTENSIDAD_MINIMA_PCT_1RM = 80` vs escalera que arranca en 65) | Aviso que sale **solo en las semanas que lo incumplen**, con la cita y sin veredicto | Semana 1 y 2 de fuerza máxima lo muestran; la 3 (80 %) no |
| **Vocabulario de máquina**: `P1 · núcleo` ×39 | Sustituido por **quién elige**: «El motor lo elige» / «Solo si lo pones tú» | `quienElige()` + test; en pantalla no queda ni un `P1` |
| **Nombres sin acentos** servidos crudos | 11 nombres y 17 avisos corregidos en `catalog.ts`; migración `PROPUESTA_NO_APLICADA_20260826120000_gimnasio_ortografia.sql` **escrita y sin aplicar**; la pantalla dice la divergencia, contada | Cabecera: *«Lo que hay en la base no es exactamente lo que dice `lib/strength/catalog.ts`: **11** en name, **17** en note»* con «Ver cuáles» |
| **Faltaba el estado vacío** (0 filas se dibujaba como `0/0` y nada) | Cuatro estados separados: error de lectura / vacío de verdad / filtros sin resultado / sin foto a propósito | El de filtros, provocado en vivo: *«Ninguno de los 39 cumple lo que has pedido… La lectura fue bien y el catálogo sigue entero»* |
| **Lo que edites se pisa al resembrar** y la pantalla no lo decía | Aviso ámbar en la ficha, nombrando la migración y el `on conflict do update` | Visible al abrir cualquier ficha |
| **«+ Nuevo» seguía en la barra** con Gimnasio activo | Fuera, con «Migrar familias». El pie dice con palabras por qué no hay alta ni baja | En pantalla la barra ya no lo trae con `disc=gimnasio` |
| **El accesorio pesa más que el principal** | Marca «!» en la dosis y bloque explicativo con los dos números | Fuerza máxima, semanas 1-3: peso muerto 85 % con «!» detrás de sentadilla 65/75/80 % |
| **Conversión sale con 3 de 4** | La rejilla de cobertura lo marca como hueco ámbar y lo explica | Pestaña «Dónde llega»: core × conversión = **0** en ámbar |

**Lo nuevo que no era un defecto sino el encargo**: la lista de tarjetas es ahora una tabla que se
mira desde una **fase** y una **semana**, con **papel** (principal / accesorio / suplente / no entra)
y **dosis real** — `buildStrengthSession` enseñado por fin en pantalla. Las cuatro fases pasaron de
62 caracteres repetidos 39 veces a cuatro puntos bajo una cabecera.

### 8.1 Cómo se midió el ancho

El área de contenido de la biblioteca a 1.280 px de ventana da **973 px útiles** (medido en el
navegador con la barra lateral abierta). La rejilla suma **874 px + 16 de padding = 890**, así que
entra sin scroll horizontal. La primera versión se salía **8 px** — y el culpable, encontrado
midiendo y no mirando, era la chapa «!» de «más pesado que el principal» al final de la fila del peso
muerto. La ficha lateral son **580 px** medidos, no los 384 que salían por defecto.

---

## 9. Qué NO he podido verificar

- **Que «Guardar» escriba de verdad.** El encargo es cero escrituras en producción, así que no he
  guardado ningún cambio. Verificado alrededor: la policy de UPDATE existe, el GRANT de columna
  existe, el perfil tiene `role = coach`, el servidor trata «cero filas» como error y el cartel de
  confirmación aparece con el recuento correcto. **No lo he visto escribir.**
- **La subida de foto o vídeo.** Mismo motivo: escribe en Storage.
- **El bloqueo del régimen con sesiones prescritas.** Hay 0 filas en `strength_session_items`, así que
  la rama que bloquea el desplegable **no se puede provocar hoy** sin escribir. Está cubierta por
  tipos y por el guard del servidor, no por ejecución.
- **Cuatro de las seis fotos análogas.** Miradas a ojo: `sentadilla_bulgara` (correcta) y `cmj`
  (mala). Las otras cuatro las juzga él.
- **Modo claro.** Verificado en oscuro, que es como usa la app. Los tokens usados existen en los dos
  modos y no hay ningún color escrito a mano fuera del ámbar de aviso, que usa la escala estándar.
- **Responsive por debajo de 1.280 px.** La tabla scrolla en horizontal dentro de su contenedor sin
  arrastrar la página (comprobado que `document.scrollWidth == clientWidth`), pero no he diseñado el
  comportamiento en móvil.
- **La rama de error de lectura del catálogo.** El camino está escrito y tipado, pero no he provocado
  un fallo real de PostgREST contra producción. Sí está cubierto por tests con cliente falso.

---

## 10. Ficheros

**Construido**

```
lib/strength/gym-screen.ts            capa pura: papel, dosis, cobertura, divergencias  (+ test)
lib/strength/session-plan.ts          + strengthPhaseShape(): proyección de solo lectura
lib/strength/catalog.ts               tildes en 11 nombres y 17 avisos
components/library/gym-catalog-view.tsx      la tabla, los filtros, los estados
components/library/gym-exercise-sheet.tsx    la ficha lateral y el cartel de guardar
components/library/gym-coverage-grid.tsx     la rejilla fase × patrón
components/library/gym-session-preview.tsx   la sesión del motor y el reparto
components/library/library-topbar.tsx        fuera «+ Nuevo» y «Migrar familias» en gimnasio
app/(app)/library/gym-catalog-actions.ts     getGymCatalogSnapshot(), paginado  (+ test)
app/(app)/library/page.tsx                   sin el literal; el error se ve como error
```

**Propuesto, sin aplicar**

```
supabase/migrations/PROPUESTA_NO_APLICADA_20260826120000_gimnasio_ortografia.sql
```

**Medición**

```
scripts/eval/_gym-medicion-diseno.ts        el censo que respalda cada cifra
scripts/eval/_gym-migracion-ortografia.ts   genera la migración propuesta desde catalog.ts
```
