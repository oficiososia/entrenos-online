# Los candados que congelan la escalera

> [!IMPORTANT]
> **Los 248 candados YA NO EXISTEN. Esto se lee en pasado.** Se quitaron el 2026-08-20 en
> `014e719` («bloques con candado DESPUÉS: 0»), con su autorización expresa, después de
> que `01d46fb` confirmara lo que este informe demuestra: ninguno lo había puesto él.
>
> Todo lo que aquí se dice **en presente** sobre los candados —los 248, el 49,4%, los 29
> N10, el freno F5 y la recomendación «si desbloquear los 248»— describe el estado
> anterior a esa fecha. La recomendación **se ejecutó**.
>
> **Y por eso este documento no se retira:** su hallazgo de fondo no eran los candados,
> era lo contrario — que **quitarlos no basta**, porque lo que congela la escalera son las
> **30 reglas de escalado que faltan**. Su tabla de simulación ya no es una hipótesis: la
> columna «si SOLO se quitan los candados» **es el estado de hoy**. Estamos en 14 de 44, y
> lo que falta son esas 30 reglas, que son doctrina suya y las calibra él.
>
> Siguen sin aplicar sus Anexos A y B —que «Migrar familias» deje de bloquear el canónico,
> y que no se pueda fijar el nivel de referencia—. Mientras no se apliquen, **se puede
> volver a congelar todo con un clic**. *Repasado el 2026-08-24.*

**Qué se preguntaba.** La pantalla promete: *«N10 es el nivel de referencia: al
guardarlo, los de debajo se copian de él, salvo los que hayas escrito tú a
mano.»* No ocurre. La sospecha era que unos candados mal puestos lo impedían, y
en particular que el candado del propio N10 dejaba a la familia sin origen del
que copiar.

**Qué salió.** Los candados son basura de una migración, sí: **de los 248 que
hay, 248 los puso un script en masa y ninguno lo puso el entrenador**. Pero el
candado **no es** lo que congela la escalera, y el del N10 hoy no estorba. Lo
que congela es otra cosa, y quitar los candados sin arreglarla no cambia nada.

Todo lo de abajo está medido en la base de producción, solo lectura, paginando
de mil en mil. Los scripts quedan en `scripts/eval/_candados-*.ts`.

---

## Lo primero: la promesa de la pantalla no la puede cumplir el motor

Simulación en seco sobre las **44 familias** que hay:

| escenario | familias que bajarían sus niveles |
|---|---|
| **hoy, como está la base** | **13 de 44** |
| si SOLO se quitan los candados | 14 de 44 &nbsp;(+1) |
| si SOLO se calibran las reglas de escalado | 14 de 44 &nbsp;(+1) |
| **si se hacen las dos cosas** | **40 de 44 &nbsp;(+27)** |

Los dos frenos se solapan casi perfectamente: **las 25 familias con todos los
niveles bloqueados son un subconjunto de las 30 que no tienen regla de escalado
calibrada**. Por eso ninguno de los dos arreglos por separado mueve nada.

Consecuencia práctica, y es la peor: el camino natural para arreglarlo —
calibrar la regla desde la ficha de la familia — **también está muerto**. Al
aceptar la regla, el motor recorre los nueve niveles de debajo, se los salta
todos por el candado, y devuelve «correcto» habiendo escrito **cero** niveles.
El aviso en pantalla diría *«Familia re-sincronizada · 0 niveles · 9 fijados»*,
y la palabra «fijados» es falsa: no fijó ninguno.

---

## 1 · Quién puso cada candado

**Lo puso todo la migración `20260626000000_propagate_families_to_catalog_clean_groups.sql`.**

Esa migración recorre 29 coordenadas (disciplina × zona × objetivo) y en cada
una ejecuta:

```sql
UPDATE workout_blocks SET family_id=v_family_id, level_locked=true
WHERE discipline_id=1 AND zone_id=13 AND objective_id=2 AND family_id IS NULL;
```

Fíjate en lo que **no** hay en ese `WHERE`: **no filtra por nivel**. Bloquea la
columna entera, del N1 al N10 de una vez, incluido el nivel de referencia.

### La prueba, por cuatro caminos que no dependen entre sí

1. **No es el valor por defecto de la columna.** La columna nace en
   `20260621120000_familia_propagacion_niveles_f1.sql:75` como
   `boolean not null default false`. Un bloque nuevo nace **sin** candado, y el
   motor de propagación crea los niveles derivados con `level_locked: false`
   explícito. Nadie lo pone por descuido.

2. **El candado es todo-o-nada, coordenada por coordenada.** De las 55
   coordenadas con bloques: **29 con TODOS sus bloques bloqueados, 26 con
   NINGUNO, y CERO a medias.** Una mano deja coordenadas a medias — bloquea el
   N4 y el N7 y deja el resto. Un `UPDATE` masivo no: o toda la columna o nada.
   No hay ni una a medias.

3. **Las 29 coordenadas bloqueadas son exactamente las 29 de la migración.**
   En esas 29 viven 248 bloques. Hay 248 bloques bloqueados. **Cero bloqueados
   fuera de ellas.** Y la propia cabecera de la migración predijo el número:
   *«248 bloques vinculados»*.

4. **Ninguno lleva la huella del otro camino.** El botón «Migrar familias» de la
   interfaz escribe el candado **y** la fecha de derivación a la vez. Los 248
   tienen esa fecha vacía. Por ahí no pasó ninguno.

### Reparto por procedencia

Población: los **502 bloques** del catálogo, de los que **248 (49,4 %)** tienen candado.

| quién lo puso | cuántos | ¿respetarlo? |
|---|---|---|
| **A** · la migración SQL, en masa, columna entera | **248 (100 %)** | no: es basura que congela |
| **B** · el botón «Migrar familias» de la interfaz | **0** | — |
| **C** · el entrenador, editando o fijando un nivel | **0** | — |

**No hay ni un solo candado que proteja trabajo suyo.** Bajo esos 248 candados
no hay nada que él haya escrito a mano.

---

## 2 · ¿Debería poder estar bloqueado el nivel de referencia?

**No.** Pero hay que corregir la sospecha de partida: **hoy ese candado no es
lo que congela nada.**

De los 55 bloques que son N10, **29 tienen candado (52,7 %)**; de los 43 que son
ancla de una familia, **29 lo tienen (67,4 %)**. Y sin embargo:

- El motor **saca al nivel ancla del recorrido** antes de empezar
  (`propagate-family.ts:716`: se queda con todos los niveles *menos* el ancla),
  así que nunca llega a mirar el candado del ancla.
- Y el ancla **es** el N10 en producción: el motor busca el nivel del autor
  pasando por su ficha de atleta, y el usuario dueño de los 372 bloques del
  catálogo **no tiene ficha de atleta**, así que cae al valor por defecto, 10.

Así que el candado del N10 hoy es **inerte**. Pero es una mina puesta, por tres
razones:

1. **El día que el entrenador tenga ficha de atleta con un nivel que no sea el
   10** —cosa que el propio código da por normal («el autor suele ser N8/N6»)—
   el ancla se mueve a su nivel, el N10 pasa a ser un nivel derivado más, y su
   candado le congela **la cima de la escalera** para siempre.

2. **No hay forma de quitarlo desde la pantalla.** La hoja del catálogo
   clasifica el nivel 10 como «canónico» **sin mirar el candado**
   (`catalog-sheet.tsx:1246-1253`), y el interruptor de fijar/desvincular solo
   se dibuja para los niveles derivados (`catalog-sheet.tsx:1571`). El candado
   está en la base, no se ve en pantalla y no tiene botón.

3. **Hay un camino vivo que lo pone a propósito.** El botón «Migrar familias»
   —enlazado en la barra de la biblioteca, a un clic— bloquea *todos* los
   miembros «incluido el canónico», según su propia documentación
   (`family-migration-actions.ts:56-57`). Hoy no lo ha usado nadie, pero volver
   a congelar todo está a un clic.

**Bloquear el nivel de referencia no protege nada suyo e impide todo.** El motor
nunca escribe encima del ancla; no hay nada de lo que protegerla.

---

## 3 · Todo lo que frena la bajada, no solo el candado

Población: **44 familias · 502 bloques · 3.419 peldaños**.

| # | freno | cuántos |
|---|---|---|
| **F1** | **Sin regla de escalado calibrada** → el motor aborta sin escribir nada | **30 familias (68,2 %)** |
| F2 | Sin ancla: la familia no apunta a ningún bloque de referencia | 1 familia — Natación · Z5 · Progresión a máximo volumen |
| F3 | El ancla apunta a un bloque borrado | 0 |
| F4 | **El ancla no tiene ni un peldaño** → propagaría el vacío | 3 familias — Natación Z5 Mantenimiento, Natación Z5 Activar y recuperar, Ciclismo Z5 Mantenimiento |
| **F5** | **Candado de nivel** en los derivados | **25 familias con los 9 bloqueados** · 219 niveles se saltarían |
| F6 | Candado de peldaño suelto (la única salvaguarda que de verdad protege texto) | **0 peldaños** — no se usa |
| F7 | Dos bloques en la misma casilla (avería latente, ver abajo) | 0 hoy |
| F8 | Coordenadas que ninguna familia cubre — fuera del sistema | **114 bloques (22,7 %) en 12 coordenadas** |
| F9 | **Nadie lo dispara** | la bajada solo ocurre al guardar la celda del nivel de referencia, al pulsar «Adaptar a todos los niveles», o al aceptar una regla. El guardado en lote **no** propaga, por diseño |

Las 12 coordenadas de F8, todas fuera del sistema de familias:

```
10 bloques  Carrera · Z4 · Progresión a máximo volumen de zona
10 bloques  Carrera · Z5 · Mantenimiento
10 bloques  Carrera · Z5 · Habilidad de mantener
10 bloques  Carrera · Z5 · Progresión a máximo volumen de zona
10 bloques  Carrera · Z6 · Activar y recuperar
10 bloques  Carrera · Z6 · Mantenimiento
10 bloques  Carrera · Z6 · Habilidad de mantener
10 bloques  Carrera · Z6 · Progresión a máximo volumen de zona
10 bloques  Carrera · Z7 · Progresión a máximo volumen de zona
10 bloques  Natación · Z6 · Habilidad de mantener
 8 bloques  Carrera · Z8 · Desarrollo
 6 bloques  Natación · Z8 · Mantenimiento
```

Seis de ellas la migración las excluyó a propósito por «ambiguas»; las otras
seis nunca entraron.

### El ejemplo concreto, nivel a nivel

Natación · Z7 · Mantenimiento — cuatro dosis repartidas entre diez niveles, y
los diez con candado:

```
N1  200 m  candado    N6  300 m  candado
N2  200 m  candado    N7  400 m  candado
N3  200 m  candado    N8  400 m  candado
N4  200 m  candado    N9  500 m  candado
N5  300 m  candado    N10 500 m  candado  ← ancla
regla de escalado: NO — el motor aborta antes de escribir
```

Esta familia tiene los **dos** frenos a la vez. Quitarle los candados no la
arregla; calibrarle la regla tampoco. Hacen falta las dos cosas.

---

## 4 · Qué se perdería si se quitan los candados

Esto era la duda razonable: si algún candado sí protegía trabajo suyo, quitarlo
lo expone a la siguiente bajada. **Medido: no expone nada.**

Cuando el motor baja un nivel, borra de verdad los peldaños de ese nivel que no
existen en el de referencia (salvo los que tengan candado de peldaño propio).
Esa es la única pérdida posible. Medida sobre los 3.419 peldaños:

| | |
|---|---|
| peldaños expuestos a borrado **hoy** | **2** |
| peldaños expuestos **si se quitan los 248 candados** | **2** |
| **lo que el candado está tapando** | **0 peldaños** |
| niveles derivados con más peldaños que su ancla | 2 de 345 |
| niveles derivados con exactamente los mismos | 334 de 345 |

Los 2 peldaños en riesgo están en niveles que **ya** están desbloqueados: el
candado no los está protegiendo. Quitar los 248 candados no pone en riesgo ni un
peldaño más.

Y lo que la bajada reescribe de un nivel derivado es la **estructura** (series,
repeticiones, distancias) — **nunca el texto** que él haya escrito en ese
peldaño; eso está protegido por diseño en el motor. Que la estructura del
derivado venga del nivel de referencia es justamente lo que él pidió.

---

## 5 · Recomendación

### Lo evidente (no hace falta decidir nada)

1. **Los 248 candados no protegen nada suyo.** Medido por cuatro caminos
   independientes. Son basura de una migración de junio que bloqueó columnas
   enteras porque su `WHERE` no filtraba por nivel.

2. **Quitarlos hoy no destruye nada.** Cero peldaños adicionales expuestos.

3. **Pero quitarlos solos no sirve de nada: +1 familia.** El freno grande son
   las 30 familias sin regla de escalado, y las 25 bloqueadas están dentro de
   esas 30. Hay que hacer las dos cosas o ninguna.

4. **El orden importa, y la ventana se cierra.** Hoy se puede *demostrar* que
   ningún candado es suyo, porque hay exactamente cero puestos a mano. El día
   que fije el primer nivel de verdad, esa demostración deja de existir y un
   desbloqueo en masa pasa a ser una apuesta. **Si se hace, se hace antes de que
   empiece a fijar niveles.**

5. **Bloquear el nivel de referencia no debería ser posible por ningún camino.**
   No protege nada y solo puede congelar la cima. Hoy hay 29 así, y ninguno se
   puede quitar desde la pantalla.

### Lo que decide él

- **Si desbloquear los 248, solo los 219 derivados (dejando las 29 anclas), o
  ninguno.** Técnicamente da igual mientras el ancla no se mueva; dejar las 29
  anclas bloqueadas es dejar la mina puesta.
- **Las 30 reglas de escalado sin calibrar.** Eso es doctrina suya y la calibra
  él; el motor se niega a inventarlas, y hace bien: cuando lo intentaba,
  `10x200 Z2` salía convertido en 36.000 m.
- **Las 3 familias cuyo nivel de referencia está vacío y la 1 sin referencia.**
  Bajar desde ahí reparte vacío. Hay que llenarlas antes o dejarlas fuera.
- **Los 114 bloques de 12 coordenadas que ninguna familia cubre.** Seis
  coordenadas se excluyeron a propósito por ambiguas; las otras seis parecen
  olvidadas. ¿Entran o no?

---

## Anexo · Dos arreglos pequeños, propuestos y **no aplicados**

Ambos fuera de los ficheros que se están tocando ahora mismo.

### A · Que «Migrar familias» deje de bloquear el nivel de referencia

`app/(app)/library/family-migration-actions.ts` — la página está enlazada en la
barra de la biblioteca, a un clic, y volvería a congelar lo mismo que la
migración de junio.

```diff
@@ el bucle que vincula los bloques miembro
   for (const blockId of member_block_ids) {
+    // El bloque canónico es el ORIGEN de la bajada: el motor lo saca del
+    // recorrido antes de empezar, así que su candado no protege nada — solo
+    // congela la cima si algún día el ancla se mueve a otro nivel.
+    const esCanonico = blockId === canonical_block_id;
     const { error: linkErr } = await supabase
       .from("workout_blocks")
       .update({
         family_id,
-        level_locked: true,
+        level_locked: !esCanonico,
         derived_from_canonical_at: now,
       })
       .eq("id", blockId)
       .eq("owner_user_id", user.id);
```

Y en la documentación de la acción, líneas 8, 57 y 78, donde dice que *todos*
los miembros reciben el candado.

### B · Que no se pueda fijar el nivel de referencia

`app/(app)/library/catalog-cell-actions.ts` — la acción que fija/desvincula un
nivel dice en su propia documentación que «solo aplica a niveles derivados
(N1–N9)», pero no lo comprueba: acepta cualquier bloque. Hoy la pantalla no
ofrece el botón para el N10, así que no ha pasado, pero la regla no está escrita
donde manda.

```diff
   const { block_id, locked } = parsed.data;
   const supabase = await createClient();
 
+  // El nivel ancla es el ORIGEN de la bajada, no un destino: fijarlo no
+  // protege nada (el motor nunca lo escribe) y congela la cima si el ancla se
+  // mueve. La regla estaba escrita solo en el comentario; aquí se cumple.
+  if (locked) {
+    const { data: b } = await supabase
+      .from("workout_blocks")
+      .select("athlete_levels!inner(n)")
+      .eq("id", block_id)
+      .maybeSingle();
+    const n = (b as { athlete_levels?: { n: number } } | null)?.athlete_levels?.n;
+    if (n === 10) {
+      return { ok: false, error: "El nivel de referencia no se puede fijar: es el origen de la bajada." };
+    }
+  }
+
   const out = locked
     ? await markBlockLevelLocked(supabase, block_id)
     : await unlockBlockLevel(supabase, block_id);
```

### C · Avería latente que conviene anotar (0 casos hoy)

`lib/library/propagate-family.ts:396-437` (`upsertDerivedBlock`, la lectura de la línea 415). Al buscar el bloque de un nivel
derivado, la consulta **no filtra por dueño** y usa `.maybeSingle()`. Si alguna
vez hay dos bloques en la misma casilla —hoy conviven 130 bloques sin dueño
(«semilla») y 372 del entrenador—, esa consulta devuelve error y `data: null`,
el código **ignora el error** y cae al `INSERT`, creando un **tercer** duplicado
en la misma casilla. Medido: **0 casillas duplicadas hoy**. No es urgente, pero
es una avería silenciosa que se dispara con una sola colisión.

---

## Cómo reproducir las cifras

Los cuatro scripts son de solo lectura y no escriben nada en la base.

```
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-censo.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-verificar.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-frenos.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_candados-riesgo-desbloqueo.ts
```

| script | qué contesta |
|---|---|
| `_candados-censo.ts` | cuántos candados, de quién, y qué frena a cada familia |
| `_candados-verificar.ts` | ataca el 100 % del censo: todo-o-nada por coordenada, nivel ancla real, quién tiene regla |
| `_candados-frenos.ts` | inventario completo de frenos + simulación en seco |
| `_candados-riesgo-desbloqueo.ts` | cuántos peldaños se perderían al desbloquear |

**Nota sobre la población.** Todas las cifras salen de la base de producción
paginando de mil en mil (el servidor corta en 1.000 filas y el límite no lo
levanta). Total: 502 bloques, 3.419 peldaños, 44 familias, 55 coordenadas. De
las 44 familias, **39 tienen dos o más niveles** — que es la población sobre la
que estaba medido el diagnóstico de partida, y cuadra.
