# Semántica de progresiones — piloto (45 celdas leídas)

> [!IMPORTANT]
> **Corregido el 2026-08-24: la línea de «Estado» de abajo había caducado. El documento
> NO se retira** — lo cita código de producción: `lib/periodization/progression-semantics.ts:25`
> y `lib/periodization/select-rung-by-semantics.ts:138` señalan su **§1** como el contrato
> del JSONB, `lib/periodization/clone-level-adaptation.ts:64` apunta a sus líneas 153-156, y
> la migración `20260805152440_progression_semantics.sql:2` lo cita igual. **§1 sigue siendo
> el bueno.**
>
> Lo único falso era «Nada de esto está escrito en la BD»: **se sembró el 2026-08-05**. Las
> 45 celdas de este piloto entraron tal cual, dentro de las 322 de
> [`semantica-catalogo-completo.md`](../../_archivo/specs/autoria-directa-entrenador/semantica-catalogo-completo.md).

> **Estado el 2026-08-04, tal como se escribió**: propuesta del agente, pendiente de
> bendición del coach. Piloto sobre carrera Z3 (zona 9), nado Z6 (zona 16) y contraste
> carrera Z4 (zona 12). Fuente: lectura entreno a entreno de las 45 series (450
> descripciones) + señal determinista `corr()` calculada en SQL sobre Supabase.

## La vara (lo que dictó el coach)

- Cada celda del catálogo (disciplina × zona × objetivo × nivel) tiene ~10 entrenos que
  **son una progresión** ("36 minutos en zona 3 = una progresión de fraccionado hacia
  algo más continuo" — es literalmente el block 18).
- Dos ejes: **dirección** (`fraccionado hacia continuo` o `rotación de formas`) y
  **volumen en zona** (`constante` o `creciente en base a repeticiones`).
- Las progresiones no lineales son legítimas: la celda de 16′ en Z6 de natación
  (block 124) sube y baja de dureza porque **rota formas a volumen constante**.
  No es un dato roto.

---

## 1. Contrato propuesto: `workout_blocks.progression_semantics` (jsonb)

Un solo campo por celda, al lado de `progression_mechanic` (que se conserva como señal
mecánica) y **sin tocar** `progression_rules` (que es otra cosa: la progresión semanal
dentro del plan — base/increment/deload — no la semántica de la escalera de 10).

```jsonc
{
  "v": 1,
  "direccion": "hacia_continuo",        // 'hacia_continuo' | 'rotacion'
  "volumen_zona": "constante",          // 'constante' | 'creciente' | 'sobre_fijo' (pendiente de Q1)
  "esqueleto": "9.000 m Z3 clavados en cada peldaño; N piezas iguales + r corto en Z1",
  "perilla": "se funden los quinientos: 18×500 r20\" → 2×4500 r2'20\" → 9.000 del tirón",
  "linealidad": {
    "dureza": 0.818,                    // corr(variation_index, hardness)
    "volumen": null,                    // corr(variation_index, zone_amount); null = varianza cero = constante EXACTO
    "medidos": 10,                      // entrenos con hardness no nulo
    "calculada_en": "2026-08-04"
  },
  "confianza": "alta",                  // 'alta' | 'media' | 'baja'
  "origen": "agente",                   // 'agente' | 'coach'
  "flags": [],                          // vocabulario cerrado, ver §3
  "nota": null                          // texto libre corto, opcional (p.ej. "v6 sin medir")
}
```

### Para qué usa cada campo el sistema

| Campo | Quién lo consume y para qué |
|---|---|
| `direccion` | **Generador/copiloto**: decide cómo crear el peldaño 11 o rellenar un hueco — si `hacia_continuo`, interpola en la rampa (funde/encoge descansos); si `rotacion`, saca una forma nueva del repertorio a volumen constante y NO intenta "corregir" el sube-y-baja. **MCP**: lo expone para que el copiloto explique la celda sin re-deducirla. **Boceto B**: icono flecha (→ continuo) vs ciclo (⟳ rotación). |
| `volumen_zona` | **Generador**: en `creciente` el eje que se mueve son las repeticiones (primero suma reps, luego crece la pieza); en `constante` el volumen es invariante duro. **Validador de datos**: en una celda `constante`, un peldaño con `zone_amount` fuera de ±10% es sospecha de parseo roto, no progresión — exactamente lo que pasó en los blocks 8 y 124. |
| `esqueleto` | Lo que **NO cambia** a lo largo de la escalera. Restricción dura del generador (no lo puede tocar al variar). Línea principal del **Boceto B**. Ancla citable del copiloto ("esta celda mantiene N×pieza Z3 + r Z1"). |
| `perilla` | Lo que **SÍ cambia**, dicho como lo dice él ("se funden las piezas", "encoge el descanso", "rota la forma"). Subtítulo del **Boceto B**; respuesta literal del copiloto a "¿cómo progresa esta celda?"; es el texto que el coach corrige en el popover. |
| `linealidad` | La señal determinista, **re-computable**: si los workouts de la celda cambian y la señal se aleja de la etiqueta, se re-flaggea la celda (detector de drift). Van **dos** corr porque la dureza sola es ciega al tipo `creciente` (ver §3). Es señal, no veredicto. |
| `confianza` | Ordena la cola de revisión del coach (bajas primero). El copiloto matiza el lenguaje ("según tu semántica" vs "según mi lectura"). |
| `origen` | Autoridad. `coach` es canon: el re-clasificador automático no lo pisa jamás; `agente` es propuesta re-sembrable. |
| `flags` | Honestidad operativa: los casos frontera etiquetados sin mentir (§3), filtrables en la UI. |

### Qué NO meto, y por qué

- **El paso a paso v_i→v_{i+1}**: ya vive en los workouts; duplicarlo aquí se pudre a la
  primera edición.
- **Parámetros numéricos de la perilla** (p.ej. "−10″ por peldaño"): solo carrera Z4 es
  tan regular; en el resto sería falso rigor. Si el generador los necesita, se derivan
  del `structure` en runtime.
- **La comparación con la familia hermana** (ley del detector): es una relación ENTRE
  celdas; se computa cuando se necesita, no se persiste aquí.
- **Tabla nueva**: no. ~150 celdas hoy; un jsonb en `workout_blocks` basta. Si algún día
  filtramos por dirección, índice funcional y listo.
- **Umbrales de clasificación dentro del campo**: los umbrales de siembra (§5) son
  parámetros configurables del sistema, no verdad por celda.

---

## 2. La semántica de cada celda del piloto

Convención: los niveles que comparten serie **idéntica** van en una fila («íd.» = mismo
esqueleto/perilla que la fila de arriba). `lin h` = corr dureza; `lin v` = corr volumen
(null = volumen exacto constante). Conf = confianza.

### Carrera Z3 (zona 9) — las rampas

| Celda | Esqueleto | Perilla | Dir | Vol | lin h | lin v | Conf | Flags |
|---|---|---|---|---|---|---|---|---|
| **18** · mant. N8 · 36′ ("la del dictado") | 9.000 m Z3 clavados; N piezas iguales + r corto Z1 | se funden los quinientos: 18×500 r20″ → 2×4500 r2′20″ → 9.000 del tirón; el descanso por pieza crece pero cada vez hay menos paradas | → | const | 0.818 | null | alta | — |
| **8** · des. activar N8 · 68′ | ~19.000 m Z3; N piezas + una pieza suelta que cuadra el total; r Z1 | se funden las piezas: de 24×800 r25″ a 19.000 seguido; el descanso crece 25″→1′30″ y desaparecen las paradas | → | const | 0.476* | 0.186* | alta | `senal_rota_parser` `mecanica_contradice` |
| **10** · des. activar N10 · 80′ | sobre de 80′; piezas Z3 + recuperación Z1 dentro del sobre | la zona se come la recuperación: de 20×1′ (20′ de Z3) al 80′ seguido; en medio, pirámides 10-8-6-4-2 | → | **sobre fijo** (Q1) | 0.714 (9) | 0.902 | alta dir / media vol | `sobre_fijo` `desvio_repertorio` `sin_medir_parcial` |
| **20** · mant. N10 · 40′ | sobre de 40′; ídem a media escala | íd. 10×1′ → 40′ seguido, con pirámide y escalera en v5–v6 | → | **sobre fijo** (Q1) | 0.765 (9) | 0.902 | alta dir / media vol | `sobre_fijo` `desvio_repertorio` `sin_medir_parcial` |

\* señal envenenada: en v3–v7 las piezas sin etiqueta `Z3` ("12x1500**+1000Z3**") fueron
a parar a recuperación → h=1,00 falsos. La lectura es inequívoca: rampa limpia a
~19.000 m constantes.

### Carrera Z4 (zona 12) — el contraste: densidad pura

| Celda | Esqueleto | Perilla | Dir | Vol | lin h | lin v | Conf | Flags |
|---|---|---|---|---|---|---|---|---|
| **23–24** · des. activar N1–2 · 20′ | 10×2′ Z4; ni el número ni la pieza cambian | solo encoge el descanso: 2′→30″, a 10″ por peldaño; las piezas nunca se funden | → | const | 0.991 | null | alta | `serie_identica_niveles` |
| **25–26** · N3–4 · 25′ | 8×3′ Z4 fijas | íd.: r 2′→30″ | → | const | 0.995 | null | alta | `serie_identica_niveles` |
| **27** · N5 · 30′ | 10×3′ fijas | íd. | → | const | 0.995 | null | alta | — |
| **28** · N6 · 35′ | 12×3′ fijas | íd. | → | const | 0.995 | null | alta | — |
| **29** · N7 · 40′ | 10×4′ fijas | íd. | → | const | 0.997 | null | alta | — |
| **30** · N8 · 45′ | 11×4′ fijas | íd. | → | const | 0.997 | null | alta | — |

Aquí `progression_mechanic='densidad'` encaja perfecto. Nota de método: estas rampas dan
corr ~0.99 porque la dureza sube **lineal** (solo descanso); la rampa del 18, igual de
perfecta, da 0.82 porque fusionar piezas hace la dureza **convexa**. 0.8 ya es rampa
ejemplar.

### Nado Z6 · desarrollo_activar (105–114) + mantenimiento (142–144) — rotaciones

| Celda | Esqueleto | Perilla | Dir | Vol | lin h | lin v | Conf | Flags |
|---|---|---|---|---|---|---|---|---|
| **105–108** · N1–4 · 7–10′ | ~600 m Z6 en 2–3 bloques con R=100–200 Z1; combos de 25/50/100 al C/ | rota la forma del mismo veneno: una semana 50s a tope, otra 100s con 25s, otra la escalera 100-50-25; el volumen no se mueve | ⟳ | const | −0.614 | −0.472 | alta | `serie_identica_niveles` `h_falsos_parser` |
| **109–110** · N5–6 · 11–12′ | íd. escalado (~900 m, C/2′) | íd. | ⟳ | const | −0.482 | −0.152 | alta | `serie_identica_niveles` |
| **111–112** · N7–8 · 13–14′ | íd. (~1.200 m, C/1′50) | íd. | ⟳ | const | −0.33 | −0.367 | alta | `serie_identica_niveles` |
| **113** · N9 · 15′ | íd. (~1.400 m, C/1′45) | íd. | ⟳ | const | −0.245 | −0.127 | alta | — |
| **114** · N10 · 16′ | íd. (~1.500 m) | íd. | ⟳ | const | −0.288 | −0.290 | alta | — |
| **142** · mant. N8 · 8′ | ~700 m Z6 en 2–3 bloques R=200–300 Z1; combos 25/50/100 | rota combos y por detrás la pieza crece: los 25s se van yendo, los 100s van mandando; el final es más amable que el arranque | ⟳ | const | −0.712 | 0.716* | **media** | `deriva_pieza_larga` `senal_contradice_lectura` `zona_mixta_v1` |
| **143** · N9 · 9′ | íd. (~800 m) | íd. | ⟳ | const | −0.758 | 0.561* | media | íd. |
| **144** · N10 · 10′ | íd. (~900 m) | íd. | ⟳ | const | −0.817 | 0.522* | media | íd. |

\* lin v engañosa: no es volumen creciente, es la cola en **Z5** de v1 (4–6×50Z5) y
arranques pequeños. Otro recordatorio de que la señal no es veredicto.

### Nado Z6 · desarrollo_habilidad (115–124) — la rotación canónica del coach

| Celda | Esqueleto | Perilla | Dir | Vol | lin h | lin v | Conf | Flags |
|---|---|---|---|---|---|---|---|---|
| **115–117** · N1–3 · 7–9′ | ~600–750 m Z6 en 2–3 bloques R=100–200 Z1 | rota la forma a volumen fijo: 100+25s, 100+50s, 100s corridos, 150s, 200s; la dureza sube y baja adrede | ⟳ | const | 0.324 | −0.134 | alta | `serie_identica_niveles` |
| **118** · N4 · 10′ | íd. (base 150) | íd. | ⟳ | const | 0.154 | −0.124 | alta | — |
| **119–120** · N5–6 · 11–12′ | íd. (150/200) | íd. | ⟳ | const | 0.216 | 0.111 | alta | `serie_identica_niveles` |
| **121** · N7 · 13′ | íd. (150–250) | íd. | ⟳ | const | −0.130 | −0.061 | alta | — |
| **122** · N8 · 14′ | íd. (200–250) | íd. | ⟳ | const | −0.236 | −0.200 | alta | — |
| **123** · N9 · 15′ | íd. (200–300) | íd. | ⟳ | const | −0.274 | 0.070 | alta | — |
| **124** · N10 · **16′ (la ejemplar)** | ~1.800 m Z6 en 2–3 bloques con R=100–200 Z1 (o serie al r′2′30) | cada peldaño una forma distinta de gastar los 1.800: 200+50s, 200+100s, 150s en tanda, 300+50s… y de fondo la pieza larga crece 200→300 | ⟳ | const | −0.324 | −0.174* | alta | `mecanica_contradice` (dice 'densidad') `za_falsos_parser` (v4/v9) `deriva_pieza_larga` |

\* los za=1200 de v4/v9 son piezas sin etiqueta Z6 ("+3x100 C/1'45") que el parser mandó
a recuperación; el volumen real es 1.800 clavado. **Dato de familia**: la linealidad
invierte el signo del N1 (+0.32) al N10 (−0.32) siendo la misma doctrina — |r| bajo en
todos los niveles = exactamente la firma de una rotación.

### Nado Z6 · desarrollo_progresion (125–134) — el "creciente" que sí existe publicado

| Celda | Esqueleto | Perilla | Dir | Vol | lin h | lin v | Conf | Flags |
|---|---|---|---|---|---|---|---|---|
| **125–127** · N1–3 · 7–9′ | piezas Z6 al C/ con 30–90″ de intervalo, sin R entre bloques; el volumen sube peldaño a peldaño (300→1.200 m) | suma repeticiones al mismo 50/30″: 6→8→10→12→14; cuando revienta, crece la pieza (75, 100, 150) y se reagrupa | → (la pieza crece) | **creciente** | 0.114 (¡ciega!) | **0.967** | alta | `serie_identica_niveles` `mecanica_contradice` (dice 'consolidacion') `dureza_ciega` |
| **128–129** · N4–5 · 10–11′ | íd.; ventana +1–2 peldaños (arranca en 8×50) | íd. | → | creciente | 0.671 | 0.911 | alta | `serie_identica_niveles` `ventana_deslizante` |
| **130–131** · N6–7 · 12–13′ | íd.; ventana +2–3 (arranca en 10×50) | íd. | → | creciente | 0.814 | 0.892 | alta | íd. |
| **132–134** · N8–10 · 14–16′ | íd.; ventana +4 (14×50 → 7×200/90″) | íd. | → | creciente | 0.758 | 0.892 | alta | íd. |

**Descubrimiento estructural**: la familia entera es UNA escalera larga (~14 peldaños
50→75→100→150→200) y cada nivel ve una **ventana deslizante de 10**: la serie del N4
empieza donde la del N1 llevaba 2 peldaños. Es un mecanismo de propagación distinto al
de activar/habilidad (que escalan el contenido nivel a nivel).

### Reparto del piloto (45 celdas)

| Semántica | Celdas | Cuántas |
|---|---|---|
| hacia_continuo · constante | 8, 18, 23–30 | 10 |
| hacia_continuo · sobre fijo (frontera, Q1) | 10, 20 | 2 |
| rotación · constante | 105–114, 115–124, 142–144 | 23 |
| hacia_continuo · creciente por repeticiones | 125–134 | 10 |

Patrón limpio: en este piloto **carrera = rampas, nado Z6 = rotaciones**, y el tipo
"creciente" que el coach daba por casi inexistente está publicado al completo en la
familia `desarrollo_progresion` de nado (los 10 niveles, todo material suyo).

---

## 3. Casos frontera (y cómo los etiqueta el contrato sin mentir)

1. **Sobre fijo que se come la recuperación** (blocks 10, 20). El sobre de sesión es
   constante (80′/40′) pero los minutos EN zona crecen 25%→100% mientras las
   repeticiones bajan — no encaja ni en `constante` ni en `creciente en base a
   repeticiones`. Etiqueta: valor propio `sobre_fijo` + flag, pendiente de Q1.
2. **Rampa con paréntesis de repertorio** (10, 20: pirámides 10-8-6-4-2 y escalera
   10…1 en v5–v6). Sigue siendo `hacia_continuo` (acaba en el seguido) — flag
   `desvio_repertorio`, el generador no debe "alisar" ese tramo.
3. **La rampa perfecta no da corr 1**: fundir piezas hace la dureza convexa (block 18 =
   0.82); solo el encogido puro de descanso es lineal (Z4 = 0.99). El umbral de rampa
   debe ser generoso (≥0.7, configurable) y la palabra final es de la lectura.
4. **La dureza es ciega al `creciente`** (125–127: lin h 0.11 con lin v 0.97). Por eso
   `linealidad` lleva dos números: sin corr de volumen, la familia entera parecería
   "caótica" y se etiquetaría rotación. Al revés también: lin v 0.5–0.7 en 142–144 que
   NO es creciente (cola Z5 de v1) — ninguna señal sola es veredicto.
5. **Señal envenenada por el parser** (8, 105–108 v2/v4, 124 v4/v9): piezas sin etiqueta
   de zona ("+1000", "+3x100 C/1'45") van a recuperación y fabrican h=1,00 o caídas de
   volumen falsas. Etiqueta: flags `senal_rota_parser` / `za_falsos_parser` / 
   `h_falsos_parser`; la semántica textual sale igual de la lectura (confianza alta si
   la serie se lee limpia). Son además candidatos a arreglo de datos, no de contrato.
6. **Rotación con deriva** (habilidad: la pieza larga crece 200→300; mantenimiento: los
   25s desaparecen y mandan los 100s, con lin h −0.8). La forma rota Y hay una corriente
   de fondo direccional. Etiqueta: `rotacion` + flag `deriva_pieza_larga`, confianza
   media en mantenimiento, y Q2 al coach.
7. **Celdas a medio medir** (v6 de 10 y 20: "10-9-8…-1′ r3′" sin métricas). El corr se
   calcula sobre 9 puntos y `linealidad.medidos` lo dice; flag `sin_medir_parcial`. La
   perilla sale igual de leer.
8. **Niveles vecinos con serie idéntica** (23–24, 25–26, 105–108, 115–117, 125–127…)
   pese a coordenadas de volumen distintas. La semántica no sufre (es la misma), pero el
   flag `serie_identica_niveles` deja constancia de que el contenido aún no está
   diferenciado por nivel.

Vocabulario de flags propuesto (cerrado, ampliable por migración de `v`):
`sobre_fijo` · `desvio_repertorio` · `deriva_pieza_larga` · `sin_medir_parcial` ·
`senal_rota_parser` · `za_falsos_parser` · `h_falsos_parser` ·
`senal_contradice_lectura` · `mecanica_contradice` · `dureza_ciega` ·
`ventana_deslizante` · `serie_identica_niveles` · `zona_mixta_v1`.

---

## 4. Preguntas abiertas para el coach (3)

1. **Los sobres fijos de carrera Z3 N10** (80′ y 40′: de 20×1′ al seguido, la zona se va
   comiendo la recuperación): ¿los llamamos **volumen constante** (el sobre no se mueve)
   o **creciente** (los minutos en zona suben hacia la coordenada)? Decide si el enum
   lleva dos valores o tres (`sobre_fijo`).

   > **Respuesta del coach (2026-08-04)**: esa columna (carrera Z3 · Activar) está
   > **sin desarrollar** — casi todos los niveles tienen solo la foto final (7000Z3 …
   > 21000Z3) y "si el nivel diez es así de brusco es porque no están cerrados del
   > todo". Consecuencia: **no se crea el tercer valor del enum** por material sin
   > cerrar; los blocks 10 y 20 se etiquetan flag `sin_cerrar` + confianza baja y
   > quedan fuera de doctrina hasta que el coach cierre la columna. El mecanismo
   > "la zona se come la recuperación" queda registrado como candidato, no como tipo.
2. **La deriva dentro de la rotación**: en habilidad Z6 la pieza larga crece 200→300 del
   peldaño 1 al 10; en mantenimiento Z6 los 25s desaparecen y mandan los 100s. ¿Esa
   corriente de fondo es doctrina (el generador debe respetarla al rotar) o accidente
   del material?
3. **¿La bendición va por familia o por celda?** La semántica es idéntica en los 10
   niveles de cada familia del piloto (y varios niveles comparten serie literal).
   Bendecir una vez y propagar ahorra 10× toques en el popover; el coste es perder la
   excepción por nivel (que hoy no hemos visto, pero la señal sí cambia de signo dentro
   de habilidad).

---

## 5. Siembra a todo el catálogo y encaje con el Boceto B

**Siembra** (cuando el coach bendiga el contrato):

1. El agente clasificador recorre todas las celdas con ≥8 entrenos: calcula
   `linealidad` (dureza + volumen) en SQL, **lee** las descripciones y escribe
   `progression_semantics` con `origen='agente'`. Umbrales solo como pre-filtro de
   confianza (sugerencia inicial, configurables): lin h ≥ 0.7 → candidata rampa;
   lin v ≥ 0.85 → candidata creciente; |lin h| ≤ 0.4 y lin v bajo → candidata rotación;
   zona gris → `confianza='media'` y a la cola de revisión.
2. El popover de progresión (Boceto B) muestra esqueleto + perilla con edición en línea;
   cualquier corrección hace upsert del campo y pasa `origen='coach'`. Las celdas con
   `confianza` baja/media y las contradicciones (`mecanica_contradice`,
   `senal_contradice_lectura`) se ordenan primero.
3. **Detector de drift**: cuando cambian los workouts de una celda (edición, variación
   nueva bendecida), se recalcula `linealidad`; si se aleja de la etiqueta persistida,
   la celda se re-flaggea — sin pisar nunca un `origen='coach'`.

**Qué pieza del Boceto B consume cada campo**:

| Pieza del boceto | Campo |
|---|---|
| Línea principal (lo que no cambia) | `esqueleto` |
| Subtítulo en voz de entrenador (lo que cambia) | `perilla` |
| Icono → / ⟳ junto al título | `direccion` |
| Chip de volumen ("constante · 9.000 m" / "creciente 300→1.200") | `volumen_zona` (+ min/max de `zone_amount`) |
| Leyenda del sparkline de dureza ("señal 0.82 · 10 medidos") | `linealidad` |
| Badge de estado ("leída por el copiloto" / "bendecida") | `origen` + `confianza` |
| Avisos discretos (⚠ v6 sin medir, ⚠ señal rota) | `flags` + `nota` |

Vecinos que este contrato NO toca: `progression_mechanic` (clasificador mecánico, queda
como señal), `hardness_span` (amplitud, alimenta el sparkline), `progression_rules`
(progresión semanal del plan), `family_id` (ojo: la familia habilidad 115–124 hoy no lo
tiene enlazado — la siembra por familia de Q3 lo necesitaría).
