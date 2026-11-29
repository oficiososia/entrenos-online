# Juicio de calidad · Preparar carrera / Competiciones · 29-nov-2026

Juez: entrenador de fondo (maratón y triatlón) + revisor de producto. Solo lectura: sin código, sin BD, sin IA.
Material: `entrenos-atleta/.qa-shots/competiciones/` (PDF final de Carla v3, 10 pp; capturas `carla-final-*`,
`fix-flujo-*`, `fix-guia-*`, `mapa-*`, `mapa2-*`, `perfil-*`, `qa2/qa3-*`, `fix2-chat-*`, `legal-chat-*`,
`productos-*`) y las specs (MOTOR-UNICO, NUTRICION-TOMAS, GUIA-CARRERA, MAPA-RECORRIDO), `reglas.ts`,
`datos/valencia-2026.json`, `docs/metodologias/calentamiento-precarrera.md`.

**Sin evidencia:** no hay `tomas-coach-*`, `tomas-nexo-*` ni `v2-*-correo-*` en la carpeta. El correo se juzga
por `qa2-23-guia-correo-crop.png`. Tampoco hay ningún informe PERSONAL de triatlón (solo guías), ni la
actualización de D-7 vista como pieza aparte.

Marcas: **[OBJ]** = error objetivo (contradicción, dato falso o roto, comprobable). **[OPI]** = criterio de entrenador o de producto.

---

## Nota global: **6/10**

Hay algo de verdad detrás: trazabilidad regla → grado → fuente, productos reales con cifras del envase, una
portada que sí da el «ostias», mapas OSM con buen gusto y un discurso legal muy trabajado. Pero el PDF que se
le ENTREGÓ a Carla tiene errores que un entrenador exigente no firmaría: un reloj del día D que está mal por
70 minutos, un recuento de puestos falso, una tabla a la que se remite y que no está, un «recorrido» sin
recorrido y la logística útil que se queda en Nexo y no llega al papel. Aún no es «lo imprimo y lo llevo».

| Eje | Nota |
|---|---|
| 1. Corrección técnica | 5,5 |
| 2. Utilidad el día de la carrera | 5 |
| 3. Calidad visual y editorial | 6,5 |
| 4. Flujo del entrenador | 6,5 |
| 5. Legal y confianza | 6,5 |
| 6. Cobertura | 6 |

---

## 1. Corrección técnica del consejo — 5,5/10

**Lo que está bien (comprobado):**
- Ritmo y tiempo cuadran: 4 h = 5:41/km; la banda 5:38–5:53 da 3:57:47–4:08:20 (PDF p2; Cifras `carla-final-tab-a4`).
- Tomas: 7 × 25 g ≈ 175 g en ~4 h = 44 g/h, dentro de su banda; cada ~35 min; «Llevas 6 + 3 (1 de reserva
  de cada)» cuadra con 5 normales + 2 CAF (PDF p6–p7). La cafeína va en la segunda mitad (km 21 y 33), 2 × 100 mg.
- El afinamiento (−50 % del volumen, la misma intensidad, 14–21 días) y la carga de 36–48 h son de manual (Bosquet 2007, Burke 2011).
- Beber según la sed y el aviso de la hiponatremia son prudentes y correctos para 4 h a 11–16 °C.

**Errores [OBJ]:**
1. **El reloj del día D está anclado a la oleada 1 y Carla no sale en ella.** PDF p4–p5: «estas horas cuentan
   desde la primera, a las 08:15. Si sales en otra, mueve todo el reloj lo mismo». `valencia-2026.json` trae las
   oleadas: con 4 h (3:56–4:09) le toca la **8, a las 09:25**. Entonces el despertador, el desayuno (05:15–06:15
   → 3 h 10 min a 4 h 10 min antes de SU salida), la «llegada prevista ~12:13» (p5) y «12:13–12:23» (p10)
   están mal en 70 min. Se le pide a la atleta que haga ella la cuenta. Es el fallo de más peso del informe.
2. **«Hay 12 puestos con agua e isotónica»** (p5) es falso: la tabla (p5–p6) da 9 con agua/isotónica + la
   meta; el 12 cuenta los 3 puntos de geles. Lo repite la portada («12 avituallamientos»).
3. **«Plátano y orejones en los últimos»** (p5) frente a la tabla, que marca «Sólido» solo en el km 23 (p6).
4. **Una frase sin lógica:** «Los geles de tu plan los llevas tú, porque el tramo más largo sin puesto es desde
   la salida hasta el km 5,5» (p5). Los lleva porque no ha probado los de la carrera (lo dice bien en p7), no por el hueco.
5. **«Busca tu fila en la tabla»** (p8, D-2, carga de 8–10 g/kg): **en el A4 no hay tabla.** Sí la hay en Nexo
   (`fix-flujo-12-carla-nexo-real-1366.png`: «Comida previa 1–4 g/kg» y «Carga 8–10 g/kg» por peso). Y
   «1–4 g/kg» sin su peso tampoco se puede usar.
6. **Cafeína:** «Los 200 mg incluyen el café o la bebida con cafeína del desayuno y de la víspera» (p7). Pero los
   geles ya suman 200 mg, así que un café en el desayuno pasa el tope que el propio texto fija (NUTRICION-TOMAS P4:
   200 mg en total, lo de antes más lo de la carrera). Además, la víspera es otro día: meterla en el tope de la
   carrera no tiene sentido. Lo que habría que decir claro es «hoy, sin café: tu cafeína va en los geles».
7. **Las tomas no van con los puestos de agua.** Hay geles en el km 3,5 (primer puesto, 5,5), 21 (puestos en
   18,7 y 23) y 38,5 (37,1 y 40,4). El Gel 100 se puede tomar sin agua, pero lo que haría cualquier entrenador es
   «el gel 200 m antes del puesto y un sorbo de agua». La spec (NUTRICION-TOMAS §5) ya coloca los geles de la
   carrera en sus puestos; los geles propios no los acerca al agua.
8. **Cifras: la fila «Bici —»** en una maratón (`carla-final-tab-a4`, R9). Es ruido en la revisión.
9. Redondeo distinto: Cifras da 3:57:47–4:08:28, el A4 «3:57–4:09» (trunca por abajo y redondea por arriba)
   y p5 «~12:13». Es menor, pero el mismo dato sale escrito de tres maneras.

**Criterio [OPI]:**
- La banda de **30–60 g/h para 4 h** se queda en el suelo de 1–2 h. `reglas.ts` R1 parte de 60–90 (más de 150 min),
  la recorta a 60 (intestino sin entrenar, carrera a pie) y el mínimo **cae a 30**. Para una maratonista de 4 h
  defendería **45–60**. Los 44 g/h del plan están bien; lo que flojea es el suelo de la banda que se enseña.
- Gel en el km 38,5 (3:40–3:50) con 15–20 min por delante: tiene poco efecto y tienta al estómago. Lo cortaría
  después de 3:30 de carrera.
- **No hay calentamiento**, aunque la metodología tiene la fila CA4 (movilidad + 5–10 min caminando o trotando
  suave, `calentamiento-precarrera.md` §292).
- Con el tiempo: WBGT 18,7 °C cae en la franja «amarilla» (18–23) de las tablas habituales. El informe da la
  cifra sin decir qué hacer con ella (ropa, ritmo o nada).

## 2. Utilidad el día de la carrera — 5/10

¿Lo imprimiría? **La página de las tomas, sí. El resto, no:** le faltan las cosas que de verdad usa la mañana de la carrera.

**Falta [OBJ: el dato existe y no llega al A4]:**
- **Logística:** en el A4 hay una sola frase sobre el dorsal (p4). Nexo v1 tenía tabla de consigna (Av. Profesor
  López Piñero, solo con reserva), metro (línea 10, Amado Granell, desde las 06:00, tarjeta con 4 viajes),
  estaciones a la salida y aparcamientos. Causa: `informe-carrera.tsx` `case "logistica"` solo pinta
  `LogisticaDelInforme` (la logística «ampliada»), y esa devuelve `null` sin oleadas ni hechos. La tabla básica
  (`BloqueLogistica` de Nexo) no tiene equivalente en el A4. **Dos renderizadores con distinto contenido:**
  justo el miedo de «UN concepto, UN sitio».
- **El JSON ya tiene** la apertura de los cajones (07:15), el control de seguridad, las lanzaderas de la
  consigna, los puntos de encuentro y los puntos de vaselina (km 24,5, 29,5, 34,2). Nada de eso está en el PDF de las 20:04.

**Falta [OPI: lo pondría cualquier entrenador]:**
- Un día D **completo y en SU hora:** levantarse, desayunar (en gramos con su peso), 300–500 ml de agua 2 h
  antes, salir de casa, consigna, último baño, cajón, calentamiento CA4, ropa que se tira, salida 09:25.
- Una **tabla de pasos** (5 k / 10 k / media / 30 k / 35 k en reloj de carrera y en hora del día) y la mención
  a las **liebres de 4 h** de Valencia. «Lleva un ritmo constante de 5:38–5:53» (p8) no es una estrategia: una
  banda de 15 s/km no se puede seguir con el reloj en la muñeca.
- Un **plan B** (qué hacer si en el km 25 va 10 s/km por encima, si tiene calor o si el estómago dice basta).
- Una **chuleta para el dorsal o la muñeca**: km de los geles + pasos. Es lo que la gente de verdad lleva encima.
- Material: «Tus hidratos de carrera, los que ya probaste» (p9) cuando el plan sabe la cifra exacta: 9 geles
  Maurten (6 + 3 CAF). Es una lista genérica pegada a un plan concreto.

**Sobra:**
- «Afinamiento 14–21 días» como cifra grande a D-7 (p2): ya está hecho. Lo mismo el D-28 y el D-21 en gris (p8).
- «Para comprar lo que te falta» con el horario del día D (p7): ese día nadie compra; y «140 m» ¿desde dónde?
- La tarjeta de la previsión con la humedad al 97 % y sin traducirla a qué ponerse.

## 3. Calidad visual y editorial — 6,5/10

**Bien:** la portada (foto, tipografía y tres cifras) está a la altura de lo que se pide. Las cifras de p2 tienen
jerarquía clara. La tabla de los avituallamientos, con fichas de color, se lee de un vistazo. Los mapas OSM, sobre
todo `mapa2-a4.png` (trazado reconstruido, hitos cada 5 km, consigna y encuentros), son de gama alta.

**Defectos [OBJ]:**
- **Títulos huérfanos:** «03 El recorrido» al pie de p3 con media hoja vacía; «10 Material y normativa» al pie de
  p8 con el contenido en p9. Falta `break-after: avoid` en las cabeceras.
- **«El recorrido» no trae recorrido** en el PDF entregado (p4): sale un mapa de supermercados, farmacias y
  urgencias alrededor de la salida, sin línea ni perfil. El rótulo de META está cortado («Ciutat de les Arts i les
  Ciènci…») y SALIDA y META se pisan. `mapa2-a4.png` (20:47, después del PDF) parece arreglarlo: **hay que
  regenerar y volver a mirar el PDF**, no la captura suelta.
- **La tabla de avituallamientos se parte** entre p5 y p6, con filas vacías al pie de p5.
- **Tarjeta «SODIO: Moderada / banda»** (p2): el subtítulo «banda» suelto es un literal sin rellenar. En una página
  que se llama «Tu plan en cifras», Bebida y Sodio no tienen cifra (ver legal: decisión consciente, pero entonces la
  tarjeta tiene que decir qué hacer, por ejemplo «isotónica en puestos alternos, al gusto»).
- **A4 y Nexo son dos productos distintos:** Nexo móvil (`qa3-03-nexo-informe-375-top.png`) va con letra de
  documento sencillo, botones partidos, y en el primer pantallazo y medio **solo hay texto legal**. La guía y el A4
  tienen un sistema visual; Nexo, otro.
- Pie de la guía: «Guía de carrera · Valencia… · **miguelbenito2003** con Nexo» (`mapa-valencia-a4.png`). Sale el
  usuario o la parte local del correo del entrenador en vez de su nombre.

**¿Suena a IA? [OPI]:** a ratos sí. «Esta guía reúne lo que publica la organización y lo que hay alrededor, contado
claro» y «Llano, rápido y tuyo» (`fix-guia-valencia-*`) son relleno de folleto. «Ritmo y estrategia» en una frase y
la lista de material genérica dan sensación de plantilla. La prosa de las reglas es correcta pero plana. Falta la
VOZ del entrenador (más allá del recuadro de la nota). El texto de QA («TEXTO QA editado…», «Nota QA: ánimo,
Carla.») está en el PDF «final»: vale como prueba, pero el PDF de muestra no debería ser este.

## 4. El flujo del entrenador — 6,5/10

**Bien:** pestañas Revisión / Nexo / A4. Cifras con su regla, grado y fuente. Secciones con origen, validador y
visible. Historial con cada cambio (texto, nota, ocultar, aprobar, entregar). Versiones (v1…v3) con el aviso de lo
que cambia frente a la entregada. Descartar pide confirmación. Lanzar es un formulario corto
(`qa2-04-lanzar-carla.png`).

**Riesgos de aprobar algo mal:**
- **El diálogo de aprobar** (`fix-flujo-07`) enseña «Validador 10 de 10 · 0 enmiendas», pero **no las 4–5 cifras que
  firma** (ritmo, g/h, nº de geles, cafeína total, hora de SU salida) **ni los avisos.** En Toledo los avisos («sin
  ritmo: falta marca u objetivo · sin datos del tiempo») van en gris al pie de la revisión
  (`fix-flujo-06-toledo-borrador.png`) y el botón Aprobar está activo. «10 de 10» da una seguridad falsa: el
  validador comprueba la forma, no que la oleada sea la buena ni que la tabla exista.
- **El formulario no pide peso, sexo ni oleada o marca acreditada.** Sin peso, todo lo de g/kg es inservible (punto
  1.5). Sin la oleada, falla el reloj (punto 1.1). Si el peso vive en el perfil del atleta, el informe no lo usa.
- **Grados que despistan:** «Ritmo 5:38–5:53 · R7 · muy baja» (`carla-final-tab-nexo`). El ritmo es una división
  del objetivo: «muy baja» le hace dudar de lo único seguro. [OPI]
- Las cifras de Toledo enseñan «Duración 4 h 30 min (típica)» con «Ritmo: sin marca ni objetivo», y el resumen
  dice «Para unas 4 h 30 min de prueba». Se puede entregar un informe sin objetivo con una duración inventada y
  solo un aviso pequeño.

## 5. Legal y confianza — 6,5/10

**Bien:** el recuadro «Antes de usar» va antes de cualquier cifra. La IA está señalada («Parte del texto lo ha
redactado una inteligencia artificial»). Fuentes y créditos de foto, OSM, OpenFreeMap y Open-Meteo, con su
licencia. «Las marcas citadas son de sus titulares». Los geles de la carrera, «no cuenta en tu plan: no lo has
probado», sin decir si son buenos o malos. Lo de salud en el chat se para sin IA (`legal-chat-03`). Consentimiento
de salud aparte y opcional (`legal-chat-01`).

**Defectos [OBJ]:**
- **Contradicción en el chat:** la respuesta lleva la etiqueta «Redactada por IA» y el pie fijo dice «Te contestan
  reglas fijas con el texto de tu informe, sin IA» (`legal-chat-03`). Una de las dos sobra o tiene que depender del modo.
- **Al atleta le llegan grados de evidencia:** «Regla H1 del informe · evidencia muy baja» bajo la respuesta del
  chat (`fix2-chat-comer.png`). Choca con la doctrina de `informe-carrera.tsx` («los ids de regla y los grados NO se
  enseñan») y le dice que su plan se apoya en poco, sin explicarle qué significa eso.
- **«Sin verificar» delante del atleta** en el selector de productos (`productos-nexo-375-2`: «Carbo Bar C2:1 PRO
  salada · sin verificar»). Es un estado interno del catálogo que, al lado de una marca, se lee como un juicio sobre
  el producto.
- **Correo:** la foto de la guía de Alcúdia-Mallorca es un puente de **Santa Rosa, California**
  (`qa2-23-guia-correo-crop.png`, crédito «Don McCullough from Santa Rosa, CA»). Engaña sobre el sitio. Los
  marcadores `{dirección del dominio, DU-03}`, `{CONTACTO}` y `{app-del-atleta}` indican que el envío aún no está cerrado.

**Criterio [OPI]:**
- **Demasiado descargo:** recuadro de 5 puntos en la portada, el pie corto en las 10 páginas, el descargo largo
  dentro de «Tus tomas» (p7) y otra vez en el cierre (p10). En la guía, el párrafo médico completo otra vez en
  «Comer y beber». La ley pide que sea claro, no que se repita cuatro veces. Bastan la portada y el pie.
- Contacto del responsable en una cuenta **@gmail.com** (`legal-chat-01`): resta seriedad para un tratamiento con
  datos de salud. Y «términos… de **Entrenos**» frente a la marca «Nexo».
- La lista de fuentes son 27 apellidos y años sin título ni enlace (p10): se pueden citar pero no buscar.

## 6. Cobertura — 6/10

- **Sin GPX:** Valencia no tiene GPX oficial (JSON). `mapa2` reconstruye el trazado sobre OSM y lo dice al pie
  («trazado reconstruido…»). La guía pone «Sin perfil publicado» con altitud máxima y mínima. Es honesto y está bien
  resuelto **en la guía**; en el PDF personal entregado no salía (ver 3).
- **Triatlón:** la guía del 70.3 Mallorca abre con tres tarjetas por disciplina, «sin drafting», «tiempo límite aún
  no publicado». La guía del 70.3 Valencia trae los perfiles de bici y de carrera (`perfil-im703-valencia-a4-hoja`).
  Es correcto, aunque la carrera a pie da +41/−37 m en un circuito cerrado (el redondeo del perfil se ve). **No hay
  NINGÚN informe personal de triatlón en el material**: no se puede juzgar el reparto bici/carrera de las tomas,
  la T1/T2 ni el neopreno en el informe. Sin evidencia.
- **Guía genérica:** buena base. Hereda el fallo del reloj de la oleada 1 («05:15–06:15 el desayuno», guía de
  Valencia p7) para gente que sale hasta las 09:35. Y pone «Cuánto comer… va en tu informe» a quien quizá no tiene
  informe: hay que ofrecer el siguiente paso.
- **Chat:** los atajos son útiles. «Sin respuesta» se queda colgado bajo 5 preguntas (`legal-chat-02`), parece
  que de antes de aceptar la política nueva: la atleta no sabe si tiene que volver a preguntar. La respuesta de
  «¿qué como?» pega el párrafo entero de la regla (`fix2-chat-comer`): no contesta a la pregunta.

---

## Los 3 puntos fuertes

1. **Trazabilidad de entrenador:** cada cifra lleva regla, grado y fuente, el historial guarda cada cambio, hay
   versiones con lo que cambia y el texto aprobado es el que se pinta. Es la base de un producto en el que se puede confiar.
2. **Tomas con producto real:** gramos y cafeína del envase, reserva, lo que da la carrera y si cuenta o no, sin
   juzgar marcas. La página p6–p7 es lo mejor del informe y lo que un atleta sí recortaría.
3. **Sistema visual de la guía y los mapas:** portada, cabeceras numeradas, tabla de puestos y `mapa2` (trazado,
   consigna, encuentros). Eso sí es «ostias».

---

## BACKLOG PRIORIZADO (15)

| # | Gravedad | Qué | Evidencia | Cambio propuesto (dónde) |
|---|---|---|---|---|
| 1 | **Bloqueante** [OBJ] | El reloj del día D se ancla a la oleada 1 | PDF p4–p5, p10; `valencia-2026.json` oleadas (4 h → 8, 09:25) | `lib/preparacion-carrera` (día D/R4/R10): calcular SU oleada con el objetivo o la marca acreditada y escribir todo en su hora; si es dudosa, «oleada 8 (09:25) si acreditas 3:56–4:09», nunca «muévelo tú». Lo mismo en la guía, con tabla de oleadas |
| 2 | **Bloqueante** [OBJ] | La logística útil no llega al A4 (consigna, metro, estaciones) | PDF p4 frente a `fix-flujo-12` Nexo; `informe-carrera.tsx` `case "logistica"` | Un solo bloque de logística para A4 y Nexo (la tabla básica + la ampliada), en `logistica-del-informe.tsx`; borrar el camino doble |
| 3 | **Bloqueante** [OBJ] | «Busca tu fila en la tabla» sin tabla; g/kg sin peso | PDF p8; formulario `qa2-04` sin peso | Pedir el peso (o leerlo del perfil) y escribir gramos: «Carga: 480–600 g/día»; si no hay peso, pintar la tabla en el A4 igual que en Nexo |
| 4 | **Grave** [OBJ] | «El recorrido» sin trazado en el PDF entregado; título huérfano | PDF p3–p4 | Regenerar v3 con `mapa2` y mirar el PDF (no la captura); `break-after: avoid` en `.cabecera` del A4 y en «Material y normativa» |
| 5 | **Grave** [OBJ] | «12 puestos con agua e isotónica» (son 9); «sólidos en los últimos» (solo el km 23); frase «porque el tramo más largo…» | PDF p1, p5–p6 | Texto de avituallamientos en `reglas`/AV: contar por tipo («9 con agua, 3 con geles, sólido en el 23»); quitar el «porque» |
| 6 | **Grave** [OBJ] | Cafeína: el tope de 200 mg «incluye la víspera» y el café del desayuno, pero los geles ya suman 200 | PDF p7; NUTRICION-TOMAS P4 | `pintar-tomas.ts`: si las tomas llegan al tope, «Hoy sin café: tu cafeína va en los geles del km 21 y 33»; quitar «víspera» |
| 7 | **Grave** [OPI+spec] | Geles propios sin acercar al agua | PDF p6–p7 (km 3,5 · 21 · 38,5) | `tomas.ts`: llevar cada toma propia al puesto de agua más cercano dentro de ±8 min; «tómalo justo antes del puesto» |
| 8 | **Grave** [OPI] | «Ritmo y estrategia» en una frase; sin pasos, liebres ni plan B | PDF p8 | Tabla de pasos (5/10/21,1/30/35/meta en reloj y en hora del día) y la línea de las liebres de 4 h; un plan B de 3 líneas; una chuleta para la muñeca (km de los geles + pasos) en la última hoja |
| 9 | **Grave** [OBJ] | El diálogo de aprobar no enseña las cifras ni los avisos | `fix-flujo-07`, `fix-flujo-06` | En «Aprobar»: resumen de 5 cifras + avisos en ámbar con casilla «lo he visto» si hay duración típica, falta ritmo o falta el tiempo |
| 10 | **Grave** [OBJ] | Al atleta le llegan los grados y el «sin verificar» | `fix2-chat-comer`, `productos-nexo-375-2` | Chat y selector del atleta: quitar el id de regla, el grado y el «sin verificar»; dejar solo la fuente legible |
| 11 | **Grave** [OBJ] | Chat: «Redactada por IA» frente a «sin IA» | `legal-chat-03` | El pie depende del modo real; una sola verdad por respuesta |
| 12 | Mejora [OBJ] | Tarjetas de Bebida y Sodio sin contenido («Moderada / banda») y Afinamiento a D-7 | PDF p2 | Cambiar por acción concreta («agua en cada puesto, isotónica en alternos, al gusto») y la tarjeta de afinamiento por «Tus tomas: 7 geles · 44 g/h» |
| 13 | Mejora [OBJ] | La foto del correo de Mallorca es de California; pie con «miguelbenito2003» | `qa2-23`, `mapa-valencia-a4` | Foto: exigir que sea del lugar (o sin foto); el pie con el nombre visible del entrenador |
| 14 | Mejora [OPI] | Demasiado descargo y Nexo que abre con legal | PDF p1, p7, p10; `qa3-03-nexo-informe-375-top` | Recuadro en la portada + pie. En Nexo, plegado tras la primera lectura («Antes de usar · leído ✓»), con las cifras arriba. Alinear Nexo con el sistema visual del A4 |
| 15 | Mejora [OPI] | Falta el calentamiento CA4 y traducir la WBGT; sobra «comprar el día D» | PDF p5, p9, p7 | Fila CA4 en el día D (sale de la metodología, como propuesta); WBGT con la línea de qué hacer; «Para comprar» solo con la víspera |

**Fuera del top 15 (anotado):** la fila «Bici» en las cifras de una maratón; redondeo de la llegada en tres formas;
la banda de 30–60 para 4 h (subiría el suelo a 45); el gel del km 38,5; el «Sin respuesta» colgado en el chat; la
respuesta del chat que pega la regla entera; el contacto en gmail y la marca «Entrenos»; la columna «Notas» cortada
en la tabla de productos a 1366 (`productos-entrenador-7`); las fuentes sin título.
