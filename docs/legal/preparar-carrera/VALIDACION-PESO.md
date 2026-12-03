# Validación legal sin abogado: el PESO en la comida de la carrera (30-nov-2026)

> **La pregunta del dueño (30-nov):** usar el peso del atleta para la nutrición de la carrera
> (g/kg de hidratos en la carga y en el desayuno; sodio y bebida si hay base) «si podemos
> legalmente sin guardarlo; si no, lo quitamos».
> **Método (regla del dueño, 29-nov):** norma vigente en su fuente primaria, con artículo y fecha.
> Si la norma no lo zanja, la opción más conservadora y el riesgo que queda.
> No es asesoramiento jurídico. **No toca código**: los cambios van en §8, para otro agente.
> Leído con `VALIDACION-DATOS.md` (§5 art. 9, §6 menores), `VALIDACION-SALUD-CONSUMO.md` (AB-04),
> `CHECKLIST.md`, `TEXTOS.md`, `REGISTRO.md`, `EIPD.md`, `docs/specs/preparar-carrera/NUTRICION-TOMAS.md`,
> `docs/specs/nutricion/ANALISIS-PAQUETE-PABLO.md`, `lib/preparacion-carrera/reglas.ts` (R3, R4, R11),
> `modelo.ts` (`USAR_PESO_DEL_ATLETA`, `CLAVES_PROHIBIDAS_PARA_LA_IA`) y `lib/consentimientos/textos.ts`.

## 0. Los veredictos

| # | Pregunta | Veredicto |
|---|---|---|
| 1 | ¿El peso es dato de salud? | **Sí, por prudencia** (ya cerrado en AB-03). Se mantiene |
| 2 | ¿Usarlo sin guardarlo deja de ser tratamiento? | **No**, si llega a nuestro servidor: recogerlo y usarlo ya es tratamiento (art. 4.2) y necesita el 9.2.a. **Solo deja de ser nuestro** si el peso **no sale del navegador** de la persona |
| 3 | ¿Cruza la raya del dietista-nutricionista? | **No**, si la persona aplica a su peso la banda general por kilo que el entrenador aprobó, solo para la carga y la comida previa, sin valoración ni dieta diaria (§4) |
| 4 | Menores | **No se ofrece** con menos de 18 (ni a quien no consta mayor de edad) |
| 5 | Consentimiento, REGISTRO, EIPD, TEXTOS | Con el diseño elegido **no hace falta consentimiento nuevo**: solo información, una fila del registro y un riesgo nuevo en la EIPD (§6) |
| 6 | **Final** | **«Sí, así»**: una **calculadora en el dispositivo**. El peso no viaja, no se guarda, no lo ve el entrenador ni la IA. **Sodio y bebida, no.** Riesgo residual **bajo** (§7) |

## 1. Fuentes leídas hoy

| Fuente | Versión | Cómo |
|---|---|---|
| RGPD, Reglamento (UE) 2016/679 | DO L 119, 4-5-2016 (corr. DO L 127, 23-5-2018); sin reformas en vigor (ver VALIDACION-DATOS) | BOE DOUE-L-2016-80807, **leídos hoy** los considerandos 18 y 35; los arts. 4.2, 4.15, 5.1.c, 7.1, 9, 13 y 25, texto conocido |
| LOPDGDD, LO 3/2018 | consolidada a 27-12-2025 | arts. 7 y 9, como en VALIDACION-DATOS §6 |
| GT29, *Annex: health data in apps and devices* | 5-2-2015 | los tres criterios, como en VALIDACION-DATOS §5 |
| TJUE C-184/20 *OT* (1-8-2022) · C-21/23 *Lindenapotheke* (4-10-2024) | — | lectura amplia de lo que «permite deducir» salud |
| LOPS, Ley 44/2003, arts. 2.2.b, 4.2 y 7.2.g · CP art. 403 | consolidados a 05-06-2021 y 09-04-2026 | como en VALIDACION-SALUD-CONSUMO §1.2 |
| Orden CIN/730/2009, de 18 de marzo (BOE 26-3-2009) | vigente | **hoy, por buscador**: fija las **competencias del grado**, no reserva actos. No hay real decreto que enumere actos exclusivos del dietista-nutricionista |
| CEPD, Directrices 07/2020 (responsable y encargado, v2.0) | 7-7-2021 | **de memoria**: quien da un programa y no trata los datos no es responsable de lo que se hace en el equipo del usuario **[VERIFICAR la cita exacta]** |
| Briefs: `preparar-carrera-evidencia.md` §R3-R4 y R11 · `hidratacion-y-calor-evidencia.md` §10 | 29-nov | g/kg de DGE 2020, Jones 2026, Atkinson 2011; sodio y bebida «por kilo» |

## 2. ¿El peso es dato de salud? (pregunta 1)

**Norma.** RGPD art. 4.15: datos relativos a la salud física, incluida la información que «revele» el
estado de salud. Considerando 35 (leído hoy): entra cualquier información sobre el **estado
fisiológico** de la persona, venga de donde venga. GT29 (2015), criterio 2: un dato en bruto que, solo
o combinado, permite sacar conclusiones de salud. El TJUE lee las categorías especiales en sentido amplio
cuando la conclusión se puede deducir (C-184/20; C-21/23). La nota de la AEPD (2019) no fija un criterio
propio. **No hay** guía del CEPD ni de la AEPD que excluya el peso en apps de bienestar.

**Veredicto.** El peso, solo, dice poco. Pero con la edad (el tramo), la carrera y el tiempo objetivo
permite estimar la composición o el riesgo, y en una pauta de comida se usa como **dato fisiológico**
para dosificar. **Sí es dato de salud.** Se confirma AB-03; ya lo tratan así el registro vigente
(actividad 2), el consentimiento `salud` de Nexo («…restricciones, **peso**…») y la puerta de salud del chat.

## 3. Usarlo sin guardarlo (pregunta 2)

**Norma.** Art. 4.2: tratamiento es **cualquier** operación, también la recogida, la consulta y la
utilización, sin plazo mínimo. Art. 9.1 prohíbe tratar salud salvo una excepción del 9.2. Aquí solo
cabe la **9.2.a** (consentimiento explícito). La 9.2.h exige un profesional sujeto a secreto y el
entrenador no lo es. Además: art. 5.1.c (minimización), art. 7.1 (hay que **poder demostrar** el
consentimiento), art. 13 (informar al recoger) y art. 25 (protección desde el diseño).
Considerando 18 (leído hoy): quien trata sus datos en una actividad personal queda fuera del RGPD, pero
el RGPD **sí** se aplica a los responsables o encargados que le den los medios **si tratan** esos datos.

**Lo que «sin guardarlo» no arregla.** Si el peso viaja al servidor, aunque solo viva en memoria, lo
**recogemos y usamos**: es tratamiento de salud. Necesita la 9.2.a con prueba guardada, información del
art. 13 y entrada en la EIPD. Y además el viaje deja rastro: cuerpos de la petición, trazas de error, reintentos.

**Los diseños, comparados**

| Diseño | ¿Útil? | ¿D-7 y rehacer? | ¿Qué guardamos? | Veredicto |
|---|---|---|---|---|
| **S1** Kilos al servidor, en memoria, y guardar solo el **resultado en gramos** | Sí | Sí | Los gramos. Con la banda g/kg en la traza, **gramos ÷ banda = el peso exacto**. Es guardar el peso disfrazado | **No** |
| **S2** Kilos al servidor **cada vez**, sin guardar nada | Sí | **No**: la D-7 sale sola y nadie vuelve a escribirlo | Nada, pero hay 9.2.a y su prueba | **No**: rompe la D-7 |
| **S3** **Tramo** de 10 kg, guardado con 9.2.a | **Poco**: 60-69 kg × 8-10 g/kg = 480-690 g/día, casi lo mismo que hoy sin peso (≈410-690) | Sí | El tramo (salud, aunque menos identificativo) | **No**: casi todo el coste legal para casi ninguna ganancia |
| **L** **Calculadora en el dispositivo**: escribe su peso en la página del informe y el navegador multiplica la banda que aprobó el entrenador. Nada sale | **Sí**: su cifra exacta | Sí: cada versión trae la banda y la persona vuelve a escribir el peso | **Nada** | **Elegido** |

**Por qué L es lo más conservador que sigue siendo útil.** No hay recogida: el dato nunca llega a
nuestros sistemas ni a los encargados (Supabase, Vercel, Resend, Anthropic). No queda nada que filtrar,
purgar, exportar ni pedir por el art. 15. Es el ejemplo de manual del art. 25. La D-7 y el rehacer no
cambian: el servidor sigue con la banda y los gramos generales; la cifra personal la saca el navegador cada vez.

**Lo que la norma no zanja.** Que el titular de un programa que calcula en el equipo del usuario no
«trata» lo que este escribe se apoya en el considerando 18 y en la noción de responsable de las Directrices
07/2020 (**de memoria**). No hay sentencia sobre cálculo solo local. **Lo conservador:**
(1) garantía técnica comprobada por test de que el campo no viaja (§8);
(2) **información** del art. 13 aunque quizá no sea exigible: un aviso fijo junto al campo;
(3) **sin** casilla de consentimiento: no habría nada que demostrar (art. 7.1) sin guardar algo, y guardar
«usó su peso» sería crear un dato para justificar otro.
Si un día un regulador viera aquí tratamiento nuestro, la base sería la 9.2.a y el riesgo, documental:
no existe ningún dato que haya podido salir.

**Minimización (5.1.c), lo que NO se hace:** no guardarlo en `localStorage` ni en cookies (en un equipo
compartido lo vería otro); no ponerlo en la URL; no mandarlo a la analítica; no precargarlo desde la
ficha de Nexo (`athletes.body_weight_kg`). Lo último sería leer salud en el servidor para un fin que el
consentimiento `salud-2026-11-10.1` no nombra: DU-10 sigue en **no**.

## 4. Profesión reservada (pregunta 3)

**Norma.** LOPS art. 7.2.g: las funciones del dietista-nutricionista son la alimentación adecuada a las
necesidades fisiológicas y patológicas de la persona, «sin perjuicio» de las de otros profesionales. El
preámbulo dice que la ley no fija competencias de forma cerrada. La Orden CIN/730/2009 regula la **formación**
del grado, no reserva actos. CP art. 403 castiga los «actos propios» sin título, y con prisión a quien
**se presenta** como profesional (403.2.a).

**Veredicto.** AB-04 dejó escrito que una cifra g/kg **propia, calculada por nosotros** «ya es
adaptación fisiológica». Con L no la calculamos nosotros. El entrenador aprueba una **regla general por
kilo** (la misma que publican los consensos: DGE 2020, 10-12 g/kg/día; nuestro parámetro, 8-10). La persona
la aplica a su peso con una multiplicación. Equivale a la «tabla general por kilos» que la condición 3 ya
admitía, sin valoración, antropometría, dieta diaria ni patología. **Se queda del lado bueno** si se
cumplen, además de las condiciones 2 y 4-8 de AB-04, estas:

1. **Condición 1 nueva:** el peso solo lo escribe la persona y solo en su dispositivo. Nosotros nunca lo
   recibimos y nunca guardamos ni leemos de la ficha talla, sexo, composición ni sudor.
2. **Solo R3 (36-48 h antes) y R4 (la comida previa, 1-4 h antes); la calculadora escala también el
   reparto por comidas (VALIDACION-PLAN-COMIDAS).** En carrera, **nunca**: allí la guía es
   g/h, independiente del peso (Jeukendrup 2014; `reglas.ts` lo prohíbe).
3. **Bandas citadas y del entrenador:** `R3.banda_gkg_dia` y `R4.banda_gkg`, con su fuente impresa al
   lado. El resultado se da como **rango** y se recorta a los topes que ya existen
   (`R3`: 60-250 g por comida; `R4`: 30-250 g). Peso aceptado: 35-150 kg; fuera de ahí, sin cifra.
4. **Sin kcal, sin peso objetivo, sin «para tu composición»**, sin cambiar de peso. `frases-prohibidas.ts` sigue mandando.
5. **Vocabulario:** «tu carga de hidratos con tu peso», «pauta orientativa». Nunca «plan nutricional»,
   «dieta personalizada» ni «nutricionista».
6. **Derivación junto a la cifra:** si tiene una enfermedad (diabetes, renal, digestiva) o un trastorno
   de la conducta alimentaria, que hable con su médico o con un dietista-nutricionista antes de cargar.

**¿Cambia algo que el entrenador no sea sanitario?** No cambia dónde está la raya: la marca el **acto**,
no quién lo hace. Pero le cierra tres puertas: no puede usar la 9.2.h; no puede revisar cifras personales
como valoración profesional (con L tampoco las ve); y el agravante 403.2.a aparece si se presenta como
nutricionista. **Pablo** no es dietista-nutricionista (`ANALISIS-PAQUETE-PABLO.md` §1): sus 3 g/kg de desayuno y
3 mg/kg de cafeína **no** entran por esta puerta. Leyes autonómicas de profesiones del deporte: **[VERIFICAR la del entrenador]**.

**Sodio y bebida: no.** No hay base dentro de nuestras reglas. Normalizar el sudor por kilo no cierra
el abanico (brief de hidratación §10(a): de ~22× a ~21×). La precarga de sodio de 20-40 mg/kg (SDA 2020)
es justo el «sodio personalizado» que prohíbe H-04, y la hiponatremia la predice ganar peso, no la falta
de sodio (EIPD R-02). Los 5-10 ml/kg antes de la salida (AND/DC/ACSM 2016) serían litros: choca con «bandas,
no L/h». Se quedan las bandas. **Cafeína:** sigue «hasta 200 mg» absoluto (R11). Por kilo solo se podría
**bajar** y viviría en el servidor (las tomas): fuera de esta tanda.

## 5. Menores (pregunta 4)

**Norma.** LOPDGDD art. 7.1: desde los 14 consiente el menor; por debajo, su tutor. La LOPDGDD art. 9.1
no pone la salud entre los datos que el consentimiento solo no levanta.
**Veredicto conservador:** la calculadora **no aparece** con `tramo_edad = "14_a_17"` ni en Nexo si
`adulto !== true`. Esos informes se quedan con los gramos generales.
- Por qué no basta la ley: la literatura de carga en adolescentes y el riesgo de trastornos alimentarios
  en jóvenes deportistas si se pone el foco en el peso (EIPD R-02).
- Es coherente con la cafeína y el chat, que tampoco se ofrecen a menores (VALIDACION-DATOS §6).

## 6. Consentimiento, REGISTRO, EIPD y TEXTOS (pregunta 5)

- **Consentimiento:** **ninguno nuevo**. La casilla 1b de TEXTOS §1.1 (versión B) y la versión nueva de
  `salud` de TEXTOS §7 **no se usan**: quedan como «solo si un día el peso va al servidor (S2/S3)».
  `VERSIONES.salud` no cambia: no se vuelve a pedir a nadie.
- **Aviso fijo junto al campo** (art. 13 por prudencia; texto exacto en §8).
- **Política, punto 14:** Cambia «**No** usa tu peso» por: «No recibimos tu peso. Si lo escribes en la calculadora del
    informe, la cuenta se hace en tu dispositivo y no se envía ni se guarda».
  - Es una aclaración, no un uso nuevo nuestro: **no** obliga a nueva versión de `terminos` (art. 13.3).
    Sube la versión solo si cambia otra cosa.
- **REGISTRO §2.1, fila «Masa corporal»:** «**No se recoge.** Calculadora en el dispositivo (VALIDACION-PESO)».
  Actividad 13 (Nexo), base jurídica: «el informe **no** lee `body_weight_kg`; DU-10 = no».
- **EIPD:** R-01 sigue en **nulo**, con el peso fuera. **R-25 nuevo:** «el peso escrito en la calculadora
  sale del dispositivo por error» (un formulario, la analítica o un informe de errores).
  - Probabilidad baja, gravedad media.
  - Medidas: el test de §8 (sin red), el campo fuera de todo `<form>` y sin `name`, nada de analítica en
    la app del atleta (hoy no la tiene; `@vercel/analytics` solo está en la del entrenador).
  - Residual: **bajo**.
- **CHECKLIST:**
  - DU-01 → «cerrado: no se pide; calculadora local».
  - DU-10 → «no, mientras L».
  - L-02 y AB-04 (condición 1) → «revalidado en VALIDACION-PESO».
  - H-01 → el test de minimización añade «sin el peso de la calculadora».

## 7. Veredicto final (pregunta 6)

**«Sí, así».** El peso entra **solo en el navegador de la persona**, para su carga de hidratos (R3) y
su comida previa (R4). No va al servidor, no se guarda, no se precarga de la ficha, no lo ve el
entrenador, no lo ve la IA y no se ofrece a menores. El servidor, el A4, la D-7, el rehacer y la IA no
cambian: siguen con la banda por kilo y los gramos generales.
- **No** a S1, S2 y S3 en el servidor: S1 guardaría el peso disfrazado; S2 rompe la D-7; S3 da casi lo
  mismo que hoy con todo el coste del art. 9.
- **No** a sodio y bebida por kilo.

**Riesgo residual: bajo.** Tres cosas:
(1) que se entendiera que el cálculo local sí es tratamiento nuestro: no hay dato que haya salido;
(2) una denuncia del colegio: la defensa es documental, una regla general aplicada por la persona;
(3) un fallo técnico que mande el peso: el test lo vigila.

## 8. Cambios, fichero a fichero (los hace otro agente; los de `reglas.ts` y `modelo.ts` se espejan en entrenos-atleta)

| # | Fichero | Cambio |
|---|---|---|
| 1 | `lib/preparacion-carrera/reglas.ts` (+ espejo) | Función **pura** `cargaConMiPeso(pesoKg, parametros)`. Devuelve `{ r3: Rango g/día, r4: Rango g }` o `null` si el peso está fuera de 35-150 kg. Usa `R3.banda_gkg_dia` y `R4.banda_gkg`, recorta a los `rango_editable` vigentes y redondea a 10 g. **No** sube `REGLAS_VERSION`: no cambia ninguna cifra del informe. Test colocado |
| 2 | `entrenos-atleta/components/preparacion-carrera/calculadora-de-carga.tsx` (nuevo, `"use client"`) | Un campo numérico «Tu peso (kg)» **fuera de todo `<form>`**, sin `name`, `autocomplete="off"`. Estado solo en memoria, nada en storage ni en la URL. Muestra el rango de R3 por día y por comida y el de R4. Encima, el aviso del punto 6; debajo, la derivación (§4.6) y la fuente de la banda. En la impresión sale lo que haya escrito (es su papel) |
| 3 | `entrenos-atleta/app/informe-carrera/[id]/page.tsx` y `app/preparar/informe/[ficha]/` | Montar la calculadora **solo si** el informe aprobado trae R3 o R4 **y** la persona es adulta (`adulto === true` / `tramo_edad === "18_o_mas"`). Pasarle **solo** las bandas aprobadas de la versión, nunca `body_weight_kg` |
| 4 | `components/preparacion-carrera/informe-carrera.tsx` y `informe-impreso.tsx` (+ espejo) | En el A4, junto a los gramos generales, una **tabla general por kilos** (50 · 60 · 70 · 80 · 90 kg) salida de `cargaConMiPeso`. Así el papel no remite a una tabla que no tiene (juicio 29-nov). La pinta el código, nunca la IA |
| 5 | `entrenos-atleta/components/preparacion-carrera/calculadora-de-carga.test.tsx` | Espiar `fetch`, `XMLHttpRequest.send`, `navigator.sendBeacon`, `localStorage.setItem`, `sessionStorage.setItem` y `history.pushState/replaceState`. Escribir 70 y comprobar **cero** llamadas. Además, que no se pinta con `adulto` falso o desconocido y que no existe ningún `<form>` antepasado |
| 6 | `lib/preparacion-carrera/modelo.ts` (+ espejo) | `USAR_PESO_DEL_ATLETA` se queda en `false`. Su comentario remite a VALIDACION-PESO («la calculadora local no lee la ficha»). `CLAVES_PROHIBIDAS_PARA_LA_IA` sin cambios |
| 7 | `entrenos-atleta/lib/preparacion-carrera/chat-salud.ts` | Ampliar la puerta: cifras con «kg» o «kilos» junto a «peso», «peso 70» y similares. Que el chat **no** calcule con un peso escrito |
| 8 | `lib/preparacion-carrera/minimizacion-ia.test.ts` | Caso nuevo: con la calculadora usada en la sesión, el cuerpo HTTP a Anthropic sigue sin «kg» del atleta |
| 9 | `docs/legal/preparar-carrera/TEXTOS.md` | §4 nuevo «Calculadora» con el aviso: «**Tu peso no sale de este dispositivo.** La cuenta se hace aquí, con la regla general por kilo que aprobó tu entrenador; no se envía, no se guarda y nadie lo ve. Es orientativo: si tienes una enfermedad o un trastorno de la alimentación, consulta antes a tu médico o a un dietista-nutricionista». Punto 14 de la política, como en §6. §1.1 casilla 1b y §7: «no se usan (VALIDACION-PESO)» |
| 10 | `REGISTRO.md` · `EIPD.md` · `CHECKLIST.md` | Lo de §6: fila «Masa corporal», actividad Nexo, R-25, DU-01, DU-10, L-02, AB-04 y H-01 |
| 11 | `VALIDACION-SALUD-CONSUMO.md` §1.3 | Condición 1: «sin peso **recibido**; la persona puede aplicar la banda a su peso en su dispositivo (VALIDACION-PESO §4)». Condición 3: añadir «o calculada por ella en su dispositivo» |
| 12 | `docs/specs/preparar-carrera/NUTRICION-TOMAS.md` §3.5 | Dejar escrito: la cafeína sigue sin mg/kg; el peso no entra en las tomas |
