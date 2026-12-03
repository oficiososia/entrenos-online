# Carga de hidratos personalizada — brief de evidencia y propuesta

**Fecha:** 2026-12-02 · **Para:** la sección «Carga y comida previa» del informe de Preparar carrera
(`lib/preparacion-carrera/reglas.ts`, R3 y R4). **Público:** populares de 10 km a maratón y
triatletas de sprint a Ironman.
**Se apoya en:** [`preparar-carrera-evidencia.md`](preparar-carrera-evidencia.md) §2, §9 (R3, R4) y §11
(las referencias nuevas de este brief van de la **88** a la **108**) y en
[`../legal/preparar-carrera/VALIDACION-PESO.md`](../legal/preparar-carrera/VALIDACION-PESO.md), que manda
sobre todo lo que toque el peso.
**No toca código.** Las decisiones de doctrina se **trasladan** al dueño y al entrenador (§8).

Etiquetas y escala de certeza: las del brief madre (§0.1 y §0.2). **DOCTRINA** = lo dice una fuente
verificada · **PROPUESTA** = lo sugiere este documento, «a calibrar» · **RECOMENDACIÓN DE
ENTRENADOR** = cifra de práctica sin medir. **«Cuenta nuestra»** = aritmética hecha aquí sobre una
cifra citada.

---

## 0. Qué se buscó y qué se leyó

**PubMed (E-utilities)** para verificar autor, año, revista, páginas y DOI de cada cita y leer los
resúmenes; **Europe PMC** para los textos completos abiertos; **BEDCA** (su servicio de consultas,
`procquery.php`) para la composición de los alimentos.

Términos (en inglés): *carbohydrate loading glycogen meta-analysis; carbohydrate loading 24 h / 1 day
protocol; carbohydrate loading women menstrual cycle; glycogen water body mass carbohydrate loading;
pre-exercise carbohydrate meal timing; pre-exercise carbohydrate 1 h / 4 h; carbohydrate loading
recreational runners triathletes intake practices; low fibre carbohydrate loading gastrointestinal.*

| Leído en texto completo | Solo el resumen de PubMed |
|---|---|
| Posición conjunta AND/DC/ACSM 2016 (Thomas et al., ref. 3), en la **reimpresión de Dietitians of Canada** (PDF de 48 páginas, permiso de reimpresión íntegra): su tabla de hidratos y el apartado *Achieving Adequate Muscle Glycogen Stores* | Sherman 1981, Bussau 2002, Fairchild 2002, McLay 2007, Walker 2000, Williams 1992, Shiose 2016, Kojima 2025, Fernández-Elías 2015, Kreitzman 1992, Sherman 1989, Sherman 1991, Jeukendrup y Killer 2010, Rothschild 2020, Moore 2022, Wismann 2006, Burke 2007, Chen 2025, Jones 2026 (ensayo) |
| Jones et al. 2026, **revisión sistemática y metaanálisis** (PMC13633599) | Olsson y Saltin 1970 y Karlsson y Saltin 1971: **sin resumen en PubMed; no se usan sus cifras** |
| Fortis et al. 2026, Ironman femenino (PMC13256053) | |
| Rapoport 2010, modelo del maratón (PMC2958805) | |
| BEDCA: valores por 100 g de 28 alimentos, consultados el 2-12-2026 | |

**Hallazgo lateral que cierra dos avisos del brief madre.** La tabla de la posición de 2016, leída
ahora, dice literalmente: comida previa **«1-4 g/kg consumed 1-4 h before exercise»** para ejercicio
de más de 60 min, y en carrera **«< 45 min: Not needed»**. Con eso quedan verificados el «1–4 g/kg,
1–4 h» que el §2.4 del brief madre marcaba como «no se pudo verificar» y el corte de 45 min de
`R1.corte_nada_min` («ACSM 2016, no verificada en primaria»).

**Ninguna cifra está reconstruida de memoria.** Lo que solo sale de un resumen, se dice.

---

## 1. ¿Cargar o no? Según la DURACIÓN

### 1.1 Lo que dice la doctrina

- **Posición AND/DC/ACSM 2016** (tabla 1, texto completo):
  - *General fuelling up*, «preparation for events **< 90 min** exercise»: **7–12 g/kg cada 24 h,
    «as for daily fuel needs»**. No hay carga: es la comida de un día normal de entreno.
  - *Carbohydrate loading*, «preparation for events **> 90 min** of sustained/intermittent exercise»:
    **«36-48 h of 10-12 g/kg BW per 24 h»**.
  - En el texto: el glucógeno se **normaliza con 24 h** de entreno reducido y comida suficiente; las
    pruebas de más de 90 min pueden beneficiarse de llenarlo más, cosa que en entrenados se consigue
    alargando la dieta rica en hidratos y afinando el entreno **durante 48 h**.
- **DGE 2020** y **Hawley 1997** (ya en el brief madre §2.1): >90 min; sin beneficio en 60–90 min.

### 1.2 Lo medido en carrera a pie

| Estudio | Diseño | Hallazgo | Para nosotros |
|---|---|---|---|
| **Sherman 1981** (ref. 88) | Tres pautas de 6 días; biopsias; carrera de **20,9 km** | El glucógeno sube a 207, 203 y 159 mmol/kg; se gasta más si hay más, pero **el tiempo en 20,9 km no cambia**. Conclusión de los autores: «no benefit … during a 20.9-km run» | Distancias de ~1 h a 1 h 30: **no cargar**. Y no hace falta la fase de dieta baja en hidratos: sin ella (B) se llena igual que con ella (A) |
| **Williams 1992** (ref. 95) | n = 18 (12 h, 6 m), 30 km en cinta; un grupo añade hidratos en **gramos absolutos** (566 g/día 3 días, 452 g/día 4 días) frente a otro con la misma energía en grasa y proteína | Sin diferencia global entre grupos; el grupo con hidratos corre **más rápido los últimos 5 km**, y sus **6 hombres** bajan de 131,0 a 127,4 min | Efecto en la parte final de una prueba de ~2 h. **Las mujeres, sin efecto separado** (resumen truncado) |
| **Atkinson 2011** (ref. 26) | n = 257, maratón de Londres, observacional | Hidratos **el día anterior** >7 g/kg: más rápidos y mantuvieron más el ritmo | Asociación; no prueba causa |

**Certeza: MODERADA** para «por debajo de ~90 min no hace falta cargar»; **BAJA** para el tamaño del
efecto en un popular por encima de 90 min.

### 1.3 Lo que NO sirve para personalizar: el modelo de Rapoport

Rapoport 2010 (ref. 106, texto completo) modela que quedarse sin glucógeno en el maratón depende del
**ritmo relativo al VO₂máx**, de la masa muscular de las piernas y de la carga previa. Es un **modelo**
sin validación prospectiva y pide un VO₂máx que no tenemos. **Certeza: MUY BAJA** como base de una
regla. Sirve solo como idea: el corte por **duración prevista** es la aproximación que sí podemos usar.

---

## 2. ¿Cuánto y cuántas horas?

### 2.1 La dosis

| Fuente | Dosis | Horas | Nivel |
|---|---|---|---|
| AND/DC/ACSM 2016 | **10–12 g/kg/24 h** | **36–48 h** | Posición de tres sociedades (texto completo) |
| **Jones 2026, metaanálisis** (ref. 90) | **> 8 g/kg/día** | **36–48 h**; 24–36 h si antes hay ejercicio que vacíe y los hidratos son de índice glucémico alto | 63 ensayos (n = 641) en la síntesis, 18 en el metaanálisis |
| Jones 2026, ensayo (ref. 25) | 6 vs 8 vs **10** g/kg/día | 48 h, **entrenando** | n = 11 (3 mujeres); **10 > 8 ≈ 6** |
| DGE 2020 (ref. 22) | 10–12 g/kg/día | 36–48 h | Posición de sociedad |

Lo esencial del **metaanálisis de Jones 2026** (texto completo):

- Pasar de < 6,5 a > 6,5 g/kg/día sube el glucógeno **+191,9 mmol/kg de músculo seco (IC 95 %
  142,8–241,1)**, con **heterogeneidad enorme (I² = 94 %)**.
- Relación **lineal**: a más hidrato, más glucógeno, en recreativos (r² = 0,33) y en entrenados
  (r² = 0,49) — y **casi igual en gramos absolutos al día** (r² = 0,29 y 0,46). Es una regresión
  entre estudios (ecológica), no dentro de cada persona. **Cuenta nuestra:** expresarlo por kilo explica
  algo más, pero no mucho más, que dar gramos absolutos. Eso **defiende el diseño actual** (gramos sin
  peso en el servidor, g/kg exacto en el dispositivo).
- «In most cases ~1.5-fold enhancement of stores occurs within 24 h»; por eso proponen **36–48 h por
  encima de 8 g/kg** como recomendación práctica.
- Recomiendan **poca fibra e índice glucémico alto** para tolerar la cantidad.
- **Solo 74 mujeres** en todos los ensayos (12 %).

**Certeza: MODERADA** para «> 8 g/kg durante 36–48 h llena el glucógeno» (muchos ensayos en la misma
dirección, pero heterogéneos y casi todo hombres). Nuestro parámetro `R3.banda_gkg_dia` = **8–10** cae
dentro: el suelo es el del metaanálisis y el techo, el suelo de las sociedades.

### 2.2 ¿Bastan 24 horas?

| Estudio | Pauta | Resultado | n |
|---|---|---|---|
| **Bussau 2002** (ref. 24) | 10 g/kg/día de índice glucémico alto, **en reposo** | 95 → **180 mmol/kg** (músculo húmedo) en **1 día**; igual a los 3 días | 8 hombres entrenados |
| **Fairchild 2002** (ref. 89) | 150 s a 130 % del VO₂pico + 30 s a tope, luego 24 h a 10,3 g/kg | 109 → **198 mmol/kg** en 24 h | 7 entrenados |
| Jones 2026 (metaanálisis) | — | Supercompensar en 24 h es posible **si todo es óptimo**; lo habitual en 24 h es ~1,5 veces | — |

**Certeza: BAJA** para que 24 h basten a un popular: los dos ensayos son de n ≤ 8, en entrenados, en
reposo total o con un esprint de vaciado que **no** proponemos.

### 2.3 La carga «clásica» de 3 días con vaciado

No hace falta. Sherman 1981: la pauta sin dieta baja (3 días al 50 % y 3 al 70 % de hidratos) llena
igual (203 frente a 207 mmol/kg) que la que empieza con 3 días al 15 % (las tres pautas llevaban la
misma semana de entreno decreciente). La posición de 2016 describe la carga moderna de **36–48
h**. **Certeza: MODERADA.** La fase de vaciado **nunca** entra en el informe.

---

## 3. El peso: qué lo necesita de verdad y qué no

### 3.1 Lo que necesita el peso

Solo la **cifra exacta en g/kg** de la carga (R3) y de la comida previa (R4). Las guías van en g/kg porque
el glucógeno que cabe crece con la masa muscular. Fairchild 2002 la dio por **kilo de masa magra** (12
g/kg MLG = 10,3 g/kg de peso), y James 2001 también (ref. 29).

### 3.2 Lo que NO lo necesita (y ya tenemos, sin ser dato de salud)

| Entrada que ya existe | Qué puede decidir | Apoyo | Grado |
|---|---|---|---|
| **Duración prevista** (`tiempo_objetivo_min` o la típica de la distancia) | Si hay carga; y cuántas horas | §1–§2 | MODERADA (si hay); BAJA (horas) |
| **Hora de salida** (y su oleada) | Qué comidas caen dentro de la ventana; a qué hora y cuánto el desayuno | §5 | MODERADA (ventana); PROPUESTA (reparto) |
| **Deporte** (triatlón) | Nada sólido los 30 min antes de nadar | Rehrer 1992 | BAJA |
| **`hidratos_entreno_g_h`** (lo que toma en entrenos largos) | Cuánto de la banda pedir (parte baja o alta) y cuánto en líquido | Jones 2026 (ensayo): a 10 g/kg solo sube la **sensación de plenitud**; la tolerancia mejora con práctica (brief madre §1.8) | MUY BAJA (el salto de la respuesta al tramo es nuestro) |
| **`volumen_semanal_h`** | Lo mismo: quien entrena poco come poco hidrato a diario y le cuesta más llegar | Tabla de 2016: necesidades **diarias** de 5–7 g/kg (~1 h/día) a 6–10 (1–3 h/día) | MUY BAJA (inferencia) |
| **`experiencia`** (primera vez / repite) | Primera vez: parte baja, y ensayarlo antes de una tirada larga | La posición de 2016 pide afinarlo «with further experimentation» | MUY BAJA |
| **`objetivo`** (terminar / mejorar / competir) | **Nada.** No hay estudio que module la carga por objetivo | — | AUSENTE |

### 3.3 La pregunta que no hay que hacer: el sexo

Ni se pide (`modelo.ts`, REGISTRO §2.1) ni hace falta. Ver §4.

---

## 4. Mujeres: la recomendación neutra se sostiene, con una condición

| Estudio | n y diseño | Hallazgo |
|---|---|---|
| Tarnopolsky 1995 / 2001 (refs. 27, 28) | Hombres y mujeres | Subir el **porcentaje** de hidrato sin subir la energía **no** llenó el glucógeno de ellas; **con energía extra (~+34 %), sí** |
| James 2001 (ref. 29) | Misma dosis por kilo de **masa magra**, 3 días | **Sin diferencia entre sexos** |
| **Walker 2000** (ref. 92) | 6 mujeres, fase **lútea**, 78 % frente a 48 % de hidrato | Glucógeno **+13 %** y **115:31 frente a 106:35 min** hasta el agotamiento; los autores: subida **menor** que la descrita en hombres |
| **McLay 2007** (ref. 91) | 9 mujeres, 3 días a **8,4** frente a 5,2 g/kg con la misma energía; fases folicular media y lútea media | Contrarreloj de 16 km igual (26,10 frente a 26,16 min); glucógeno más bajo en la **folicular con dieta normal**, y **la carga lo compensa** |
| **Jones 2026** (metaanálisis) | 74 mujeres en total | A igual hidrato, **la misma capacidad**; «CHO guidelines are applicable to both sexes»; la fase del ciclo, **sin concluir**, y a 8–10 g/kg sin diferencias entre fases; además, la fecha de la carrera no se elige |
| **Moore 2022** (ref. 94), revisión | — | Es **prematuro** dar guías de hidrato distintas por sexo **«provided energy needs are met»** |
| Wismann 2006 (ref. 93), revisión narrativa | — | Plantea que el estradiol cambia el uso de hidratos; **sin datos nuevos**: certeza mínima |

**Conclusión.** Una recomendación **neutra en g/kg** es defendible (**certeza BAJA–MODERADA**: pocas
mujeres, pero ninguna fuente pide otra cifra). La condición la ponen todas: **la carga funciona si sube
lo que se come**, no si se cambia comida por hidrato con la misma energía (Tarnopolsky). Eso se dice
**a todo el mundo**, sin nombrar el sexo, y enlaza con la bandera REDs del brief madre §5.3.

**Lo que no se hace:** preguntar el sexo, la fase del ciclo o los anticonceptivos (dato de salud, y la
evidencia no cambiaría la cifra). **Hueco honesto:** con gramos absolutos sin peso, a una persona de 50
kg la banda del servidor le queda en la parte alta por kilo; para eso existe la calculadora del
dispositivo (§7).

---

## 5. La comida previa

### 5.1 Cuánto y cuándo

- **DOCTRINA, verificada ahora:** **1–4 g/kg, 1–4 h antes**, para más de 60 min (AND/DC/ACSM 2016). La
  DGE 2020 dice **2–3 h** (brief madre §2.4). Es el valor actual de `R4.horas`.
- La posición de 2016 pide **poca grasa, poca fibra y proteína baja o moderada**, para que el
  estómago se vacíe y haya menos molestias.
- **Sherman 1989** (ref. 101): **312 g** 4 h antes, **+15 %** de rendimiento frente a placebo; 45 y
  156 g, sin cambio. Bici, laboratorio. **n no consta en el resumen.**
- **Sherman 1991** (ref. 100): **1,1 o 2,2 g/kg en líquido 1 h antes** mejoraron la contrarreloj
  aunque la glucosa bajara al principio.
- **Jeukendrup y Killer 2010** (ref. 102), revisión sin metaanálisis: comer en los **30–60 min**
  previos casi nunca empeora el rendimiento; algunos notan síntomas de «bajón» sin glucosa baja: hay que
  probarlo antes.
- **Rothschild 2020** (ref. 103), revisión: el hidrato previo mejora el rendimiento en el ejercicio
  **largo, no en el corto**.

**Certeza: MODERADA** para la banda 1–4 g/kg y 1–4 h; **BAJA** para cómo emparejar gramos y horas.
**Ojo:** «1 g/kg por cada hora que falta» (1 g/kg a 1 h, 4 g/kg a 4 h) **no está en el texto** de la
posición de 2016; es una lectura de práctica. Si se usa, es **PROPUESTA**.

### 5.2 La hora de salida manda

Una salida a las 07:00 con 3 h de margen obliga a desayunar a las 04:00. La posición de 2016 dice que
el momento, la cantidad y la comida se ajusten a la persona y a su experiencia; Sherman 1991 muestra que
**1 h antes** también sirve si es **líquido**. De ahí la propuesta del §7.4: **la ventana se elige con la
hora de salida**, con una hora mínima razonable para desayunar (parámetro), y, si no cabe, desayuno
**pequeño y líquido** más cerca de la salida.

### 5.3 Nervios

**DOCTRINA (posición de 2016):** «Liquid meal supplements are useful for athletes who suffer from
pre-event nerves or an uncertain pre-event timetable». Burke 2007 (ref. 107) cita los batidos tipo
comida líquida para cuando la comida normal no es práctica. **Certeza: BAJA** (opinión de expertos dentro
de una posición, sin ensayo propio). Encaja con las **oleadas**: una hora de salida incierta es
exactamente su caso. Fortis 2026 recoge la **ansiedad** previa como barrera para cumplir la pauta.

### 5.4 Triatlón

Nada sólido en los **30 min** antes de nadar (Rehrer 1992, ya en R4). **Certeza: BAJA.**

---

## 6. Fibra, estómago, líquidos, peso y lo que de verdad se cumple

### 6.1 Poca fibra en la carga

| Fuente | Qué dice |
|---|---|
| AND/DC/ACSM 2016, tabla 1 (texto completo) | En la carga, alimentos **«low in fibre/residue and easily consumed»** para llegar a la cifra, para el confort intestinal o para un **«lighter racing weight»** |
| Jones 2026 (metaanálisis) | **Poca fibra e índice glucémico alto** para tolerar cantidades muy altas |
| **Fortis 2026** (ref. 104), n = 23 triatletas en el Mundial Ironman, observacional | **Fibra previa y gravedad de molestias: r = 0,85**; y propone desayuno de pan blanco con miel o mermelada, comidas de arroz y pasta blancos, patata **sin piel** y zumo |
| Rehrer 1992 (ref. 16) | Todos los que tuvieron calambres intestinales en medio Ironman habían comido fibra en la comida previa |
| Foo 2022 (ref. 31) | 4 días con menos de 10 g/día de fibra: **−0,4 a −0,6 kg**; no deportistas |

**Certeza: BAJA** (observacional o indirecta) pero **convergente**, y el coste es casi nulo: escoger lo
blanco y refinado **dos días**. Es **elegir alimentos**, no una dieta clínica: la baja en FODMAP sigue
**fuera** (brief madre §2.5).

**PROPUESTA:** pasar de «poca fibra solo si tiene historia de molestias» (brief madre R4,
`R4.baja_fibra_dia_previo`) a **«poca fibra para todos en el D-1 y el desayuno»**.

### 6.2 Hidrato líquido para llegar

La tabla de 2016 recoge **«carbohydrate rich foods and drink»** y alimentos **«easily consumed»**;
Burke 2007, los batidos. Williams 1992 llegó a 566 g/día **con dulces**. **Certeza: BAJA**, de práctica,
pero útil: zumo, bebida isotónica, batido de cacao o arroz con leche suman hidrato sin llenar.

### 6.3 «Voy a pesar más»: qué decir

| Fuente | Medido |
|---|---|
| **Fernández-Elías 2015** (ref. 98) | n = 9, biopsia: **≥ 3 g de agua por gramo** de glucógeno (1:3; hasta 1:17 si se bebe mucho) |
| **Kreitzman 1992** (ref. 99) | El glucógeno se guarda con **tres o cuatro partes de agua** |
| **Shiose 2016** (ref. 96) | n = 8, **12 g/kg durante 72 h** tras vaciar: agua corporal total de **39,3 a 40,2 kg** (+0,9 kg) |
| **Kojima 2025** (ref. 97) | n = 11, 10 g/kg durante 72 h sin ejercicio: **suben el peso**, la masa magra y el agua (cifra no en el resumen) |
| **Jones 2026** (ensayo, ref. 25) | n = 11, 48 h a 6, 8 o 10 g/kg **entrenando**: **sin efecto detectable en el peso** (p = 0,70) |

**Conclusión.** El mecanismo es **sólido** (agua con el glucógeno). La cantidad depende de la pauta: con
72 h y dosis muy altas se ve en torno a **1 kg de agua**; con 48 h y entrenando, ni se detecta.
El «1–2 kg» que circula **no se ha encontrado medido** en estas fuentes. **Certeza: BAJA** para la cifra.
**Qué decir (PROPUESTA):** «Es normal que la báscula suba un poco estos días: es glucógeno con su agua,
combustible para la carrera, no grasa. No hace falta pesarse». Sin cifra de kilos, y sin animar a
pesarse (EIPD R-02; VALIDACION-PESO §4.4: nada de peso objetivo).

### 6.4 La pauta que no se cumple

- **Fortis 2026:** solo el **26 %** (6 de 23) llegó a 8–12 g/kg; media **6,4 ± 2,1 g/kg**. Comer más
  hidrato **se asoció con terminar antes (r = −0,50)**. Lo que hizo cumplir fue **la planificación, el
  control de la logística del viaje y la experiencia previa**; lo que lo impidió, el viaje, los compromisos
  sociales, la ansiedad y no encontrar la comida.
- **Chen 2025** (ref. 105), n = 5.668 maratonianos chinos: el **57,2 %** dice cargar (autodeclarado; no
  mide cuánto).
- **Atkinson 2011:** el día anterior, **> 7 g/kg** separó a los más rápidos.

**Certeza: BAJA** (observacional). Pero apunta a una cosa: **saber la cifra no basta**. Un **reparto
por comidas con su hora** y raciones de la cocina de casa ataca lo que Fortis vio fallar. **No hay
ensayo** que pruebe que un plan comida a comida sube el cumplimiento: es **PROPUESTA** con apoyo
cualitativo.

---

## 7. Propuesta para el producto

> Todo lo de esta sección es **PROPUESTA** salvo donde dice DOCTRINA. Los números son parámetros del
> entrenador, configurables, con su rango (norma del proyecto). Ninguno sale de una IA.

### 7.1 Qué entrada mueve qué número

| Entrada (no es salud) | Mueve | Regla |
|---|---|---|
| Duración prevista `T` | ¿Hay carga?; las horas | R3: `T ≤ R3.umbral_min` → sin carga: «come como un día normal de entreno, rico en hidratos». `T > umbral` → carga de `R3.horas_por_duracion` |
| `hora_salida` (+ oleada) | Qué comidas entran; la ventana del desayuno y sus gramos | §7.3 y §7.4 |
| Triatlón | Corte de 30 min antes de nadar | `R4.min_sin_comer_antes_de_nadar` (ya existe) |
| `hidratos_entreno_g_h`, `volumen_semanal_h`, `experiencia` | **Nivel** dentro de la banda: `base` o `alto` | §7.2 |
| Peso (**solo en el dispositivo**) | g/kg exacto de cada línea del reparto | §7.6 |

### 7.2 Parámetros nuevos o cambiados

| Parámetro | Defecto | Rango editable | Grado | Fuente |
|---|---|---|---|---|
| `R3.umbral_min` | 90 (sin cambio) | 75–120 | MODERADA | AND/DC/ACSM 2016; Hawley 1997; Sherman 1981 |
| `R3.horas_por_duracion` (**nuevo**) | `T` 90–180 min → **24–36 h**; `T` > 180 → **36–48 h** | cada tramo 24–48 | BAJA | Jones 2026 (metaanálisis: 36–48 h, ~1,5× en 24 h); Bussau 2002; AND/DC/ACSM 2016. **El corte a los 180 min es nuestro** |
| `R3.banda_gkg_dia` | 8–10 (sin cambio) | 7–12 | MODERADA | Jones 2026 (> 8); AND/DC/ACSM 2016 (10–12); Atkinson (> 7) |
| `R3.nivel` (**nuevo**) | `base` = la mitad baja de los gramos; `alto` = la mitad alta. **`alto` solo si** `hidratos_entreno_g_h` ∈ {30_a_60, mas_de_60} **y** `volumen_semanal_h` ≥ 3_a_6 **y** `experiencia` = repite | el entrenador lo fija o lo apaga | MUY BAJA | Inferencia: tabla diaria de 2016; Jones 2026 (ensayo: plenitud); brief madre §1.8 |
| `R3.horario_comidas` (**nuevo**) | desayuno 08:00 · media mañana 11:00 · comida 14:00 · merienda 17:30 · cena 21:00 | cada una ±3 h | AUSENTE | Costumbre española; no es evidencia |
| `R3.reparto` (**nuevo**) | desayuno 20 % · comida 30 % · cena 25 % · media mañana + merienda 25 % | cada una 0–50 %, suman 100 | AUSENTE | Propuesta de reparto |
| `R3.poca_fibra` (cambia el alcance de `R4.baja_fibra_dia_previo`) | **para todos** en el D-1 y el desayuno | sí / solo con molestias / no | BAJA | AND/DC/ACSM 2016; Jones 2026; Fortis 2026; Rehrer 1992 |
| `R4.horas` | 2–3 (sin cambio) | **1–4** | MODERADA | DGE 2020; AND/DC/ACSM 2016 (1–4, ahora verificado) |
| `R4.hora_minima_desayuno` (**nuevo**) | 05:00 | 03:30–07:00 | AUSENTE | Propuesta de practicidad |
| `R4.g_por_margen` (**nuevo**, sin peso) | 3–4 h → **100–150 g** · 2–3 h → **75–120 g** · 1–2 h → **40–75 g, líquido o casi** | cada tramo 30–250 | MUY BAJA | Banda 1–4 g/kg leída en gramos para 50–75 kg (cuenta nuestra, como hoy); Sherman 1991 (1 h, líquido) |
| `R4.opcion_liquida` (**nuevo**) | siempre visible: «si los nervios no te dejan comer, en batido» | sí / no | BAJA | AND/DC/ACSM 2016 (texto); Burke 2007 |

### 7.3 Algoritmo del reparto (determinista, sin IA)

1. `inicio = salida − R3.horas_por_duracion` (con `T`); `fin = salida − R4.horas.max`.
2. Las comidas de `R3.horario_comidas` del D-2 y del D-1 que caen entre `inicio` y `fin` forman el
   reparto. Con 36 h y salida a las 09:00, empieza en la **cena del D-2**; con 48 h, en la **comida
   del D-2**; con 24 h, en el **desayuno del D-1**.
3. Gramos del día = `R3.g_por_comida × 3 + tentempiés` (sin cambio), en su `R3.nivel`, repartidos con
   `R3.reparto`. Si el primer día queda partido, solo cuentan sus comidas (sin «compensar»).
4. Cada comida lleva **raciones de ejemplo** (§7.5) que suman su cifra, a 10 g.
5. **La cena del D-1** se marca «poca fibra, poca grasa, nada nuevo» y, si la salida es antes de las
   08:00, se adelanta a la hora de cena menos 1 h (PROPUESTA).

### 7.4 El desayuno de la carrera

1. Ventana ideal: `salida − R4.horas.max` a `salida − R4.horas.min`.
2. Si el principio de la ventana cae antes de `R4.hora_minima_desayuno`, la ventana empieza en esa hora;
   si así quedan menos de 2 h, se usa el tramo **1–2 h** de `R4.g_por_margen` y se recomienda
   **líquido** (batido, zumo, bebida con hidratos) más algo blando.
3. Triatlón: el desayuno acaba como tarde `R4.min_sin_comer_antes_de_nadar` antes de la salida de **su
   oleada**.
4. Siempre: la línea de nervios (`R4.opcion_liquida`).

### 7.5 Las raciones, con BEDCA

**Fuente:** BEDCA (Base de Datos Española de Composición de Alimentos; AESAN y Ministerio de Ciencia e
Innovación), consultada el **2-12-2026** (ref. 108). Valores **por 100 g de porción comestible**; entre
paréntesis, el identificador de BEDCA y la tabla de origen que cita. **Las raciones son cuenta nuestra.**

| Alimento (BEDCA) | Hidratos /100 g | Fibra /100 g | Ración propuesta | Hidratos de la ración |
|---|---|---|---|---|
| Arroz (2660, BEDCA2) — **en crudo** | 86 | 0,2 | 100 g en crudo | **≈ 85 g** |
| Pasta alimenticia, cruda (1117; CESNID 2004) | 70,9 | 5 | 100 g en crudo | **≈ 70 g** |
| Patata, hervida (2404, BEDCA2) | 15,6 | 1,8 | 300 g (dos medianas, sin piel) | **≈ 45 g** |
| Pan blanco, de barra (2160; CESNID 2004) | 47 | 3,5 | 60 g | **≈ 30 g** |
| Pan blanco, tostado (2165, BEDCA2) | 59,2 | 4,5 | 30 g | ≈ 18 g |
| Cereales de desayuno, solo arroz (1257; UCM, Ortega) | 86 | 1 | 40 g | ≈ 35 g |
| Plátano (2245, BEDCA2; comestible 66 %) | 20 | 3,4 | 100 g de pulpa (uno mediano) | ≈ 20 g |
| Miel (2643; CESNID 2004) | 76,8 | 0 | 20 g (una cucharada) | ≈ 15 g |
| Mermelada de fresa (2656; UCM) | 59,6 | 2,6 | 20 g | ≈ 12 g |
| Pasta de fruta (2240; UCM) | 62,2 | 3,2 | 30 g | ≈ 19 g |
| Galletas tipo María (2675; UCM) | 69 | 3,1 | 30 g | ≈ 21 g |
| Bizcocho (2664; CESNID 2004) | 39,6 | 0,8 | 60 g | ≈ 24 g |
| Arroz con leche (2479; UCM) | 16,4 | 0,1 | 150 g | ≈ 25 g |
| Zumo de naranja (2468; CESNID 2004) | 9 | 0,1 | 250 ml | **≈ 23 g** |
| Bebida isotónica (2430; UCM) | 7,9 | 0 | 500 ml | **≈ 40 g** |
| Batido de chocolate (2480; UCM) | 9,8 | 0,8 | 200 ml | ≈ 20 g |
| Leche de vaca desnatada (1316; UCM) | 4,9 | 0 | 250 ml | ≈ 12 g |
| *Para evitar en el D-1:* garbanzo hervido (2192) | 18,7 | **13,6** | — | — |
| *Ídem:* avena cruda (1010; USDA) | 66,3 | **10,6** | — | — |
| *Ídem:* dátil (2224) · uva pasa (2251) | 67 · 69,3 | **7,1 · 6,5** | — | — |

**Avisos de calidad de BEDCA (comprobado hoy):**

- **«Arroz, hervido» (2661 y 1991) y «Lenteja, hervida» (2200) traen valores de producto SECO** (agua
  4,1 % y 9,3 %; 85,3 y 54,8 g de hidrato). **No usarlos.** Por eso el arroz y la pasta van **en peso en
  crudo**, que además es como se cocina en casa.
- No hay pasta blanca **cocida** en BEDCA (solo integral hervida, 23,2 g, que viene de McCance).
- Moreiras et al. (*Tablas de composición de alimentos*, Pirámide) **no se consultó** (no está en línea);
  BEDCA recoge, entre otras, las tablas del CESNID, la UCM (Ortega et al.) y la UGR (Mataix et al.).

**Lo que cambia frente a las raciones de hoy (`R3.raciones`):**

| Hoy | Con BEDCA | Propuesta |
|---|---|---|
| «plato grande de pasta o arroz de unos 300 g ya cocidos»: 80 g | Sin dato fiable de cocido | «100 g de pasta en crudo» ≈ 70 g · «100 g de arroz en crudo» ≈ 85 g |
| «dos patatas medianas de unos 200 g cada una»: 70 g | 400 g × 15,6 % ≈ 62 g | 60 g (o 300 g ≈ 45 g) |
| «dos rebanadas de pan blanco de unos 30 g»: 30 g | 60 g × 47 % ≈ 28 g | 30 g (sin cambio) |
| «un vaso de zumo de 250 ml»: 25 g | ≈ 23 g | 25 g aceptable; 20–25 |
| «medio litro de bebida con hidratos»: 30 g | Isotónica genérica ≈ 40 g | 40 g, y **manda la etiqueta** |
| «un plátano mediano»: 25 g | 20 g por 100 g de pulpa | 20–25 g |

### 7.6 Qué cambia en la sección del informe

1. **Una línea de decisión con su porqué:** «Carga: sí, las 36 h previas (tu carrera dura unas 3 h 40)» o
   «Sin carga: tu carrera dura menos de hora y media; come como un día normal de entreno».
2. **La tabla del reparto** (densa, sin texto alrededor, como gusta al entrenador): filas = comidas con su
   **día y hora** (D-2 cena 21:00 · D-1 desayuno 08:00 … · D0 desayuno 05:30–06:30); columnas =
   **gramos de hidrato** · **ejemplo de raciones** (§7.5) · marca de **poca fibra** donde toca.
3. **Tres líneas fijas:** «lo blanco y refinado estos dos días»; «si no llegas, bébelo: zumo, isotónica,
   batido»; «la báscula puede subir un poco: es combustible, no grasa».
4. **La carga solo funciona si comes más, no si cambias comida por pasta** (Tarnopolsky), para todos.
5. **Desayuno:** su ventana con la hora de **su** oleada, sus gramos según el margen, y la opción líquida
   si hay nervios. En triatlón, «nada sólido desde las HH:MM».
6. **La calculadora del dispositivo** (ya existe, `cargaConMiPeso`) **escala toda la tabla**: cada cifra de
   gramos se multiplica por `(peso × g/kg) ÷ gramos base`, y las raciones se recalculan. Se queda la tabla
   general por kilos del A4.

### 7.7 Lo que tiene que quedarse en el dispositivo (VALIDACION-PESO)

| Dato | Dónde vive | Por qué |
|---|---|---|
| El **peso** | Solo en el navegador; fuera de todo `<form>`, sin `name`, sin `localStorage`, sin URL ni analítica | VALIDACION-PESO §3, diseño L |
| **La tabla del reparto escalada con el peso** | Igual: **nunca** vuelve al servidor, ni con «guardar mi plan» | Gramos ÷ banda = el peso exacto: sería el diseño **S1** rechazado |
| El **nivel** `base` / `alto` | Servidor (sale de respuestas de entreno, no de salud) | No es salud |
| El **sexo**, la fase del ciclo, los anticonceptivos, el historial digestivo | **No se piden** | Salud (o deducible), y la evidencia no cambiaría la cifra |
| Menores (`14_a_17`, o sin constar mayor de edad) | Sin calculadora (como hoy); el reparto en gramos generales, sí | VALIDACION-PESO §5 |

**Riesgo legal nuevo que hay que revalidar.** VALIDACION-PESO §4 deja la cuenta «del lado bueno» porque
es una **regla general por kilo**, «sin valoración, antropometría, **dieta diaria** ni patología». Un
**reparto comida a comida de dos días** se acerca a una «dieta diaria». Para quedarse lejos de la raya
(PROPUESTA): **solo hidrato** por comida (nunca kcal, proteína, grasa ni menús completos), raciones como
**ejemplos** intercambiables, vocabulario «reparto orientativo de la carga» (nunca «plan nutricional» ni
«dieta personalizada»), y la derivación al médico o dietista-nutricionista junto a la tabla. **Debe pasar
por el método de VALIDACION-PESO antes de construirse.**

---

## 8. Decisiones para el dueño (y el entrenador)

1. **Horas de carga por duración:** ¿24–36 h para 90–180 min y 36–48 h para más de 180 min (propuesta,
   BAJA), o 36–48 h para todo lo que pase de 90 min (como hoy)?
2. **Nivel `base` / `alto`** según lo que toma en entrenos, su volumen y si repite: ¿sí, o una sola banda?
3. **Reparto comida a comida (D-2, D-1, D0) con la hora de su salida:** ¿se construye? Antes, revalidación
   legal del límite «dieta diaria» (§7.7).
4. **Poca fibra para todos** en el D-1 y el desayuno, o solo con molestias (como hoy).
5. **Desayuno según el margen** (100–150 / 75–120 / 40–75 g) con la hora mínima de las **05:00** y la
   opción líquida por nervios.
6. **Raciones con BEDCA:** arroz y pasta en **crudo**; isotónica a 40 g; patata a 60 g.
7. **El aviso de la báscula:** ¿se dice, y con esas palabras (sin cifra de kilos)?
8. **Recomendación neutra en sexo** con la línea «come más, no solo cambia»: se recomienda **sí**.
9. **Horario y reparto por defecto** (`R3.horario_comidas`, `R3.reparto`): son costumbre, no evidencia;
   que el entrenador los fije.

---

## 9. Consenso, controversia y huecos

**Consenso.** Cargar solo por encima de ~90 min; 36–48 h por encima de 8–10 g/kg; sin fase de vaciado;
comida previa de 1–4 g/kg entre 1 y 4 h antes, poca grasa y poca fibra; líquido si hay nervios.

**Controversia o incertidumbre.**
- Si **24 h** bastan para un popular que sigue entrenando (sí en reposo y en n ≤ 8).
- El **techo**: 10–12 g/kg (sociedades) frente a > 8 g/kg (metaanálisis), con I² = 94 %.
- El **ciclo menstrual**: datos mezclados; a 8–10 g/kg, sin diferencias.
- **El peso que se gana**: ~1 kg de agua en 72 h a 12 g/kg; nada detectable en 48 h entrenando.

**Huecos.**
1. **No hay ensayo** de carga en **populares** de medio maratón ni de triatlón por distancias.
2. **No hay ensayo** de que un plan por comidas mejore el cumplimiento (solo Fortis, cualitativo).
3. **Mujeres:** 12 % de los participantes del metaanálisis.
4. **Menores:** no se buscó; la calculadora no se les ofrece y el reparto general tampoco debería subir de
   la banda base sin el entrenador (PROPUESTA).
5. **BEDCA** tiene entradas de cocidos con valores de crudo: cualquier ración nueva se comprueba antes.

## 10. Qué subiría la confianza

1. Leer **Olsson y Saltin 1970** y **Karlsson y Saltin 1971** en texto completo (peso ganado; 30 km con y
   sin carga): sin resumen en PubMed.
2. Leer **Burke 2011** completo y el consenso **IAAF 2019** de nutrición (Burke et al., IJSNEM 29:73–84,
   **no leído**) por su apartado de carga en maratón.
3. Leer los **materiales suplementarios** de Jones 2026 (metaanálisis): si hay datos separados por
   duración de la carga en recreativos.
4. Validar las raciones **pesando** platos reales del entorno del entrenador (cuánto es «un plato de
   pasta»): convertir crudo a plato servido con nuestra cocina, no con una tabla.
5. Medir en el propio corpus si los atletas que corren > 90 min con carga (cuando el informe esté en uso)
   cuentan menos «muro» en la encuesta post-carrera.
