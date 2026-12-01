# Preparar carrera: el plan de tomas con productos reales

> **Diseño, 29-nov-2026. Sin código.** Continúa [`MOTOR-UNICO.md`](MOTOR-UNICO.md),
> [`NUTRICION-ESTADO.md`](NUTRICION-ESTADO.md) (sus 4 decisiones del 28-nov siguen en pie) y
> [`GUIA-CARRERA.md`](GUIA-CARRERA.md). Datos de partida: la investigación del 29-nov
> (`carreras.json`: Valencia 2026 y su media; `productos.json`: 29 productos, solo 9 verificados).
> Preguntas para el dueño: §12, **decididas el 29-nov**.

**En una frase:** el motor ya calcula la banda de hidratos por hora (R1). Esto la **reparte en
tomas** (minuto y km) con los productos que elige la persona y con los puestos de la carrera.
Cada cifra es un valor medido del producto (con fuente y fecha) o la salida de una regla. Si lo
que lleva no llega a la banda, el plan **lo dice**. No inventa productos ni medias tomas.

## 0. Lo que ya hay y lo que cambia

| Pieza | Hoy | Con esto |
|---|---|---|
| Banda g/h | R1 (`hidratosEnCarrera`): `g_h` y `por_tramo` en triatlón | **No cambia**: es la entrada del reparto |
| Puestos por km | `estrategia-avituallamientos.ts`: `kmDelTexto`, `hueco_min`, `hueco_g`; `tramosDelPlan` es privado | Se exporta `ritmoDeLosTramos` (km ↔ minuto). Sigue siendo el único lector de los km |
| Productos de la carrera | `avituallamientos.productos`: texto por clase (`{geles: "Maurten…"}`). Nexo lo pinta tal cual | Se queda (es lo publicado) + **`productos_ref`**, el enlace estructurado al catálogo de productos (§1.2) |
| Cafeína | R11: «hasta 200 mg» 60 min antes, fila `cafeina` del día D y evento del calendario si `adulto !== false` | Pasa por **dos respuestas nuevas**; se queda la de 60 min antes y en carrera va en la **segunda mitad**, con 200 mg de tope en total (§3.5, §12 P3-P4) |
| Supermercados | `entradas.entorno` (6 más cercanos, `abiertoEn` de `horario-osm.ts`) en «Alrededores» | Se pintan **también** junto al plan («Para comprar lo que te falta»). Es la misma fuente, no una copia |
| Marcas en el texto | `frases-prohibidas.ts` `marca_comercial` (H-10) rechaza Maurten, SiS, Enervit… en **cualquier** texto | Siguen prohibidas en la **prosa** (IA y reglas). Los nombres los pinta el código desde los datos. El chat y el entrenador pueden nombrar **solo** las marcas que están en los datos (`marcasPermitidas`, §7) |

## 1. Modelo de datos

### 1.1 `productos_nutricion` (nueva, común, como `carreras_catalogo`)

| Columna | Tipo / CHECK | Para |
|---|---|---|
| `id` | `uuid pk default gen_random_uuid()` | — |
| `clave` | `text unique not null check (clave ~ '^[a-z0-9-]{3,80}$')` | enlazar desde el JSON del importador |
| `marca` | `text not null check (char_length between 1 and 40)` | — |
| `nombre` | `text not null check (char_length between 1 and 80)` | incluye el sabor |
| `tipo` | `text not null check (tipo in ('gel','bebida','barrita','gominola'))` | los datos traen `chew` → `gominola`; `agua` y `fruta` **no** son productos del catálogo (§1.2) |
| `unidad_ml`, `unidad_g` | `numeric(6,1)`, uno de los dos `not null` | «sobre de 60 ml», «botella de 500 ml», «45 g» |
| `hidratos_g` | `numeric(5,1) check (between 0 and 150)` | por unidad; `null` = no se sabe |
| `cafeina_mg` | `integer check (between 0 and 400)` | por unidad; `null` = no se sabe (distinto de 0) |
| `sodio_mg` | `integer check (between 0 and 3000)` | por unidad; **nunca se suma por hora** (H-04) |
| `sodio_origen` | `text check (in ('etiqueta','derivado_de_sal','sin_dato'))` | la sal ÷ 2,5 queda marcada como **derivada** («≈ 3 mg, de la sal») |
| `verificado` | `boolean not null default false` | **solo los verificados entran en el cálculo** (§3.1) |
| `discrepancia` | `text check (≤ 300)` | p. ej. Enervit: el sodio de la ficha UK y el de la IT no coinciden. Lo ve solo el entrenador |
| `fuente_url` | `text not null check (fuente_url ~ '^https://')` | ficha del fabricante o foto de la etiqueta |
| `fuente_tipo` | `text check (in ('fabricante','etiqueta','tienda'))` | — |
| `verificado_at` | `date not null` | «cifras del fabricante a {fecha}» |
| `activo` | `boolean not null default true` | **no se borra nunca** (las versiones aprobadas lo citan): se desactiva |
| `creado_por`, `created_at`, `updated_at` | — | traza |

**RLS** (el mismo patrón que `carreras_catalogo`):
- `select` para `anon` y `authenticated` con `activo`, porque son datos públicos del envase; el entrenador ve también los inactivos.
- `insert` y `update` para `fn_is_coach_or_admin()`.
- `service_role` puede todo (el importador).
- Nadie borra con sesión (`revoke delete`).

**Quién escribe:**
- `scripts/catalogo/productos-nutricion.ts` (service_role), desde los JSON de la investigación;
- el entrenador o el admin. Su pantalla de alta, con la fuente y la fecha obligatorias, va en otra ronda (§12 P8).

**El atleta no escribe nunca en el catálogo.**

**La entrada libre NO es catálogo.**
- Vive solo en las respuestas de esa solicitud y de esa versión (§1.3) y se purga con el expediente, a los 30 días de la carrera.
- No hay `insert` en `productos_nutricion` desde la solicitud, ni un «pasar al catálogo» automático.

### 1.2 Lo que da la carrera: `carreras_catalogo.avituallamientos.productos_ref` (jsonb, sin migración)

La columna ya es jsonb (≤ 32 KB). Se añade una lista. **Los km no se duplican**: siguen en
`puntos[].km`, y el enlace va por el texto `da` del puesto.
```jsonc
"productos_ref": [{
  "da": "geles",                         // el mismo texto que puntos[].da
  "texto_oficial": "gel de naranja sin cafeína",   // lo que dice la organización
  "producto_id": "uuid | null",          // null = la organización no dice cuál
  "certeza": "confirmado | probable",    // probable = deducido (el sabor, la gama…)
  "cafeina": true | false | null,        // lo que dice la organización
  "fuente_url": "https://…race-guide/", "verificado_at": "2026-11-29"
}]
```
- `agua` y la `isotonica` en vaso **no se enlazan a cifras**: el vaso no tiene medida y no cuenta (§3.4).
- La fruta («plátano y orejones») se queda como texto de `da`.
- Valencia 2026 queda así:
  - «gel de naranja sin cafeína» → probablemente Liquid Gel Orange (`certeza: probable`);
  - «gel cítrico con cafeína» → probablemente Liquid Gel Competition caffeine Citrus (`probable`);
  - los dos en los km 16,2 · 25,8 · 34.
- Lo lee `entradaDelCatalogoDeFila` con tolerancia: lo que no tiene forma se cae. La foto de la versión lo congela.

**El importador** (`productos-desde-json.ts`, puro, más el script):
- da de alta los productos por `clave`;
- escribe `productos_ref` en la ficha de la carrera;
- si los km del JSON **no coinciden** con `puntos[].km` para ese `da`, **lo informa y no los toca**: la ficha se corrige en el catálogo (MOTOR-UNICO §9).

### 1.3 Lo que elige la persona: **respuestas** (D2: «cifras vía respuesta o parámetro»)

Las tres son **respuestas**. El entrenador las corrige con la enmienda `respuesta.<clave>`, que ya
cabe en el CHECK de `informes_carrera_enmiendas.ruta`. Eso abre una versión nueva con
`motivo = respuestas` y el motor recalcula. No hay ningún mecanismo nuevo.

| Clave | Valores | Dónde se valida |
|---|---|---|
| `cafeina_quiere` | `si · no` (tramo) | `VALORES_DE_RESPUESTA` + `private.informes_respuestas_validas` (test de paridad, como hoy) |
| `cafeina_probada` | `si · no` (tramo; práctica de entreno, como `hidratos_entreno_g_h`: **no es dato de salud**) | ídem |
| `productos` | lista ≤ 6 de `ProductoElegido` | `validarProductosElegidos` (`productos.ts`) ↔ `private.productos_elegidos_validos` (paridad) |

```ts
type ProductoElegido =
  | { ref: string }                                  // uuid de productos_nutricion
  | { libre: { tipo: TipoDeProducto; nombre: string | null; hidratos_g: number;
               cafeina_mg: number | null; sodio_mg: number | null } };
```
**Límites de la entrada libre:**
- `nombre`: ≤ 40 caracteres, `^[\p{L}\p{N} .,'+\-()/%]+$`. Sin `@`, sin URL y sin 9 cifras seguidas (las expresiones `CORREO` y `TELEFONO` de `enmiendas.ts`).
- Cifras por unidad: hidratos de 0 a 150 g, cafeína de 0 a 400 mg y sodio de 0 a 3.000 mg.
- Seis productos ocupan ≈ 0,8 KB: caben en el tope de 2 KB de `respuestas` y `solicitud`.

**Por qué respuesta y no campo propio:**
- usa el mismo transporte que lo demás (formulario → `solicitud` → `lanzar` → enmienda → versión), y el D-7 lo arrastra;
- `informe_carrera_solicitar` y `informe_carrera_lanzar` no cambian de firma (cambiarla exigiría un `drop`).

**El coste**, que se paga en un sitio, `entradasParaLaIA`:
- quita `respuestas.productos`;
- la IA ve solo las dos respuestas de cafeína y los recuentos de §6.

### 1.4 La migración `20261129120000_productos_nutricion.sql` (solo crea: MCP)

- La tabla de §1.1, con su RLS, sus `grant` y el disparador de `updated_at`.
- `private.productos_elegidos_validos(jsonb)`, `immutable` y con `search_path = ''`.
- `create or replace private.informes_respuestas_validas`:
  - las dos claves de cafeína en `v_valores`;
  - una rama `productos` que llama a la función anterior;
  - el cuerpo de partida es **el último aplicado**: comprobar `seguridad_*` antes de copiarlo.
- `informes_carrera` y las RPC **no se tocan**. La existencia del `ref` no la mira la base: la resuelve el servidor (§2).
- Copia en `docs/entregables/aplicar-en-supabase/36-productos-nutricion.sql`.
- PGlite en `migracion-productos.test.ts`.

## 2. Dónde vive

| Fichero | Puro | Espejo en Nexo | Qué |
|---|---|---|---|
| `lib/preparacion-carrera/productos.ts` **(nuevo)** | sí | **idéntico** | `TIPOS_DE_PRODUCTO`, `ProductoDeNutricion`, `ProductoElegido`, `ProductoDelPlan`, `validarProductosElegidos`, `productoDeFila`, `productoDelPlan(elegido, catalogo)`, `TABLA_DE_PRODUCTOS` |
| `lib/preparacion-carrera/tomas.ts` **(nuevo)** | sí | **idéntico** (lo arrastra `plan.ts`) | `tomasDelPlan` (§3) y sus tipos |
| `reglas.ts` | sí | idéntico | regla nueva **TM** (§3.2) en `IDS_DE_REGLA` y `PARAMETROS_POR_DEFECTO`; R11 condicionada a las respuestas (§3.5) |
| `plan.ts` | sí | idéntico | `PlanDelInforme.tomas`; `EntradaDeLasReglas.productos?: ProductoDelPlan[]` (resueltos); `PuntoParaLasReglas.productos?: ProductoDelPlan[]` |
| `estrategia-avituallamientos.ts` | sí | idéntico | exporta `ritmoDeLosTramos` (hoy es el privado `tramosDelPlan`) |
| `dia-d.ts` | sí | idéntico | la fila `cafeina` solo si R11 aplica con las dos respuestas (§12 P3) |
| `frases-prohibidas.ts` | sí | idéntico | `ContextoDelValidador.marcasPermitidas?: readonly string[]` |
| `modelo.ts` | sí | idéntico | respuestas nuevas, `Avituallamientos.productos_ref`, el recorte de `entradasParaLaIA` |
| `motor/preparar.ts` | sí | no | `EntradasDelMotor.productos: ProductoDeNutricion[]` (lo leído); resuelve las elecciones y los `productos_ref` |
| `motor/redaccion.ts` | sí | no | `cifrasParaLaIA` quita los nombres de `plan.tomas`; pieza por reglas de `nutricion` con marcadores de tomas |
| `motor/numeros.ts` | sí | idéntico | `numerosDe` incluye las cifras de las tomas (para las enmiendas y el chat) |
| `motor/ciclo.ts` | sí | no | `cambioMaterial`: cambian las tomas (§8) |
| `motor/servidor.ts` | no | no | lee `productos_nutricion` por id (los elegidos y los de la carrera), en **una** consulta, antes de preparar |
| `productos-queries.ts` **(nuevo)** | no | Nexo tiene **su** `productos-queries.ts` | lista del catálogo (verificados y no verificados, activos) para los formularios |

Cada fichero nuevo lleva su cabecera (qué hace y quién lo llama, `docs/ESTRUCTURA.md`). Las
copias llevan la línea `ORIGINAL… / ESPEJO…` de siempre y entran en `espejo:check`.

## 3. El reparto en tomas (`tomasDelPlan`, puro)

### 3.1 Entradas

| Entrada | De dónde |
|---|---|
| Banda por tramo (`g_h`, `por_tramo`), `tipo` | `plan.hidratos` (R1, ya recortada por el intestino y la carrera a pie) |
| Duración `T` y ritmo (s/km, rango) por tramo | `plan.duracion`, `ritmoDeLosTramos` (el reparto del triatlón sale de `duracion.reparto_triatlon`) |
| Productos propios | `respuestas.productos` → `ProductoDelPlan[]`. Los del catálogo se usan **solo si `verificado`**. Los no verificados se pintan como «sin verificar: escribe las cifras de tu paquete» y **no cuentan** |
| Puestos con producto | `cifras` y `plan.avituallamientos.tramos[].puestos` + `productos_ref` resueltos |
| Cafeína permitida `C` | `cafeina_quiere = si` **y** `cafeina_probada = si` **y** `adulto !== false` **y** `plan.cafeina.aplica` |
| Parámetros | TM (§3.2), R11, `AV.hueco_largo_min` |

### 3.2 La regla TM (parámetros nuevos, todos del entrenador y editables)

| Parámetro | Valor | Rango editable | Grado | Fuente |
|---|---|---|---|---|
| `primera_toma_min` | 20 | 10–45 | `ausente`, propuesta | propuesta del diseño del 29-nov, sin estudio («empezar pronto»): **pendiente del brief** |
| `intervalo_min_min` | 15 | 10–30 | `ausente`, propuesta | ídem |
| (intervalo máximo) | = `AV.hueco_largo_min` (45) | el suyo | — | **se reutiliza**: un concepto, un sitio |
| `ultima_toma_antes_de_meta_min` | 15 | 0–30 | `ausente`, propuesta | ídem |
| `punto_de_la_banda` | 0,5 (0 = mínimo, 1 = máximo) | 0–1 | `ausente`, propuesta | §12 P9 |
| `cafeina_desde_fraccion` | 0,5 | 0,5–0,9 (nunca antes de la mitad) | — | **decisión del dueño, 29-nov** |
| `reserva_unidades` | 1 | 0–2 | `ausente`, propuesta | §12 P7 |

La literatura de los intervalos se le pide a un agente de Claude, con permiso («gratis primero»).
Hasta entonces, la traza dice `propuesta` y el entrenador lo ve con su grado en la revisión.

### 3.3 El algoritmo (determinista: la misma entrada da la misma salida)

1. **Puerta.** Si `hidratos.tipo` es `nada`, `poco` o `sin_datos`, no hay tomas: estado con ese
   nombre. La comparación con la carrera (5) se pinta igual, sin contar.
2. **Ventana por tramo.** Asfalto: `[primera_toma_min, T − ultima_toma_antes_de_meta_min]`.
   Triatlón: bici `[inicio_bici + primera_toma_min, fin_bici]` y carrera `[inicio_carrera, T − última]`.
   Natación y transiciones, nada.
3. **Objetivo.**
   - Ritmo de hidratos `r = min + punto_de_la_banda × (max − min)`, redondeado a 5 g/h. Es la salida de una regla sobre la banda.
   - Objetivo del tramo: banda × horas, redondeado a 5 g (lo mismo que `hueco_g`).
4. **Recorrido del tiempo**, en pasos de 5 min. Para cada instante `t`:
   - **Déficit**: `debe = r·(t − inicio)/60 − acumulado`.
   - **Candidato de puesto**: un puesto con `ts ∈ [t, t + intervalo_min)` cuyo producto cumpla dos cosas:
     - es **el mismo producto del catálogo** que uno de los suyos (si no, no está probado: §12 P2);
     - su cafeína cabe aquí (5).

     Si hay candidato, la toma va **en ese km** (`t = ts`, `de = carrera`).
   - **Antes que nada, con `C` y desde `cafeina_desde_fraccion × T`, su gel con cafeína** (§12 P13, juicio de calidad 29-nov): gana el hueco al gel del puesto (aunque sea el suyo) y a su gel sin cafeína, mientras quepa en el techo de R1 y en el tope de toda la carrera; lo de antes de la salida es lo que quede.
   - **Si no hay candidato, uno propio.** Primero los que no llevan cafeína, en rotación por orden de elección. Uno con cafeína solo si:
     - `C`;
     - `t ≥ cafeina_desde_fraccion × T` (en triatlón, del total);
     - la cafeína ya tomada + la del producto ≤ el tope (§3.5).
   - **Cuándo se toma**: si `debe ≥ ½ unidad` del elegido. Se suma `acumulado += g`. La siguiente prueba va en `t + clamp(g·60/r, intervalo_min, hueco_largo)`.

     Si con ese intervalo se pasaría de `max` de la banda, se **espera** (manda el techo de R1). El hueco puede pasar entonces de `hueco_largo`, y sale el aviso `hueco_largo`.
   - Siempre **una unidad entera** por toma: nunca medio gel.
5. **Cafeína.**
   - Un producto con `cafeina_mg > R11.mg_max_toma` no se usa nunca (aviso `cafeina_por_encima_del_tope`).
   - Con `cafeina_mg = null`, en uno propio o de la carrera, no se usa **como cafeína** ni se cuenta: el aviso dice que no se sabe cuánta lleva.
   - Sin `C`, un producto con cafeína no se usa (aviso con su motivo: `no_quiere`, `no_probada`, `menor`).
6. **Resultado del tramo.** `conseguido_g_h = acumulado·60/duración del tramo`, redondeado al gramo.
   - Por debajo de `min` → aviso `no_llega`, con las dos cifras. **No se añade ningún producto.**
   - Por encima de `max` no puede salir: lo impide el paso 4.
7. **Llevar.** Las unidades propias por producto + `reserva_unidades`. Las de la carrera no se llevan.
8. **Redondeos del pintado.**
   - Minuto: el rango que sale del rango de ritmo, a 5 min («1:15–1:25»; uno solo si coinciden).
   - Km: el ritmo medio, a 0,5 km. En un puesto, su km **tal cual se publicó** (16,2).
   - Gramos por unidad: los de la ficha.

### 3.4 Lo que no se cuenta (y se dice)

| Cosa | Por qué | Lo que pinta |
|---|---|---|
| **Bebida propia** (bidón o botella con hidratos) | contar sus hidratos obliga a acabarse el bidón, y eso empuja a beber (H-04: «la app nunca empuja a beber más») | «También llevas: {bebida} ({g} g por botella). No entra en este reparto: bebe según la sed» (§12 P1) |
| Isotónica o agua de la carrera en vaso | el vaso no tiene medida | «En los km … dan {texto}. No entra en el reparto» |
| Fruta de la carrera | sin cifra medida | se lista en «Lo que da la carrera» |
| Producto **sin verificar** o de la carrera **probable** | la cifra no está confirmada | «Sin verificar: escribe las cifras de tu paquete» / «la organización dice "{texto_oficial}"; probablemente es {producto}» |
| Barrita o gominola en la carrera a pie | §12 P10 | solo en la bici; en la carrera a pie, en «también llevas» |

### 3.5 Cafeína (decisión del dueño: sí/no + probada; antes de la salida y en la segunda mitad; sin mg/kg)

- **Las cuatro condiciones de `C`**, y además R11 (adulto). Si falta una, no hay cafeína en ningún sitio: ni en las tomas, ni en la fila del día D, ni en el calendario (§12 P3).
- **Dos momentos** (§12 P3, decidido 29-nov): la dosis de R11 **60 min antes de la salida se queda** y, en carrera, la cafeína va **solo desde la mitad** (`cafeina_desde_fraccion`).
- **Tope total** = `R11.mg_max_toma` (200 mg, EFSA 2015, ya en `reglas.ts`) para **todo**: lo de antes de la salida más lo de la carrera. No entra ninguna cifra nueva (§12 P4).
- Nunca se calcula por kilo: el peso no entra (`USAR_PESO_DEL_ATLETA = false`). **La cafeína sigue sin mg/kg y el peso no entra en las tomas** (`VALIDACION-PESO.md` §4, 30-nov): la calculadora del informe, con el peso que escribe la persona en su dispositivo, solo toca la carga (R3) y la comida previa (R4); por kilo, la cafeína solo se podría bajar y viviría en el servidor, fuera de esta tanda.
- **El texto lleva los mg de cada producto** (la cifra medida) y el total, nunca una dosis a medida. El validador ya rechaza más de 200 mg (`cafeina_mas_de_200`).

### 3.6 La salida (en `cifras.plan.tomas`, con traza `TM`)

```ts
interface TomasDelPlan extends Traza {           // regla "TM"
  estado: "plan" | "nada" | "poco" | "sin_datos" | "sin_tiempo" | "sin_productos";
  productos: ProductoDelPlan[];                  // FOTO: cifras, fuente, fecha, verificado, certeza
  tramos: Array<{ tramo: "bici" | "carrera"; banda_g_h: Rango; ritmo_objetivo_g_h: number;
                  objetivo_g: Rango; conseguido_g_h: number; tomas: Toma[] }>;
  llevar: Array<{ producto: number; unidades: number }>;   // índice en productos
  tambien_llevas: number[];                      // bebidas, barritas en la carrera a pie, sin verificar
  carrera: ComparacionDeLaCarrera[];
  cafeina: { aplica: boolean; motivo: "no_quiere" | "no_probada" | "menor" | "sin_respuesta" | null;
             desde_min: number | null; desde_km: number | null; total_mg: number };
  avisos: Array<"no_llega" | "hueco_largo" | "cafeina_por_encima_del_tope" | "cafeina_sin_dato"
               | "producto_sin_verificar" | "producto_con_cafeina_sin_permiso" | "bebida_no_cuenta">;
}
interface Toma { min: Rango; km: number | null; km_publicado: string | null; tramo: "bici" | "carrera";
                 producto: number; de: "propio" | "carrera"; g: number; cafeina_mg: number }
interface ComparacionDeLaCarrera { km: number[]; texto_oficial: string; producto: number | null;
  certeza: "confirmado" | "probable"; estado: "es_el_tuyo" | "da_lo_mismo_o_mas" | "da_menos"
  | "sin_cifras" | "con_cafeina_segunda_mitad" | "con_cafeina_no"; frente_a: number | null }
```
- **«Te sirve / no te sirve»** se pinta con claves fijas, sin prosa (§9).
- `frente_a` es el gel propio con el que se compara: el más parecido por tipo y por cafeína.
- Las tomas del triatlón van en minutos de bici y en km de la carrera a pie.

## 4. Formulario del atleta (Nexo: `/preparar-carrera/nuevo`; la pública está apagada)

```
Lo que vas a tomar en carrera                                  (hasta 6)
[ Buscar gel, bebida o barrita…                      ▾ ]
┌───────────────────────────────────────────┬───────┬─────────┬────────┬───┐
│ Liquid Gel Orange · Enervit · 60 ml       │ 30 g  │ —       │ ≈3 mg* │ ✕ │
│ Gel X con cafeína · Marca · 60 ml  ⚠ sin verificar │ ?  │ ?  │ ?    │ ✕ │
│   [Escribir las cifras de mi paquete]                                     │
│ Mi isotónica (escrita por ti) · botella   │ 30 g  │ —       │ 300 mg │ ✕ │
└───────────────────────────────────────────┴───────┴─────────┴────────┴───┘
[+ Uno que no está]  Tipo [Gel|Bebida|Barrita|Gominola]  Nombre [         ]
                     Hidratos [  ] g   Cafeína [  ] mg   Sodio [  ] mg   por unidad
Cafeína en carrera                     [Sí | No]
¿Ya la has probado en entrenos?        [Sí | No]          (solo con «Sí»)
```
- Las columnas son hidratos, cafeína y sodio por unidad. El `*` marca un valor «derivado de la sal».
- «Escribir las cifras de mi paquete» convierte uno sin verificar en una **entrada libre** con su nombre ya puesto. Las cifras del envase de la persona son las que cuentan.
- El descargo corto (TEXTOS §4.1) y «revisa los ingredientes si tienes alergias o intolerancias» (TEXTOS §4.2) van debajo.
- Se piensa primero para móvil, con chips de una elección: `Casilla`, como en `preguntas-del-informe.tsx`.

## 5. Entrenador (iPad 1024×1366 y 1366×1024, sin hover; cero textos explicativos)

**Lanzar (`lanzar.tsx`).** Dos filas nuevas, marcadas «del atleta» si vienen de su solicitud:
```
│ Productos            │ [Liquid Gel Orange ✕] [Mi isotónica ✕] [+ ▾]   │
│ Cafeína              │ [Sí | No]   Probada [Sí | No]                    │
```

**Revisión, pestaña «Cifras»** (`informe-denso.tsx`): filas nuevas con su regla y grado.
```
│ Tomas          │ 6 · ≈72 g/h (60–90) │ TM · ausente │ productos │ ✎ resp │
│ Cafeína        │ desde km 21 · 50 mg │ R11 · alta   │ respuestas│ ✎ resp │
│ Gel de carrera │ km 16,2 · 25,8 · 34 · probable │ — │ guía 2026 ↗ │ ficha↗ │
```
- **«✎ resp» en Tomas** abre `EditorDeProductos` (el mismo selector que el atleta), que escribe la enmienda `respuesta.productos`. «✎ resp» en Cafeína abre las dos respuestas. Las dos crean una versión nueva y la pantalla salta a ella (MOTOR-UNICO §5.3).
- **Columna «⚠» por producto**, solo para el entrenador:
  - «sin verificar»;
  - «derivado de la sal»;
  - la `discrepancia` (p. ej. el sodio UK frente al IT de Enervit);
  - «probable».
- Los avisos `no_llega` y `hueco_largo` salen en el bloque de avisos de la revisión.

## 6. Cómo se pinta

| Dónde | Qué | Fichero |
|---|---|---|
| **A4 personal** | En «Hidratos, bebida y sodio»: «Tus tomas», «Lo que da la carrera», «Llevas» y «Para comprar lo que te falta» (solo si `llevar` > 0: hasta 3 supermercados con `abiertoEn` la víspera y el día D; atribución OSM). Al lado, los avisos de la bebida §4.3 y la línea de las cifras del envase (§9); el descargo §4.1 va en el pie de cada página y el §4.2 en la portada, no se repite aquí (juicio de calidad 29-nov, backlog #14) | `components/preparacion-carrera/informe-carrera.tsx` (+ css): un `case "nutricion"` en `bloque` |
| **Nexo** | Lo mismo en la `Seccion id="nutricion"`, con `BloqueTomas` | `informe-impreso.tsx` y `informe-impreso-bloques.tsx` (**nacen en Nexo**; la copia del entrenador entra por `COPIAS_EN_EL_ENTRENADOR`) |
| **Revisión** | los dos pintores tal cual (vista) + las filas de §5 | `revision.tsx`, `informe-denso.tsx` |
| **Correo y push** | **nada** de tomas, productos ni marcas (H-05, C-08) | `correo.ts` sin cambios; un test lo vigila |
| **Guía genérica** | sin cambios en esta ronda (`plan = null`) | §12 P6 |
| **IA** | no ve nombres ni la entrada libre. Ve `{estado, n_tomas, conseguido_g_h, cafeina_desde_km, avisos}`. Marcadores nuevos: `{{tomas_n}}`, `{{tomas_g_h}}`, `{{cafeina_desde_km}}` | `cifrasParaLaIA`, `marcadoresDe` |

```
Tus tomas                                  banda 60–90 g/h · con lo que llevas ≈ 72 g/h
┌───────┬────────────┬──────────────────────────────────────────┬──────┬─────────┐
│ Km    │ Hora carrera│ Qué                                     │ Hidr.│ Cafeína │
│ 5     │ 0:20–0:25  │ Tu gel · Liquid Gel Orange               │ 30 g │         │
│ 10    │ 0:45–0:50  │ Tu gel · Liquid Gel Orange               │ 30 g │         │
│ 16,2  │ 1:15–1:20  │ Gel de la carrera (puesto) · es el tuyo  │ 30 g │         │
│ 25,8  │ 1:55–2:05  │ Tu gel con cafeína · Liquid Gel Comp.    │ 30 g │ 25 mg   │
└───────┴────────────┴──────────────────────────────────────────┴──────┴─────────┘
Llevas: 5 × Liquid Gel Orange (1 de reserva) · 2 × Liquid Gel Competition
Lo que da la carrera
  km 16,2 · 25,8 · 34   «gel de naranja sin cafeína» — probablemente Liquid Gel Orange: es el tuyo
  km 16,2 · 25,8 · 34   «gel cítrico con cafeína» — probablemente Liquid Gel Competition (25 mg): solo en la 2.ª mitad
  km 5,5 … 40,4         agua y Aquarius en vaso: no entra en el reparto · desde el km 23, plátano y orejones
Para comprar lo que te falta: {super} · abre el sábado {horario OSM}   © OpenStreetMap
```

## 7. El chat (Nexo, sobre la fila aprobada)

| Pieza | Cambio |
|---|---|
| `cifra_del_informe` | clave nueva **`tomas`**: la tabla, `llevar`, `cafeina` (con su motivo) y la comparación con la carrera, con trazas TM y R11 |
| `dato_de_la_prueba` · `avituallamientos` | añade `productos_ref` resueltos de la foto: texto oficial, certeza y cifras si está verificado |
| `cerca_de` | ya responde «¿dónde compro geles?» (`supermercado`, `abierto: dia_antes`). No cambia |
| Validador del chat | `numerosDe` lleva las cifras de las tomas. `buscarFrasesProhibidas` con `marcasPermitidas` = las marcas de `tomas.productos` y de la carrera. **Cualquier otra marca se rechaza** |
| Sistema (`chat-ia.ts`) | tres reglas nuevas:<br>1. no propone productos que no estén en las herramientas;<br>2. no da dosis de cafeína, ni por kilo ni fuera de las tomas;<br>3. con un producto de la carrera que no ha probado, contesta «sigue con el tuyo»|

## 8. D-7 y conflictos

- **La D-7 relee el catálogo** de productos por id: los elegidos y los de la carrera. Así, una ficha corregida (p. ej. el sodio de Enervit) entra en la versión nueva.
- **`cambioMaterial`** pasa a ser material si cambia alguna de estas cosas:
  - el número de tomas de un producto;
  - `llevar`;
  - `cafeina.aplica` o `total_mg`;
  - `conseguido_g_h` respecto a la banda (aparece o desaparece `no_llega`);
  - la certeza o el producto de un `productos_ref`.
- **No es material** que se muevan los minutos por la previsión (el ritmo con calor).
- Una enmienda de texto que use `{{tomas_n}}` queda en conflicto si cambia su valor (MOTOR-UNICO §3.3 a).

## 9. Legal: qué se cumple y qué texto nuevo hay que aprobar

| Regla | Cómo se cumple |
|---|---|
| **H-05** (sin cifras en el correo) | el correo no cambia; test: el cuerpo de entrega con tomas no lleva dígitos de las tomas ni nombres de productos |
| **C-08** (correos del servicio sin ofertas) | ni marcas ni enlaces a tiendas en ningún correo ni push; **ningún enlace de afiliado** en ningún pintado; los supermercados son de OSM, por distancia, sin marca destacada |
| **H-02 y H-03** | cada cifra es un valor del producto con fuente y fecha, o una salida de TM, R1 o R11. La prosa no nombra productos (`marca_comercial` sigue igual para la IA y las reglas) |
| **H-04** | la bebida no cuenta; nunca L/h ni sodio por hora: el sodio por unidad solo sale en la ficha del producto, la banda H2 no cambia |
| **H-10** (sin marcas ni declaraciones de salud, Reg. 1924/2006) | **choca con la función**: las marcas salen porque las eligió la persona o las da la organización. No hay recomendación propia ni declaración de salud; «te sirve» se pinta como comparación de cifras |
| **A-01** (sin texto libre) | **choca**: el nombre de la entrada libre (§12 P5) |
| **AB-04** (pauta personalizada) | el reparto es **más personal** que una banda: agrava la pregunta abierta |
| Descargo | «Pauta orientativa general» (TEXTOS §4.1) en el pie de cada página del A4 (no junto a la tabla desde el juicio 29-nov #14); §4.3 junto a la bebida |

| Texto nuevo | Dónde | Aprueba |
|---|---|---|
| «Las cifras de cada producto son las de su envase o su fabricante a {fecha}. Comprueba la etiqueta del tuyo y sus ingredientes.» | bajo «Tus tomas» y en el formulario | **dueño + abogado** (AB-11, H-10) |
| «Si no has probado en tus entrenos el gel de la carrera, sigue con el tuyo.» | «Lo que da la carrera» | dueño (TEXTOS §4.2 ya lo dice) |
| Claves de la comparación: «Es el tuyo» · «Da {g} g; el tuyo, {g} g» · «Lleva cafeína: solo en la segunda mitad» · «Lleva cafeína: no la tomes» · «Sin cifras confirmadas» · «La organización dice "{texto}"; probablemente es {producto}» | ídem | **dueño + abogado** (comparativa de marcas: H-10, AB-08) |
| «Cafeína solo si ya la has probado en entrenos. Menores de 18, sin cafeína.» | formulario y tabla | dueño + abogado (AB-04) |
| «Con lo que llevas no llegas a tu banda: ≈{g} g/h de {min}–{max}. Háblalo con tu entrenador.» | aviso `no_llega` | dueño |
| «No entra en este reparto: bebe según la sed.» | bebidas | dueño |
| «Para comprar lo que te falta» · «Sin verificar: escribe las cifras de tu paquete» · «≈ {mg} mg, calculado de la sal» | — | dueño |

**Documentos que hay que actualizar (2.ª ola):**
- **REGISTRO §2.1**: dos tramos nuevos de práctica de entreno y la lista de productos, con su nombre libre opcional.
- **EIPD**: un riesgo nuevo, «pauta por tomas».
- **CHECKLIST**: H-11 nuevo, «cifras de producto con fuente, fecha y estado de verificación», y una nota en H-10 y en A-01.
- **TEXTOS §1 y §4**: los textos de arriba.

## 10. Pruebas

| Fichero | Qué fija |
|---|---|
| `tomas.test.ts` | Casos en tabla:<br>• maratón de 3:30 con un gel de 30 g: intervalos en `[intervalo_min, hueco_largo]`, conseguido dentro de la banda;<br>• banda 30–60 con un gel de 20 g: `no_llega`, sin productos añadidos;<br>• las 4 combinaciones de cafeína × adulto `true/false/null`: solo sí + sí + no menor da cafeína, y solo desde `T/2`;<br>• tope de 200 mg; un producto de más de 200 mg nunca sale; `cafeina_mg = null` no cuenta;<br>• Valencia 2026 con el gel de la carrera elegido como suyo y sin elegir, y `probable` que no cuenta;<br>• 70.3: bici en minutos y carrera a pie en km, la barrita solo en bici;<br>• `nada` y `poco` sin tomas; sin duración → `sin_tiempo`; la bebida no cuenta;<br>• sin verificar no cuenta;<br>• determinismo (dos llamadas, igual). |
| `productos.test.ts` | `validarProductosElegidos` frente a la misma lista de casos que el SQL (paridad); el nombre rechaza correo, URL y teléfono; 6 productos ≤ 2 KB; `productoDeFila` tolerante; `sodio_origen` |
| `productos-desde-json.test.ts` | el JSON del 29-nov: `chew` → gominola; `verificado` y `derivado_de_sal`; km distintos → informe sin escribir |
| `migracion-productos.test.ts` (PGlite) | `anon` y el atleta leen los activos y no escriben; el entrenador crea y cambia; nadie borra; `informes_respuestas_validas` acepta la cafeína y los productos y rechaza 7 productos, un uuid malo y un nombre con `@` |
| `modelo.test.ts` | `entradasParaLaIA` sin `productos` ni nombres libres (caso «Juan 666555444») |
| `frases-prohibidas.test.ts` | `marca_comercial` solo se perdona con `marcasPermitidas` |
| `motor/ciclo.test.ts` | material frente a no material (§8) |
| `correo-html.test.ts` | H-05 y C-08 con una fila con tomas |
| `informe-carrera.test.tsx`, `informe-impreso.test.tsx`, `revision.test.tsx`, `lanzar.test.tsx` | la tabla y el descargo al lado; «Para comprar» solo con `llevar`; ✎ escribe `respuesta.productos` |
| `chat-herramientas.test.ts` | `tomas`; el número fuera de la herramienta se rechaza; una marca ajena, también |
| Siempre | `tsc` y `espejo:check` en las dos apps; verlo a 1366×1024, 1024×1366 y en móvil (Nexo) |

## 11. Riesgos

| Riesgo | Mitigación |
|---|---|
| AB-04 y H-10 sin respuesta del abogado | se construye también en la pública (§12 P11, «todos a la vez»), que sigue apagada con sus dos interruptores: encenderla exige el visto bueno del abogado a H-10, A-01 y AB-04 |
| Cifras de fabricante viejas o contradictorias (Enervit UK frente a IT) | `verificado`, `discrepancia` y la fecha a la vista; la D-7 relee; «comprueba tu envase» |
| El gel de la carrera es nuevo para la persona | no cuenta si no es el suyo (§12 P2) |
| Un plan que suena a «bebe más» | la bebida fuera del reparto; el validador sigue igual |
| Ritmo incierto: el km de la toma baila | minuto en rango, km a 0,5; en los puestos, el km publicado. Valencia ya tiene reglamento y guía que no coinciden: manda la ficha |
| Se pasa el tope de 2 KB de `respuestas` | máximo 6 productos y nombre de 40; test |
| Tres espejos nuevos que se desincronizan | `espejo:check` en el cierre de cada trabajo |
| **Árbol sucio ahora**: `motor/ciclo.ts`, `revision.tsx`, `etiquetas.ts`, `competiciones/[id]/page.tsx`, `guia-carrera.ts` con cambios sin commit de otro trabajo | los trabajos B y C empiezan **después** de que eso entre en `main` |
| Catálogo inicial pobre (9 verificados de 29) | se pide una ronda más de verificación, desde la etiqueta, con permiso |

## 12. Las preguntas del dueño: DECIDIDAS (29-nov-2026)

Contestadas por el dueño el 29-nov. Donde no dijo nada distinto, vale la opción que
recomendaba este diseño. Lo que cambia respecto a lo recomendado va en **negrita** y está
llevado a su sección.

| # | Pregunta | Decisión (29-nov) |
|---|---|---|
| P1 | ¿La bebida propia cuenta en el reparto? | **No.** Solo cuentan geles, barritas y gominolas. La bebida se lista y «bebe según la sed» (H-04, §3.4) |
| P2 | ¿Cuándo cuenta un gel de la carrera? | **Solo si es el producto propio de la persona**: el mismo producto del catálogo que eligió como suyo (probado), confirmado y verificado (§3.3, paso 4) |
| P3 | La toma de cafeína 60 min antes de la salida (R11 hoy) | **Se queda, Y además la segunda mitad.** La dosis de R11 60 min antes de la salida sigue (fila `cafeina` del día D y calendario), también condicionada a las dos respuestas en «sí» y a `adulto !== false`; en carrera, solo desde la mitad (§3.5). *Cambia lo recomendado («se quita»)* |
| P4 | Tope de cafeína en toda la carrera | **200 mg en total** (lo de antes de la salida + lo de la carrera), `= R11.mg_max_toma`, sin cifra nueva. **Nunca por kilo** (§3.5) |
| P13 | ¿Qué gel va en la segunda mitad si la quiere y ya la probó? | **Su gel con cafeína, primero** (juicio de calidad 29-nov): antes que el del puesto y que su gel sin cafeína, dentro del techo de R1 y de los 200 mg de toda la carrera (`tomas.ts`; prueba 7b de `tomas.test.ts`) |
| P5 | Nombre libre del producto (A-01) | Nombre libre de 40 caracteres, filtrado. Por P11 la entrada libre (con nombre) se construye también en la pública; la pública está apagada y no se enciende sin el abogado (A-01). Ver P11 |
| P6 | ¿La guía genérica nombra los productos de la carrera? | Los nombres sí (ya son oficiales); sus cifras, no, en esta ronda (su decisión del 28-nov) |
| P7 | ¿Unidades de reserva? | 1 por producto (`TM.reserva_unidades`, editable de 0 a 2) |
| P8 | ¿Quién da de alta productos? | El importador y el entrenador o el admin, con fuente y fecha obligatorias. La entrada libre nunca se promueve sola |
| P9 | ¿A qué punto de la banda se apunta? | El medio (0,5) |
| P10 | ¿Barritas y gominolas en la carrera a pie? | Gominolas sí, barritas solo en la bici |
| P11 | ¿Lo ven ya los atletas de Nexo antes de AB-04 y H-10? | **«Todos a la vez»: entra también en el formulario público** (entrada libre y marcas). Se deja **CONSTRUIDO**. La pública ya nace apagada (desde la migración 49, con un interruptor por entrenador en la base: `formularios_publicos.activo`). **Encenderla exige el visto bueno del abogado a H-10, A-01 y AB-04**: es un requisito legal, no técnico, y no bloquea el código. *Cambia lo recomendado («la pública espera al abogado»)* |
| P12 | ¿Se piden ahora la literatura de los intervalos y la verificación del resto del catálogo (agente de Claude, gratis)? | Sí, las dos, en paralelo a la construcción |

**Hecho en el trabajo A (29-nov)**, para que B, C y D lo lean:
- La migración `20261129120000_productos_nutricion.sql` está **escrita y probada en PGlite** (`migracion-productos.test.ts`), **sin aplicar**: la aplica el dueño. Copia: `docs/entregables/aplicar-en-supabase/36-productos-nutricion.sql`.
- El nombre libre usa letras latinas por rangos (`A-Za-z0-9À-ÖØ-öø-ÿ`) y no `\p{L}`: la base no tiene `\p{…}` y las dos tienen que decir lo mismo. Sin «@» ni «:», no cabe un correo ni un `https://`; además, sin `www.` y sin teléfono (la expresión de `enmiendas.ts`, copiada en `productos.ts` porque `enmiendas.ts` no vive en Nexo; un test vigila que no se separen).
- El importador es `scripts/catalogo/productos-nutricion.ts` (`npm run catalogo:productos-nutricion`, en seco por defecto) con la parte pura en `productos-desde-json.ts`. Los datos, en `datos/productos-2026-11.json` (la investigación tal cual + clave, nombre del catálogo, fuente, discrepancia o el motivo para descartar) y `datos/valencia-2026-productos.json`.
- De los 29 de la investigación entran **24 (9 verificados)**. Fuera, con su motivo: el «gel de carrera de Valencia» (no es un producto: va en el `productos_ref`), Maurten Gel 160, SiS Beta Fuel y GU Energy Gel Original (sin unidad), y 226ERS Race Day Caffeine (no existe).
- **La media de Valencia no se enlaza**: la investigación es de la edición 2026 y el catálogo solo tiene la de 2027 (sin punto de geles). No se pasan datos de una edición a otra.
- La IA tampoco ve el `productos_ref` de la carrera (`fotoParaLaIA`), además de la respuesta `productos`.
- Reimportar el calendario conserva el `productos_ref` (`conservarProductosRef`).

## 13. Reparto de la construcción (4 trabajos en paralelo, ficheros DISJUNTOS)

Los contratos que comparten están fijados arriba y nadie los cambia sin avisar:
- tipos de §1.3 y §3.6;
- respuestas de §1.3;
- `productos_ref` de §1.2;
- parámetros TM de §3.2;
- `marcasPermitidas`;
- la clave del chat `tomas`.

| Trabajo | Ficheros suyos (y solo esos) | Hecho cuando |
|---|---|---|
| **A · Base, catálogo y respuestas** | `supabase/migrations/20261129120000_productos_nutricion.sql` · `docs/entregables/aplicar-en-supabase/36-productos-nutricion.sql` · `lib/preparacion-carrera/{productos,productos-desde-json,productos-queries,migracion-productos}.ts` (+ tests) · `modelo.ts` (+ test) · `catalogo-desde-json.ts` (+ test, `productos_ref`) · `scripts/importar-productos-nutricion.ts` · `docs/specs/preparar-carrera/datos/{productos-2026-11,valencia-2026-productos}.json` (de los JSON del 29-nov) · espejos en Nexo de `productos.ts` y `modelo.ts` | PGlite verde; migración aplicada por MCP (solo crea); importados los 29 productos y Valencia 2026 |
| **B · Motor puro** | `lib/preparacion-carrera/{tomas,reglas,plan,estrategia-avituallamientos,dia-d,informe,frases-prohibidas}.ts` (+ tests) · `motor/{preparar,redaccion,numeros,enmiendas,ciclo,pintar-chat}.ts` (+ tests) · los espejos en Nexo de los idénticos (`tomas`, `reglas`, `plan`, `estrategia-avituallamientos`, `dia-d`, `informe`, `frases-prohibidas`, `motor/numeros`, `motor/pintar-chat`) | `tomas.test.ts` con los casos de §10; `espejo:check` limpio |
| **C · Entrenador** | `motor/{servidor,queries}.ts` (+ tests) · `app/(app)/competiciones/**` · `components/competiciones/{lanzar,revision,informe-denso,etiquetas,productos-elegidos}.tsx/.ts` (+ tests; `productos-elegidos` es nuevo) · `components/preparacion-carrera/informe-carrera.{tsx,css,test.tsx}` · `lib/preparacion-carrera/correo-html.test.ts` | verlo a 1366×1024 y 1024×1366 con la fila de Valencia |
| **D · Nexo** | `entrenos-atleta`: `components/preparacion-carrera/{preguntas-del-informe,formulario-de-mi-informe,elegir-productos,informe-impreso,informe-impreso-bloques}.tsx` + `informe-impreso.module.css` (+ tests) · `lib/preparacion-carrera/{formulario,del-atleta,productos-queries,chat-herramientas,chat-ia,chat-validador}.ts` (+ tests) · `app/(app)/preparar-carrera/**` · **y** las copias de los 3 ficheros del pintor en `entrenos-online/components/preparacion-carrera/informe-impreso*` (solo D las toca) | verlo en móvil y en la pestaña «Nexo» de la revisión |

**2.ª ola:**
- integrar A↔B↔C↔D;
- `tsc` y `espejo:check` en las dos apps;
- un validador que intente **tumbarlo**, sin escribir nada;
- los textos de §9 en TEXTOS, CHECKLIST, REGISTRO y EIPD, tras las respuestas del dueño;
- el cierre de NUTRICION-ESTADO con un enlace aquí;
- limpiar los worktrees.
