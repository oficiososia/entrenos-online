# Carga de hidratos: decisiones y doctrina lista para `reglas.ts` (3-dic-2026)

**Para:** la sección «Carga y comida previa» del informe de Preparar carrera (`lib/preparacion-carrera/reglas.ts`,
R3 y R4). **Cierra** el §8 de [`carga-de-hidratos-personalizada.md`](carga-de-hidratos-personalizada.md) con lo
que decidió el dueño el 3-dic:

- **(a) Duración de la carga** según la duración de la carrera, revisando la documentación científica de Pablo
  frente a la evidencia del brief (§1).
- **(b) Banda personalizada** con sus respuestas: lo que toma en entrenos y si repite distancia → mitad baja o
  alta (§2).
- **(c) Reparto comida a comida** del D-2, el D-1 y el desayuno del D0 desde su hora de salida, con raciones
  españolas en peso **en crudo**, **después** de la revalidación legal:
  [`../legal/preparar-carrera/VALIDACION-PLAN-COMIDAS.md`](../legal/preparar-carrera/VALIDACION-PLAN-COMIDAS.md)
  (veredicto: **sí, como guía general**, con 14 condiciones que este documento ya cumple).
- **(d) Poca fibra para todos** durante la carga.
- Y los demás valores por defecto del brief: gramos del desayuno según el margen hasta la salida, hora mínima
  del desayuno, opción líquida, raciones con su composición, «la báscula puede subir» **sin cifra de kilos**, y
  una recomendación neutra en sexo con «suma, no cambies».

**No toca código** (el dueño está commiteando otra cosa). Todo lo que va a `reglas.ts` está en §3 y §5 con su
nombre, defecto, rango, grado y fuente. Etiquetas de certeza: las del brief madre (§0.1, §0.2).
**PROPUESTA** = sin estudio que la fije; la ajusta el entrenador.

---

## 0. Las decisiones, en una tabla

| # | Tema | Decisión | Grado |
|---|---|---|---|
| 1 | ¿Cargar? | Solo si la duración prevista `T` > **90 min**. Con 90 o menos: sin carga y **sin cifra** («come como un día de entreno») | MODERADA |
| 2 | Horas de carga | **36 h** si `T` va de 90 a 180 min · **48 h** si pasa de 180. Nunca menos de 36 (la propuesta de 24 h del brief **se descarta**) | Banda 36–48: MODERADA · elegir dentro por `T`: BAJA (PROPUESTA) |
| 3 | Dosis | **8–10 g/kg/día** (sin cambio). Sin peso: **420–550 g/día** (`base`) o **550–690 g/día** (`alto`) | MODERADA (banda) · MUY BAJA (paso a gramos) |
| 4 | Nivel | `alto` solo si toma **30–60 o más de 60 g/h** en entrenos **y repite** distancia; si no, o si falta alguna respuesta, `base` | MUY BAJA (PROPUESTA) |
| 5 | Reparto | Por comidas con **día y hora**, desde su salida hacia atrás: desayuno 20 % · media mañana 10 % · comida 30 % · merienda 15 % · cena 25 %. Solo **hidratos**; el resto de la comida no se toca | AUSENTE (costumbre; lo fija el entrenador) |
| 6 | Desayuno del D0 | **3 h antes** de su salida (o de su oleada); nunca antes de las **05:00**; gramos según el margen que quede; **líquido** si quedan menos de 2 h | MODERADA (1–4 g/kg, 1–4 h) · BAJA (3 h) · MUY BAJA (gramos por margen) |
| 7 | Fibra | **Poca fibra para todos durante toda la carga** y en el desayuno. Sin cifra de gramos de fibra y **sin FODMAP** | BAJA |
| 8 | La báscula | «Puede subir un poco: es combustible con su agua, no grasa. No hace falta pesarse». **Sin kilos** | BAJA (cifra) · mecanismo sólido |
| 9 | Sexo | No se pregunta. Una sola regla. Para todos: «**suma, no cambies**» | BAJA–MODERADA |
| 10 | Menores | **Sin reparto comida a comida ni calculadora**: siguen con las líneas generales de hoy, en `base` | Condición legal (no es doctrina) |
| 11 | Composición de las raciones | Las cifras de BEDCA del brief, **provisionales**: no se publican sin la autorización de AESAN. Hasta entonces, valores de USDA FoodData Central (dominio público) y «manda la etiqueta» | Condición legal (VALIDACION-PLAN-COMIDAS §7) |

---

## 1. (a) Duración: Pablo frente a la evidencia

### 1.1 Qué se leyó del paquete de Pablo

El paquete `nexo-nutricion` está en `C:\Users\migue\Downloads\nexo-nutricion-paquete.zip`. Se descomprimió **solo
para leer** en el scratchpad de la sesión, sin los textos completos de los papers. Ficheros leídos:

- `kb/playbook/carga_cho_y_precompeticion.yaml`: las reglas `CARGA_CHO`, `CARGA_CHO_MUJER`, `PRE_COMIDA`,
  `PRE_SNACK_CERCANO`, `PRE_COMIDA_COMPOSICION`, `PRE_COMIDA_MUJER`, `CARGA_BAJA_FIBRA_RESIDUO`, `PRE_FODMAP_24H`,
  `CARGA_PESO_AGUA`, `CARGA_NO_GRASA_NI_AYUNO` y `CARGA_REDUCCION_ENTRENAMIENTO`;
- `kb/playbook/CONFLICTOS.md` (C6 y C20), `HUECOS.md` (n.º 10) y `REVISAR_DIETISTA.md` (n.º 14);
- `packages/nutri-motor/rules/rules.default.json` (`CARGA_CHO`), `src/engine.ts:727-756` y `src/fueling.ts:296-325`
  (cómo calcula de verdad);
- `kb/evidencia/claims.jsonl` (las citas literales de cada fuente que usa) y `manifest.csv`.

**Qué peso tiene.** Pablo **no es dietista-nutricionista**, las reglas están en `borrador` y «las tomó Claude por
delegación» ([`ANALISIS-PAQUETE-PABLO.md`](../specs/nutricion/ANALISIS-PAQUETE-PABLO.md) §0). Por eso aquí su paquete
vale como **índice de fuentes con cita literal**, no como autoridad (AB-15). Cada número que entra lleva la fuente
**primaria** que él cita, nunca «lo dice Pablo».
Su paquete es trabajo del propio equipo (Pablo, cotitular, 3-dic): no necesita licencia; se mantienen las licencias de las fuentes
externas que compiló (BEDCA, AESAN por escrito; USDA, CC0; Open Food Facts, ODbL).

### 1.2 Lo que dice su regla y lo que hace su motor

| Regla de Pablo | Lo que dice | Lo que hace el motor | Su grado |
|---|---|---|---|
| `CARGA_CHO`, tramo ≥ 90 min | 10–12 g/kg/día «durante 36–48 h»; objetivo 10 | **2 días de calendario enteros** (D-2 y D-1) a 10 g/kg (`dias: 2`, `engine.ts:732-751`) | alta |
| `CARGA_CHO`, tramo < 90 min | 7–12 g/kg «en las 24 h previas»; objetivo 8; `aplica: false` | Emite igualmente **1 día a 8 g/kg** (el `aplica` solo apaga el ajuste de mujeres) | alta |
| `CARGA_CHO_MUJER` | Con sexo F: 8–12 g/kg; en fase lútea, «priorizar 2 días completos» | Pide **sexo y fase del ciclo** | moderada |
| `PRE_COMIDA` | 1–4 g/kg, 1–4 h antes, **≈1 g/kg por hora de antelación**, 3 h por defecto | `g/kg = horas × 1`, entre 1 y 4 | alta |
| `PRE_COMIDA_MUJER` | Mujeres: 3–4 h antes | Recorta la ventana a 3–4 h | moderada |
| `PRE_SNACK_CERCANO` | Con menos de 1 h: 30–60 g (máx. 75 g, ≤ 1 g/kg) | — | moderada |
| `CARGA_BAJA_FIBRA_RESIDUO` | Durante la carga, CHO bajos en fibra; **10–20 g/día de fibra** («criterio Nexo») | — | moderada |
| `PRE_FODMAP_24H` | Baja en FODMAP 1–3 días si hay historia digestiva **o calor ≥ 28 °C** | — | moderada |
| `CARGA_PESO_AGUA` | «Sube el peso ~1–2 kg» («criterio Nexo») | — | baja |
| `PRE_COMIDA_COMPOSICION` | Grasa ≤ 15 g y proteína ≤ 25 g en la comida previa («criterio Nexo») | — | alta |

### 1.3 Lo que dicen las fuentes que él mismo cita (sus fichas, cita corta)

| Ficha | Fuente | Dice |
|---|---|---|
| C02-032 | AND/DC/ACSM 2016 (Thomas et al.), tabla 1, p. 16 | Más de 90 min: «36-48 h of 10-12 g/kg BW per 24 h» |
| C02-031 | ídem | Menos de 90 min: 7–12 g/kg/24 h «as for daily fuel needs» (es el «repostaje general», **no** una carga) |
| C02-096 | ídem, resumen, p. 38 | Con entreno reducido y 7–12 g/kg, el glucógeno se **normaliza en ~24 h**; alargarlo a **48 h** logra la **supercompensación** |
| C03-032 / C03-033 | IAAF 2019 (Burke et al., *IJSNEM* 29:73–84, DOI 10.1123/ijsnem.2019-0065), tabla 3, p. 32 | 10–12 g/kg/día durante 36–48 h; en maratón, «especially with low residue diet» **[2.ª mano: ficha de Pablo; no leído por nosotros, brief §10.2]** |
| C08-019 | ISSN 2017, *nutrient timing* (Kerksick et al., DOI 10.1186/s12970-017-0189-4) | Reducir el volumen 3–4 días y tomar **8–10 g/kg/día durante 1–3 días** |
| C01-037 | ISSN 2018, revisión (Kerksick et al., DOI 10.1186/s12970-018-0242-y) | 2–3 días antes, recortar el entreno un 30–50 % y **añadir 200–300 g/día** |
| C17-023/024/025 | ISSN 2023, mujer (Sims et al., DOI 10.1080/15502783.2023.2204066) | Carga eficaz en fase folicular (8,4–9,0 g/kg); en lútea, sin cambio o +13 %; ≥ 8 g/kg cuesta con < 2.000 kcal/día. **No dice «2 días»** |
| C08-021 | ISSN 2017 | Las mujeres pueden necesitar **subir mucho la energía total** esos días |
| C17-026 | ISSN 2023, mujer | Comida con hidratos **3–4 h antes** del ejercicio de resistencia |

### 1.4 Dónde coinciden y dónde no (con la evidencia del brief)

| # | Punto | Pablo | Evidencia (brief y fuentes primarias) | Se sigue | Por qué |
|---|---|---|---|---|---|
| D1 | Umbral | ≥ 90 min, con el 90 dentro | AND/DC/ACSM 2016: «> 90 min» y «< 90 min»; DGE 2020: «more than 90 minutes»; Hawley 1997: sin beneficio en 60–90 min | **> 90** (como hoy) | Es el texto literal. El caso de 90 justos no lo decide ninguna fuente |
| D2 | Menos de 90 min | 1 día a **8 g/kg** (7–12) en las 24 h previas | Hawley 1997: sin beneficio de llenar más en 60–90 min. Sherman 1981 (20,9 km): llenar más no cambió el tiempo. La propia ficha C02-031: es comer «como un día de entreno» | **Evidencia: sin carga y sin cifra** | Su 7–12 es el «repostaje general» de la tabla de 2016, «como las necesidades diarias» de un deportista. Para un popular que entrena ~1 h al día (5–7 g/kg en esa misma tabla), sería casi una carga, sin beneficio demostrado |
| D3 | Más de 90 min: cuántas horas | «2 días» de calendario | AND/DC/ACSM 2016, IAAF 2019 y DGE 2020: **36–48 h**. Jones 2026 (metaanálisis): **36–48 h** por encima de 8 g/kg | **36–48 h** (coinciden en la banda) | Pero su motor cuenta días enteros: con salida a las 09:00, el desayuno del D-2 cae **49 h** antes; con salida a las 18:00, **58 h**, más las comidas del D0. Contar en **horas desde su salida** lo corrige |
| D4 | ¿Bastan 24 h para 90–180 min? (lo proponía el brief, §7.2) | No: siempre 2 días | Bussau 2002 y Fairchild 2002: 24 h bastan **en reposo o tras un esprint de vaciado**, n ≤ 8, entrenados. Jones 2026: en 24 h lo habitual es **~1,5×**, no el máximo. ACSM (C02-096): 24 h **normalizan**; la **supercompensación** pide 48 h, y es la que interesa por encima de 90 min | **Pablo y el consenso: nunca menos de 36 h** | Bajar a 24 h sería salir del consenso con dos ensayos pequeños en condiciones que no damos. La propuesta de 24 h del brief **se retira** |
| D5 | Dosis | 10–12 g/kg (objetivo 10) | Jones 2026 (metaanálisis): **> 8**; ISSN 2017 (su C08-019): **8–10**; Atkinson 2011: > 7; sociedades: 10–12. Fortis 2026: solo el **26 %** llegó a 8 g/kg | **8–10** (sin cambio) | El suelo del metaanálisis y de su propia ficha ISSN; el techo, el suelo de las sociedades. Su argumento para 10–12 («escala con el peso») no aplica en el servidor, que no tiene peso |
| D6 | Mujeres | Pide sexo y fase; 8–12 g/kg y 2 días en lútea | Sus fichas (C17-023…025) **no** dicen «2 días»: es inferencia suya. McLay 2007: 3 días a 8,4 g/kg compensan en las dos fases. Jones 2026: a 8–10 g/kg, sin diferencias entre fases. Tarnopolsky, C08-021 y Moore 2022: lo que falla es **no subir la energía** | **Regla neutra**; para todos, «suma, no cambies» | Preguntar el sexo o el ciclo es dato de salud y no cambiaría la cifra (brief §4). Ver la pregunta 1 de §8 |
| D7 | Desayuno: cuántos gramos y cuándo | «≈1 g/kg por hora de antelación», 3 h por defecto, grado **alta** | El texto de AND/DC/ACSM 2016 dice 1–4 g/kg, 1–4 h, **sin emparejar** gramos y horas (brief §5.1). DGE 2020: 2–3 h. ISSN 2023: mujeres, 3–4 h | **3 h por defecto** (coincide con Pablo) y gramos por margen (§3.2), como **PROPUESTA** | Las 3 h son el único punto que cumple a la vez la DGE (2–3 h) y la ISSN para mujeres (3–4 h) sin preguntar el sexo. Su «1 g/kg por hora» entra solo como **techo** de cada tramo, y como lectura de práctica, no como consenso |
| D8 | Fibra | Baja, con **10–20 g/día** | ACSM 2016, IAAF 2019 y Jones 2026: «low fibre/residue», **sin cifra**. Fortis 2026: fibra y molestias, r = 0,85 (n = 23) | **Poca fibra, sin cifra** | Su 10–20 g/día es «criterio Nexo» y él mismo lo manda a revisar a un dietista (`REVISAR_DIETISTA.md` n.º 14). Una cifra de fibra al día ya es pauta de nutrientes |
| D9 | FODMAP | Baja en FODMAP 1–3 días con historia digestiva o calor ≥ 28 °C | Lis 2018: menos síntomas diarios, **sin diferencia durante el ejercicio** (n = 11). Es una dieta clínica (brief madre §2.5) | **Fuera** | Dieta clínica; `frases-prohibidas.ts` ya veta «fodmap» |
| D10 | Peso ganado | «+1–2 kg» | Shiose 2016: +0,9 kg de agua con **12 g/kg durante 72 h**; Jones 2026 (ensayo): **nada detectable** en 48 h entrenando. El «1–2 kg» **no está medido** en ninguna fuente leída | **Sin cifra** (decisión del dueño) | Su cifra es «criterio Nexo». Y una cifra de kilos invita a pesarse (EIPD R-02) |
| D11 | Grasa y proteína del desayuno | Topes de 15 g y 25 g | ACSM 2016: «poca grasa, poca fibra, proteína baja o moderada», **sin gramos** | **Sin gramos** | Topes de macronutrientes por comida es dieta (VALIDACION-PLAN-COMIDAS §3) |

### 1.5 La decisión sobre la duración

1. **`T` ≤ 90 min → sin carga.** El D-1, «come como un día de entreno, con hidratos en cada comida». Sin cifra.
2. **`T` > 90 min → carga de 36 a 48 h**, el intervalo en que coinciden Pablo, AND/DC/ACSM 2016, IAAF 2019, DGE
   2020 y el metaanálisis de Jones 2026. Nunca menos de 36 h.
3. **Dentro de esa banda, la duración elige el punto:** **36 h** hasta 180 min; **48 h** por encima.
   - **Por qué más horas a más duración:** el beneficio de llenar el glucógeno aparece por encima de 90 min y
     crece con lo que se gasta (Hawley 1997; el modelo de Rapoport 2010, sin validar, ata el riesgo de vaciarse a
     la duración y al ritmo).
   - **Por qué no 48 h para todos:** en el medio maratón, 48 h a 8–10 g/kg es mucha comida, y comer tanto es justo
     lo que no se cumple (Fortis 2026: 26 %).
   - **El corte de 180 min es nuestro.** Ningún estudio gradúa las horas por duración por encima de 90 min. Por
     eso las dos cifras están **dentro** del consenso: el corte no saca a nadie de él.
4. **En horas desde su salida, no en días de calendario.** Así se corrige el desfase del motor de Pablo (D3).

---

## 2. (b) La banda, personalizada con sus respuestas

**Regla.** `nivel = alto` solo si se cumplen las dos:

- `hidratos_entreno_g_h` ∈ {`30_a_60`, `mas_de_60`}: ya toma hidratos en sus entrenos largos, es decir, tiene el
  estómago entrenado (brief madre §1.8; Miall 2018; Costa 2017);
- `experiencia` = `repite`: no es su primera vez en la distancia.

En cualquier otro caso (`nunca`, `hasta_30`, `primera_vez`, respuesta vacía, o informe sin respuestas), `nivel = base`.

| Nivel | Carga (g/kg/día, en el dispositivo) | Carga sin peso (servidor) | Desayuno |
|---|---|---|---|
| `base` | 8–9 | **420–550 g/día** | mitad baja del tramo de su margen |
| `alto` | 9–10 | **550–690 g/día** | mitad alta |

**Apoyo.** Muy bajo, y se dice:

- el ensayo de Jones 2026: a 10 g/kg/día solo sube la **sensación de plenitud**;
- la tolerancia a comer mucho hidrato **mejora con la práctica** (brief madre §1.8);
- la posición de 2016 pide afinar la carga «with further experimentation»;
- Fortis 2026: lo que hizo cumplir fue la **experiencia previa**.

El salto de las respuestas a la mitad de la banda es **nuestro**.

**Lo que no hace el nivel:** no es una valoración de la persona ni usa ningún dato de salud. Mueve el punto
**dentro** de la banda que aprobó el entrenador, con dos respuestas de **práctica de entreno** (`modelo.ts`: «no es
un síntoma»). Es el mismo tipo de ajuste por «nivel declarado» que ya tienen las tomas (VALIDACION-SALUD-CONSUMO §1.3).

**`volumen_semanal_h`** (lo proponía el brief, §7.2) **no entra**. El dueño nombró solo dos respuestas, y la
inferencia desde la tabla diaria de 2016 es aún más débil. Queda como opción apagada (`R3.nivel_exigir_volumen`).

**Para los gramos sin peso:** son los 410–690 g/día de hoy (`R3.g_por_comida` × 3 + tentempiés) partidos por la
mitad y redondeados. Con gramos absolutos, a 50 kg la banda queda alta por kilo y a 80 kg queda baja: para eso está
la calculadora del dispositivo (brief §4, «hueco honesto»).

---

## 3. Parámetros de doctrina (listos para `reglas.ts`)

Formato de `reglas.ts`: `p(valor, grado, fuente, { propuesta?, rango_editable? })`. Las fuentes citan la
**primaria**. Lo «sin cambio» ya existe. Lo «retirado» se deja solo para leer versiones anteriores, como `tabla`.
**Sube `REGLAS_VERSION`** (`pc-reglas-1.3` → `1.4`): cambian cifras del informe.

### 3.1 R3 · Carga

| Parámetro | Defecto | Rango editable | Grado | Fuente (primaria) | Estado |
|---|---|---|---|---|---|
| `R3.umbral_min` | 90 | 75–120 | moderada | AND/DC/ACSM 2016 tabla 1; DGE 2020; Hawley 1997 | sin cambio (+ rango) |
| `R3.horas` | 36–48 | — (traza) | moderada | AND/DC/ACSM 2016; IAAF 2019; DGE 2020; Jones 2026 (metaanálisis) | sin cambio |
| `R3.horas_por_duracion` | `{ corte_min: 180, hasta_corte_h: 36, desde_corte_h: 48 }` | horas 36–48 cada una · corte 150–240 | baja | Banda: las de `R3.horas`. Elegir dentro por `T`: **PROPUESTA** (Hawley 1997; Fortis 2026) | **nuevo** |
| `R3.banda_gkg_dia` | 8–10 | 7–12 | moderada | Jones 2026 (> 8); ISSN 2017 (8–10); AND/DC/ACSM 2016 (10–12) | sin cambio (+ rango) |
| `R3.nivel_gkg` | `{ base: 8–9, alto: 9–10 }` | cada extremo dentro de `banda_gkg_dia` | muy_baja | Mitades de la banda (PROPUESTA) | **nuevo** (solo dispositivo) |
| `R3.g_dia_por_nivel` | `{ base: 420–550, alto: 550–690 }` | 300–900 | muy_baja | 8–10 g/kg/día en gramos para 50–75 kg, sin pedir el peso (PROPUESTA) | **nuevo**; sustituye a `g_por_comida`, `tentempies` y `g_por_tentempie` (→ retirados) |
| `R3.nivel_modo` | `"por_respuestas"` | `por_respuestas` · `base` · `alto` | muy_baja | §2 (PROPUESTA) | **nuevo** |
| `R3.nivel_alto_si` | `{ hidratos_entreno_g_h: ["30_a_60","mas_de_60"], experiencia: ["repite"] }` | listas de esos vocabularios | muy_baja | Brief madre §1.8; Jones 2026 (ensayo); Fortis 2026 | **nuevo** |
| `R3.nivel_exigir_volumen` | `false` (si `true`, además `volumen_semanal_h` ≥ `3_a_6`) | sí / no | muy_baja | Tabla diaria de AND/DC/ACSM 2016 (inferencia) | **nuevo** |
| `R3.horario_comidas` | desayuno 08:00 · media_manana 11:00 · comida 14:00 · merienda 17:30 · cena 21:00 | cada una ±3 h | ausente | Costumbre española; no es evidencia | **nuevo** |
| `R3.reparto_pct` | desayuno 20 · media_manana 10 · comida 30 · merienda 15 · cena 25 | cada una 0–50; suman 100 | ausente | PROPUESTA | **nuevo** |
| `R3.tope_comida_g` | 250 | 150–300 | muy_baja | El tope que ya tenía `g_por_comida` (60–250) | **nuevo** (hereda) |
| `R3.tope_tentempie_g` | 100 | 50–150 | muy_baja | PROPUESTA (hoy, 80 por tentempié) | **nuevo** |
| `R3.adelantar_cena` | `{ si_salida_antes_de: "08:00", minutos: 60 }` | hora 06:00–10:00 · minutos 0–120 | ausente | PROPUESTA (dormir con la cena hecha) | **nuevo** |
| `R3.poca_fibra` | `"toda_la_carga"` | `toda_la_carga` · `d1_y_desayuno` · `solo_con_molestias` · `no` | baja | AND/DC/ACSM 2016 («low in fibre/residue»); IAAF 2019 («low residue»); Jones 2026; Fortis 2026; Rehrer 1992 | **nuevo** (decisión (d) del dueño) |
| `R3.raciones` | §6 (peso en crudo) | — | muy_baja | Composición: §6.1 | **cambia** |

### 3.2 R4 · Desayuno del día de la carrera

| Parámetro | Defecto | Rango editable | Grado | Fuente (primaria) | Estado |
|---|---|---|---|---|---|
| `R4.umbral_min` | 60 | 45–90 | moderada | AND/DC/ACSM 2016 tabla 1 («> 60 min») | **nuevo** |
| `R4.banda_gkg` | 1–4 | — (traza) | moderada | AND/DC/ACSM 2016 (verificada 2-dic); DGE 2020 | sin cambio |
| `R4.horas` | **1–4** (antes 2–3) | — (traza) | moderada | AND/DC/ACSM 2016: «1-4 h before exercise» | **cambia** |
| `R4.margen_ideal_h` | 3 | 2–4 | baja | Único punto común de DGE 2020 (2–3 h) e ISSN 2023 mujer (3–4 h); defecto de Pablo (`PRE_COMIDA`) | **nuevo** |
| `R4.hora_minima_desayuno` | 05:00 | 03:30–07:00 | ausente | PROPUESTA de practicidad | **nuevo** |
| `R4.duracion_desayuno_min` | 30 | 15–45 | ausente | PROPUESTA (la ventana que se pinta) | **nuevo** |
| `R4.g_por_margen` | margen ≥ 3 h: **100–150** · 2–3 h: **75–120** · 1–2 h: **40–75** · < 1 h: **30–60** | cada extremo 20–250 | muy_baja | 1–4 g/kg en gramos para 50–75 kg (cuenta nuestra); Sherman 1991 (1,1 g/kg 1 h antes, líquido); ISSN 2018 (~50 g 30–60 min antes) | **nuevo**; sustituye a `R4.g` (→ retirado) |
| `R4.gkg_por_margen` | ≥ 3 h: **2–3** · 2–3 h: **1,5–2** · 1–2 h: **1** (máx. 75 g) · < 1 h: **0,5–1** (máx. 60 g) | dentro de `banda_gkg`; topes 30–100 g | muy_baja | AND/DC/ACSM 2016 (banda). El techo de cada tramo es «1 g/kg por hora», **lectura de práctica** (Pablo `PRE_COMIDA`; no está en el texto de 2016) | **nuevo** (solo dispositivo) |
| `R4.liquido_si_margen_menor_h` | 2 | 1–3 | baja | Sherman 1991; AND/DC/ACSM 2016 (batidos con nervios u horario incierto) | **nuevo** |
| `R4.opcion_liquida` | `true` | sí / no | baja | AND/DC/ACSM 2016 (texto); Burke 2007 | **nuevo** |
| `R4.min_sin_comer_antes_de_nadar` | 30 | — | baja | Rehrer 1992 | sin cambio |

El **nivel** también parte el tramo del desayuno: `base`, la mitad baja; `alto`, la mitad alta. Ejemplo para
margen ≥ 3 h: 100–125 g o 125–150 g. Motivo: la tolerancia a comer antes de correr también se entrena (§2).

### 3.3 Constantes legales (no son parámetros del entrenador)

| Constante | Valor | Por qué |
|---|---|---|
| `REPARTO_SOLO_ADULTOS` | `true` | Con `tramo_edad = "14_a_17"` o sin constar adulto (`adulto !== true` en Nexo): ni reparto comida a comida ni calculadora; se quedan con las líneas generales de hoy en `base` (VALIDACION-PLAN-COMIDAS C10) |
| `PESO_DE_LA_CALCULADORA` | 35–150 kg | Sin cambio (VALIDACION-PESO §4.3) |

---

## 4. Qué entrada mueve qué cifra

| Entrada | De dónde | Qué mueve | ¿Salud? |
|---|---|---|---|
| Duración prevista `T` | `tiempo_objetivo_min`, o la típica de la distancia (como hoy) | Si hay carga (R3), sus horas (36 o 48) y si hay desayuno con cifra (R4, > 60 min) | No |
| `hora_salida` y su oleada | Catálogo de la carrera; si hay oleadas y no se sabe la suya, la **primera** | Qué comidas entran en la carga, la cena adelantada, la hora del desayuno y su tramo de gramos | No |
| Triatlón | Distancia o deporte | Desayuno acabado `min_sin_comer_antes_de_nadar` antes de **su** salida al agua | No |
| `hidratos_entreno_g_h` + `experiencia` | Formulario | `nivel` (`base` / `alto`) de la carga y del desayuno | No: práctica de entreno |
| `tramo_edad` / `adulto` | Formulario / Nexo | Menores: sin reparto ni calculadora | No (edad en tramo) |
| Peso | **Solo en su dispositivo** | g/kg exactos de cada fila (§5.4) | Sí: nunca sale del navegador |
| Sexo, ciclo, historial digestivo, alergias | **No se piden** | Nada | — |

---

## 5. El algoritmo (determinista, sin IA)

### 5.1 La ventana de la carga

1. Si `T` es nulo o `T ≤ R3.umbral_min`: sin carga. Se pinta la línea «sin carga» (§7.2) y se salta a 5.3.
2. `H` = `R3.horas_por_duracion` según `T` (36 o 48). `inicio = salida − H`.
3. **La comida previa** (R4) se coloca primero (5.3). `fin = hora del desayuno del D0 − 2 h`.
4. **Entran en la carga** las comidas de `R3.horario_comidas` del D-2, el D-1 **y del D0** cuya hora cae entre
   `inicio` (incluido) y `fin`. Las del D0 solo cuentan con salidas de tarde: con salida a las 17:00, el desayuno de
   las 08:00 y la media mañana de las 11:00 son carga y la comida de las 14:00 es la comida previa.
   - Si `salida < R3.adelantar_cena.si_salida_antes_de`, la cena del D-1 se adelanta `minutos`.
   - **Salidas de tarde (R4):** si la hora objetivo del desayuno (5.3) cae después de las 11:00, la comida previa se
     llama por la comida que toque («comida» o «merienda»), con los gramos de R4.
5. **Gramos de cada comida** = `R3.g_dia_por_nivel[nivel] × R3.reparto_pct[comida] / 100`, redondeados a 10 g.
   Topes: `R3.tope_comida_g` en desayuno, comida y cena; `R3.tope_tentempie_g` en media mañana y merienda.
   **Si el primer día queda partido, solo cuentan sus comidas: no se compensa.**
6. Todas las filas de la carga y el desayuno van con poca fibra (`R3.poca_fibra = "toda_la_carga"`): la
   **línea fija** de §7.3 lo dice una vez. No hace falta una columna que repita lo mismo en cada fila.

**Ejemplo de cifras por comida (sin peso).**

| Comida | `base` (420–550 g/día) | `alto` (550–690 g/día) |
|---|---|---|
| Desayuno (20 %) | 80–110 | 110–140 |
| Media mañana (10 %) | 40–60 | 60–70 |
| Comida (30 %) | 130–170 | 170–210 |
| Merienda (15 %) | 60–80 | 80–100 |
| Cena (25 %) | 110–140 | 140–170 |
| **El día entero** | **420–560** | **560–690** |

(La suma de los redondeos da 560 en vez de 550: se acepta; el tope de seguridad es el de cada comida.)

### 5.2 Tres casos resueltos

| Caso | `T` | Salida | Nivel | Horas | Comidas de la carga | Desayuno del D0 |
|---|---|---|---|---|---|---|
| Medio maratón | 1 h 50 | 09:00 | `base` (primera vez) | 36 → desde el D-2 a las 21:00 | **D-2:** cena · **D-1:** desayuno, media mañana, comida, merienda, cena | 06:00–06:30 (margen 3 h) · 100–125 g |
| Maratón | 3 h 40 | 08:30 | `alto` (30–60 g/h, repite) | 48 → desde el D-2 a las 08:30 | **D-2:** media mañana, comida, merienda, cena · **D-1:** las cinco | 05:30–06:00 (margen 3 h) · 125–150 g |
| Ironman, salida al agua de su oleada | 13 h | 07:00 | `base` (repite, pero «hasta_30») | 48 → desde el D-2 a las 07:00 | **D-2:** las cinco · **D-1:** las cinco, **cena a las 20:00** (salida antes de las 08:00) | Ideal 04:00 → **05:00** (hora mínima) · margen 2 h → tramo 2–3 h · 75–100 g · acabado **antes de las 06:30** (30 min antes del agua) |

### 5.3 El desayuno del D0

1. Si `T ≤ R4.umbral_min`: sin cifra, con la línea «lo de siempre, ligero, 2–3 h antes» (§7.4).
2. `hora = max(salida − R4.margen_ideal_h, R4.hora_minima_desayuno)`. La salida es **la de su oleada** (o la primera,
   si no se sabe). `margen = salida − hora`.
3. **Triatlón:** el desayuno acaba como tarde `salida − R4.min_sin_comer_antes_de_nadar`. Si
   `hora + R4.duracion_desayuno_min` se pasa de eso, `hora` se adelanta (sin bajar de la hora mínima). Si no cabe,
   tramo < 1 h en líquido.
4. Tramo de `R4.g_por_margen` según `margen` (≥ 3 · 2–3 · 1–2 · < 1 h) y mitad según `nivel`.
5. Si `margen < R4.liquido_si_margen_menor_h`: la fila lleva «mejor líquido o casi» y sus ejemplos son líquidos.
6. Siempre: la línea de nervios (`R4.opcion_liquida`).
7. Sin `hora_salida` (catálogo vacío): filas por día sin hora, y el desayuno «unas 3 h antes de tu salida».

### 5.4 La calculadora del dispositivo escala toda la tabla

`cargaConMiPeso` pasa de devolver dos rangos a devolver la **tabla entera**:

- cada fila de la carga = `peso × R3.nivel_gkg[nivel] × reparto_pct / 100`, con los mismos topes por comida y
  redondeada a 10 g;
- el desayuno = `peso × R4.gkg_por_margen[tramo]`, mitad según `nivel` y con el tope en gramos del tramo.

**Las raciones de ejemplo se recalculan con la misma regla de §6.2.** Todo **solo en memoria del navegador**: ni el
peso ni la tabla escalada vuelven al servidor, ni con «guardar» ni con el chat. La tabla escalada dividida entre la
banda **es el peso**: sería el diseño S1 rechazado (VALIDACION-PESO §3). Menores: no se ofrece.

---

## 6. Las raciones

### 6.1 La composición: provisional

Las cifras de abajo son las de **BEDCA** que recogió el brief (§7.5, consultadas el 2-12-2026), y sirven para
**diseñar**. **No se publican tal cual** sin una de estas dos cosas:

- la **autorización expresa de AESAN/BEDCA** para uso comercial: sus condiciones de uso la exigen para cualquier
  uso «que no sea personal, educacional o no comercial» de los datos en formato electrónico (VALIDACION-PLAN-COMIDAS
  §7, leídas hoy);
- o sustituir cada valor por el de **USDA FoodData Central** (dominio público), apuntando su identificador y la
  fecha.

En los dos casos, **«aprox.; manda la etiqueta»**. Es la pregunta 2 de §8.

**Avisos de BEDCA que siguen en pie:**

- «Arroz, hervido» (2661, 1991) y «Lenteja, hervida» (2200) traen valores **de producto seco**;
- no hay pasta blanca cocida.

Por eso el arroz y la pasta van **en crudo**, que además es como se pesan en casa. La patata va **cocida y sin
piel**: es la única entrada fiable de patata.

### 6.2 El catálogo de raciones (español, peso en crudo)

**Principales escalables:** se ajustan en pasos de 10 g hasta acercarse a la cifra de la fila, sin pasar del tope.

| Clave | Ración (como se dice) | Hidratos | Paso · tope | En |
|---|---|---|---|---|
| `arroz` | «{x} g de arroz blanco, pesado en crudo» | 0,86 g por g | 10 g · 150 g | comida, cena |
| `pasta` | «{x} g de pasta blanca, pesada en crudo» | 0,70 g por g | 10 g · 150 g | comida, cena |
| `patata` | «{x} g de patata cocida sin piel» | 0,156 g por g | 50 g · 400 g | comida, cena |
| `pan` | «{x} g de pan blanco (una rebanada de barra son unos 30 g)» | 0,47 g por g | 30 g · 120 g | todas |

**Fijas:**

| Clave | Ración | Hidratos | En |
|---|---|---|---|
| `tostadas` | 30 g de pan tostado blanco | 20 | desayuno |
| `cereales_arroz` | 40 g de cereales de arroz | 35 | desayuno |
| `platano` | un plátano mediano | 20 | desayuno, tentempié |
| `miel` | una cucharada de miel (20 g) | 15 | desayuno, tentempié |
| `mermelada` | una cucharada de mermelada (20 g) | 10 | desayuno, tentempié |
| `membrillo` | 30 g de membrillo | 20 | tentempié |
| `galletas` | 30 g de galletas tipo María (unas 5) | 20 | desayuno, tentempié |
| `bizcocho` | 60 g de bizcocho | 25 | desayuno, tentempié |
| `arroz_con_leche` | un arroz con leche (150 g) | 25 | comida, cena, tentempié |
| `zumo` | un vaso de zumo (250 ml) | 25 | todas |
| `isotonica` | medio litro de bebida isotónica | 40 | tentempié, desayuno líquido |
| `batido_cacao` | un batido de cacao (200 ml) | 20 | desayuno, tentempié, desayuno líquido |
| `leche` | un vaso de leche desnatada (250 ml) | 10 | desayuno |

**Para dejar para después de la carrera** (solo en la línea de fibra, sin cifras): legumbres, pan y pasta
integrales, avena, frutos secos, fruta desecada (dátiles, pasas) y fruta con piel.

**Cómo se arma cada ejemplo.** Dos plantillas por tipo de comida, fijas y en orden:

1. se ponen las fijas de la plantilla. El **primero** de la plantilla, si es escalable, es el principal; un escalable
   que no va primero entra en ración fija: pan 60 g, patata 300 g;
2. el principal escalable sube en su paso hasta que la suma cae **dentro del rango de la fila**, lo más cerca
   posible de su punto medio y sin pasar del tope (si no hay principal o llega al tope, se queda donde esté);
3. se pinta «≈ {g} g».

Así, con la misma entrada sale siempre el mismo ejemplo (es lo que se puede testear). Las plantillas:

| Comida | Ejemplo A | Ejemplo B |
|---|---|---|
| Desayuno | pan + miel + plátano + zumo | cereales de arroz + leche + galletas + zumo |
| Media mañana | plátano + membrillo | batido de cacao + galletas |
| Comida | pasta + pan + zumo | arroz + patata + pan |
| Merienda | pan + mermelada + zumo | bizcocho + batido de cacao + plátano |
| Cena | arroz + pan | pasta + arroz con leche |
| Desayuno D0 (≥ 2 h) | pan + miel + mermelada + plátano + zumo | tostadas + miel + plátano + batido de cacao + zumo |
| Desayuno D0 líquido (< 2 h) | isotónica + plátano | batido de cacao + zumo |

**Así quedan con la `base` del medio maratón** (cifras aprox.):

| Fila | Gramos | Ejemplo A | Ejemplo B |
|---|---|---|---|
| D-1 desayuno 08:00 | 80–110 | 60 g de pan blanco con una cucharada de miel, un plátano y un vaso de zumo (≈ 90) | 40 g de cereales de arroz con un vaso de leche desnatada, 30 g de galletas tipo María y un vaso de zumo (≈ 90) |
| D-1 comida 14:00 | 130–170 | 140 g de pasta blanca pesada en crudo, 60 g de pan y un vaso de zumo (≈ 150) | 90 g de arroz blanco en crudo, 300 g de patata cocida sin piel y 60 g de pan (≈ 150) |
| D-1 cena 21:00 | 110–140 | 110 g de arroz blanco en crudo y 60 g de pan (≈ 125) | 140 g de pasta blanca en crudo y un arroz con leche (≈ 125) |
| D0 desayuno 06:00 | 100–125 | 90 g de pan blanco con miel y mermelada, un plátano y un vaso de zumo (≈ 110) | 30 g de pan tostado con miel, un plátano, un batido de cacao y un vaso de zumo (≈ 100) |

Las raciones son **ejemplos intercambiables de la parte de hidratos**. No son platos completos ni menús
(VALIDACION-PLAN-COMIDAS C3).

---

## 7. La sección del informe y sus textos (voz de Borja, en primera persona)

Tabla densa, sin leyendas (norma del dueño). Solo las líneas que piden la doctrina o la ley. Las cifras las pinta el
código (`{…}` son marcadores); **la IA no redacta esta sección ni cambia sus cifras**.

### 7.1 Título y línea de decisión

- **Título:** «Tu carga de hidratos, comida a comida».
- **Con carga:** «Tu carrera dura unas {duracion}: carga hidratos las {horas} h antes de la salida, desde {la cena
  del viernes} a las {hora}.»
- **Nivel `base` con primera vez:** «Es tu primera vez en esta distancia: te dejo la parte baja. Ensaya un día así
  antes de una tirada larga.»
- **Nivel `base` sin hidratos en entrenos:** «Te dejo la parte baja: aún no tomas hidratos en tus entrenos largos.»
- **Nivel `alto`:** «Ya tomas hidratos en tus entrenos y repites distancia: te pongo la parte alta.»

### 7.2 Sin carga (T ≤ 90 min)

«Tu carrera dura menos de hora y media: no hace falta cargar. El día antes, come como un día de entreno, con
hidratos en cada comida, y en la cena no estrenes nada.»

### 7.3 La tabla y sus líneas fijas

**Columnas:** Día · Hora · Comida · Hidratos (g) · Por ejemplo. Dos ejemplos por fila, separados por «o».
**Debajo, en este orden** (todas obligatorias; las marcadas ⚖ las pide la validación legal):

1. ⚖ «Son ejemplos para llegar a los gramos: cámbialos por lo que te siente bien. Los gramos son aproximados; manda
   la etiqueta.»
2. ⚖ «**Suma, no cambies:** estos hidratos van además de lo que ya comes. El resto de cada comida, como siempre.»
3. «Estos días, lo blanco y refinado: arroz y pasta blancos, pan blanco, patata sin piel. Deja para después de la
   carrera las legumbres, lo integral, los frutos secos, la fruta desecada y la fruta con piel.»
4. «Si no llegas comiendo, bébelo: zumo, bebida isotónica o un batido.»
5. «Es normal que la báscula suba un poco estos días: es combustible con su agua, no grasa. No hace falta pesarse.»
6. «Nada nuevo: lo que comas estos días, pruébalo antes de una tirada larga.»
7. ⚖ «Es un reparto orientativo para una persona sana. Si tienes diabetes, una enfermedad digestiva o renal, una
   alergia o intolerancia a algún alimento, o un trastorno de la conducta alimentaria, no lo sigas sin hablarlo
   antes con tu médico o con un dietista-nutricionista.»

### 7.4 El desayuno del día de la carrera (última fila de la tabla, D0)

- **Con cifra:** «Desayuna a las {hora}, {margen} antes de tu salida: unos {g} g de hidratos, con poca grasa y poca
  fibra.»
- **Margen < 2 h:** «Queda poco margen: mejor líquido o casi.»
- **Hora mínima aplicada:** «No te pongo el despertador antes de las {hora_minima}: por eso el desayuno es más
  pequeño.»
- **Siempre:** «Si los nervios no te dejan comer, tómatelo en batido o zumo.»
- **Triatlón:** «Nada sólido desde las {hora}: media hora antes de tu salida al agua.»
- **T ≤ 60 min:** «Desayuna lo de siempre, ligero, 2 o 3 horas antes.»
- **Oleada desconocida:** «Cuento con la primera oleada; si la tuya es más tarde, retrásalo lo mismo.»

### 7.5 Menores (14–17 o sin constar adulto)

Sin tabla. Se quedan las líneas generales de hoy en `base`, más la 7 de §7.3.

### 7.6 Palabras

- **Sí:** «carga de hidratos», «reparto orientativo», «ejemplos», «gramos de hidratos», «comida a comida».
- **Nunca:** «plan nutricional», «dieta», «menú», «pauta dietética», «nutricionista» (salvo en la línea 7),
  «personalizado/a» junto a dieta o nutrición, «come menos» o «comer menos» (lo caza `perder_peso` en
  `frases-prohibidas.ts`), kcal, proteína o grasa en gramos, «previene» o «evita problemas».

---

## 8. Lo que necesita al dueño o al entrenador

1. **36 h o 48 h para 90–180 min.** Lo decidido es 36 h, dentro del consenso. Ir a **48 h para todos** (lo que hace
   Pablo) cubre mejor a una mujer en fase lútea sin preguntárselo, pero cuesta más comida al medio maratón. Las dos
   opciones están dentro de la evidencia: lo elige el entrenador con `R3.horas_por_duracion`.
2. **Composición de las raciones:** pedir la autorización a AESAN/BEDCA (`bedca.adm@gmail.com`, el contacto de sus
   condiciones; gratis) **o** aceptar valores de USDA FoodData Central. Sin una de las dos, no se publican las cifras
   de §6.
3. **Horario y reparto por defecto** (`R3.horario_comidas`, `R3.reparto_pct`) y la **hora mínima** del desayuno
   (05:00; en Ironman muchos desayunan antes): son costumbre, no evidencia. Que el entrenador los fije.
4. **Menores sin reparto comida a comida:** es la opción conservadora de la validación. Se confirma o no.

## 9. Lo que queda fuera (y por qué)

- **Fase de vaciado**, dieta de grasa o ayuno antes de cargar: nunca (Sherman 1981; `CARGA_NO_GRASA_NI_AYUNO` de Pablo
  coincide).
- **FODMAP**, gramos de fibra, topes de grasa o proteína y kcal: dieta (§1.4, D8, D9 y D11).
- **Cifra de kilos ganados:** no está medida (D10).
- **Cafeína por kilo:** sigue en R11 (hasta 200 mg), sin peso.
- **Sexo, ciclo, anticonceptivos, historial digestivo, alergias:** no se piden. Con la línea 7 basta.
- **Reglas de Pablo como autoridad:** no entran. Lo que coincide entra por su fuente primaria.
