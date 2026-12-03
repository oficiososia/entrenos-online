# Validación legal sin abogado: el reparto comida a comida de la carga de hidratos (3-dic-2026)

> **La pregunta del dueño (3-dic):** construir, para el D-2, el D-1 y el desayuno del D0, un reparto de la carga
> de hidratos **comida a comida**, con la hora de su salida y raciones españolas
> ([`docs/investigacion/carga-de-hidratos-decisiones.md`](../../investigacion/carga-de-hidratos-decisiones.md)).
> Se acerca a la raya de «nada de dieta diaria ni de consejo dietético-sanitario»
> ([`VALIDACION-PESO.md`](VALIDACION-PESO.md) §4; [`VALIDACION-SALUD-CONSUMO.md`](VALIDACION-SALUD-CONSUMO.md) §1.3).
> Antes de construirlo hay que validarlo con la norma vigente, sin abogado.
> **Método (regla del dueño, 29-nov):** la norma en su fuente primaria, con artículo y fecha. Si no lo zanja,
> la opción más conservadora y el riesgo que queda. Lo leído de segunda mano va marcado **[2.ª mano]**.
> No es asesoramiento jurídico. **No toca código**: los cambios van en §11, para otros agentes.

## 0. Los veredictos

| # | Pregunta | Veredicto |
|---|---|---|
| 1 | ¿Es un acto propio del dietista-nutricionista (LOPS 7.2.g; CP 403)? | **No**, con la forma de **guía general de la carga**: solo hidratos, ejemplos intercambiables, solo la carrera y su víspera, sin valoración, sin datos del cuerpo en el servidor, sin patología y sin seguimiento (§3) |
| 2 | ¿Es publicidad con pretendida finalidad sanitaria (RD 1907/1996)? | **No** en el informe. En la promoción del servicio, **restricciones de palabras** (§4) |
| 3 | Consumo (TRLGDCU, LCD) | Sin cambios de fondo: la defensa sigue siendo la diligencia. **Vocabulario** que no engañe sobre lo que es (§5) |
| 4 | RGPD | **Sin datos nuevos ni consentimiento nuevo.** La tabla escalada con el peso **no sale del dispositivo**. Menores fuera (§6) |
| 5 | Composición de alimentos de **BEDCA** | **Sus cifras no se publican** sin la autorización expresa de AESAN/BEDCA (sus condiciones, leídas hoy). Hasta entonces, USDA FoodData Central (dominio público) y «manda la etiqueta» (§7) |
| 6 | ¿Producto sanitario? | **No**, sin cambios, si no se presenta como algo que previene problemas de salud (§8) |
| 7 | **Final** | **«Sí, como guía general»**, con las **14 condiciones** de §9. Riesgo residual **bajo**, un punto por encima del de la tabla general (§10) |

## 1. Fuentes leídas hoy

| Fuente | Versión | Cómo |
|---|---|---|
| **LOPS, Ley 44/2003** (BOE-A-2003-21340) | Consolidada, última actualización **05-06-2021** | **Leída hoy en el BOE**: arts. 7.2 (apertura) y **7.2.g**, literales; art. 4.7 |
| **RD 1907/1996**, publicidad con pretendida finalidad sanitaria (BOE-A-1996-18085) | Consolidado, **sin modificaciones** desde 06-08-1996 | **Leído hoy en el BOE** (ELI `rd/1996/08/02/1907/con`): **art. 1** y **art. 4.8, 4.9 y 4.12** |
| **Condiciones de uso de BEDCA** (`bedca.net/bdpub/UsoBD.pdf`) | AESAN/BEDCA v1.0, PDF del 26-08-2010 | **Leídas hoy**, texto completo |
| **CGCODN**, «¿Quién es competente en España para ofrecer consejo dietético-nutricional?» | 31-05-2021 | **Leído hoy**, texto completo (posición del colegio, no norma) |
| CP art. 403 · Orden CIN/730/2009 · TRLGDCU · LCD · RGPD · LOPDGDD | Las versiones de VALIDACION-SALUD-CONSUMO §10 y VALIDACION-PESO §1 | Como allí; **no se releyeron hoy** |
| STS 3457/2011, 14-06-2011 (intrusismo, dietista-nutricionista) | — | **[2.ª mano]**: citada en un TFG de la Universidad de Valladolid. **No leída**: no se usa para nada |
| `lib/preparacion-carrera/frases-prohibidas.ts`, `modelo.ts`, `reglas.ts` (R3, R4, `cargaConMiPeso`) | Árbol del 3-dic | Leídos |

## 2. Qué cambia frente a lo ya validado

| Ya validado (AB-04, VALIDACION-PESO) | Lo nuevo |
|---|---|
| Gramos por comida **iguales para las tres comidas** y una **tabla general por kilos** | **Un reparto con día y hora**: D-2 (parte), D-1 y desayuno del D0, colocado desde **su** hora de salida |
| Una banda única | Banda partida en **dos mitades** según dos respuestas de **práctica de entreno** |
| Raciones sueltas de ejemplo | **Dos ejemplos por fila** que suman su cifra, con pesos en crudo |
| Poca fibra solo con historia de molestias | **Poca fibra para todos** durante la carga |
| La calculadora del dispositivo da dos rangos | La calculadora **escala la tabla entera** |
| R4 de 2 a 3 h | R4 de **1 a 4 h**, con gramos según el margen y opción líquida |

Lo que **no** cambia: no se pide ni se recibe el peso, el sexo, la salud ni la dieta habitual; no hay kcal ni
macronutrientes; no hay seguimiento; la IA no calcula; el entrenador aprueba cada informe.

## 3. Profesión reservada (pregunta 1)

### 3.1 La norma

- **LOPS art. 7.2.g** (leído hoy, literal): los dietistas-nutricionistas desarrollan «actividades orientadas a la
  alimentación de la persona o de grupos de personas, adecuadas a las necesidades fisiológicas y, en su caso,
  patológicas de las mismas».
- **Apertura del art. 7.2** (leída hoy): esas funciones se describen «sin perjuicio» de las de cada profesional
  sanitario «ni de las que puedan desarrollar otros profesionales». **No es una reserva cerrada**, y el preámbulo lo
  confirma (VALIDACION-SALUD-CONSUMO §1.2).
- **Orden CIN/730/2009:** regula la **formación** del grado; no enumera actos exclusivos (VALIDACION-PESO §1).
- **CP art. 403:** castiga los **actos propios** sin título, y con prisión a quien **se presenta** como
  profesional (403.2.a).
- **Lo que reclamaría el colegio** (CGCODN, 31-05-2021, leído hoy). El documento sitúa el núcleo de la profesión, «simplificando al
  extremo», en **«la individualización de una prescripción dietética»** y en todo el proceso de atención: **evaluar,
  diagnosticar, tratar y hacer seguimiento**. No es norma, pero es la vara con la que denunciaría.

### 3.2 El reparto, contra cada elemento de ese núcleo

| Elemento del acto propio | ¿Lo hace el reparto? | Por qué |
|---|---|---|
| **Evaluar** a la persona: peso, composición, ingesta habitual, analítica, historia | **No** | El servidor solo tiene la hora de salida, la duración, la edad en tramo y dos respuestas de práctica de entreno. El peso solo existe en su navegador, y no lo ve nadie (VALIDACION-PESO) |
| **Diagnosticar** | **No** | No hay ninguna entrada de salud. Ante una enfermedad, una alergia o un TCA, se deriva (C12) |
| **Prescripción adaptada a sus necesidades fisiológicas** | **No**, con la forma de §9 | La cifra es la **banda de consenso** (AND/DC/ACSM 2016, DGE 2020, Jones 2026) que aprueba el entrenador. Lo que se «adapta» es **logístico** (a qué hora cae cada comida, según su salida) o de **práctica** (si ya toma hidratos entrenando y si repite distancia), dentro de la banda. Es el mismo tipo de ajuste que AB-04 ya aceptó para las tomas: «reparto logístico, no adaptación fisiológica» |
| **Dieta completa** («alimentación de la persona») | **No** | Solo **hidratos**. Ni kcal, ni proteína, ni grasa, ni platos completos, ni lo que come el resto de la semana. El texto dice «el resto de cada comida, como siempre» (C2, C3) |
| **Tratar y hacer seguimiento** | **No** | Es una guía para **una** carrera, de 36–48 h más el desayuno. No hay ajustes según lo que comió ni revisiones (C5) |
| **Presentarse como dietista-nutricionista** | **No** | Ni el entrenador ni la app; tampoco Pablo (C11) |

**Dónde cruzaría la raya** (y por eso son condiciones): platos o menús completos; kcal o gramos de proteína, grasa
o fibra; más días que la carga; el peso en el servidor; adaptarlo a una enfermedad, alergia, embarazo o TCA; un
seguimiento («cuéntame qué comiste y te ajusto»); la palabra «dieta» o «plan nutricional»; ofrecerlo a menores.

### 3.3 Veredicto

**No es acto propio** si se cumplen las condiciones de §9. La diferencia con la tabla general ya validada es de
**forma** (cuándo y con qué ejemplos), no de **fondo**: la cifra sigue siendo la regla general, y la persona elige
los alimentos.

- **Lo que no zanja la norma:** que un reparto por horas sea «individualizar una prescripción». La LOPS no lo dice
  y no hay sentencia leída que lo diga.
- **Lo conservador:** dejar **la forma de guía**. Los alimentos son **ejemplos** intercambiables, en dos opciones
  por fila; el texto lo dice; y la persona puede cambiarlos sin que cambie nada más (C3, C4).
- **Leyes autonómicas de profesiones del deporte:** siguen **[VERIFICAR la del entrenador]**
  (VALIDACION-SALUD-CONSUMO §1.2). No afectan a la reserva del dietista, sí a las funciones del entrenador.

## 4. Publicidad sanitaria: RD 1907/1996 (pregunta 2)

**Norma (leída hoy).**

- **Art. 1:** somete a control la publicidad y promoción de productos, actividades, servicios o **métodos** que se
  presenten como útiles para la prevención o el tratamiento de enfermedades, el **adelgazamiento** o la
  «modificación del estado físico o psicológico».
- **Art. 4** prohíbe esa publicidad, entre otros casos, cuando:
  - pretenda **sustituir el régimen de alimentación** común (4.8);
  - atribuya propiedades específicas a alimentos de consumo ordinario (4.9);
  - **sugiera o indique que su uso o consumo potencia el rendimiento** físico, psíquico, **deportivo** o sexual (4.12).
- **Art. 5:** extiende las prohibiciones a quien aparente un carácter sanitario sin tenerlo **[leído en resumen del
  texto oficial]**.

**Veredicto.**

- **El informe no es publicidad.** Es la prestación del servicio a quien la pidió, y su finalidad es la logística de
  una carrera, no la salud. Explicar para qué sirve la carga («combustible para la carrera») es información del
  servicio, no promoción de un método.
- **La promoción del servicio sí puede serlo:** la página pública, los correos y las redes del entrenador. Ahí, lo
  conservador es no rozar los arts. 4.8, 4.9 y 4.12 (C13):
  - nada de «el plan de comidas que te hará más rápido» ni cifras de mejora («+2–3 %»);
  - nada de «adelgaza» ni «controla tu peso»;
  - ningún alimento con propiedades («la pasta que te da energía»);
  - nada que suene a sustituir su alimentación.
- **En el propio informe**, por coherencia: sin promesas de rendimiento cuantificadas ni «mejorarás tu marca». Basta
  con «combustible para la carrera».

## 5. Consumo: TRLGDCU y LCD (pregunta 3)

- **TRLGDCU arts. 86.2, 130 y 147** (VALIDACION-SALUD-CONSUMO §5): no se puede limitar la responsabilidad por
  lesiones; la defensa es la **diligencia demostrable**. Aquí son:
  - cifras de consenso con fuente y traza;
  - topes por comida;
  - sin datos de salud;
  - revisión del entrenador;
  - poca fibra y «nada nuevo, pruébalo antes»;
  - la derivación (C12);
  - las condiciones de §9.

  La cláusula 5 reescrita de TEXTOS §5 sigue valiendo.
- **LCD arts. 5 y 7** (engaño y omisión): llamar al reparto «plan nutricional personalizado» o «dieta a tu medida»
  daría a entender un servicio profesional sanitario que no es. **Vocabulario** en C9.
- **Información:** TEXTOS debe decir qué es (una guía orientativa de la carga, por reglas generales que aprueba el
  entrenador) y qué **no** es (consulta de nutrición). §11.

## 6. Datos personales: RGPD (pregunta 4)

| Dato que usa el reparto | ¿Nuevo? | ¿Salud? | Base y finalidad |
|---|---|---|---|
| Hora de salida, oleada, distancia, duración (`tiempo_objetivo_min`) | No | No | La de siempre: preparar su informe (art. 6.1.b). Misma finalidad (art. 5.1.b) |
| `hidratos_entreno_g_h`, `experiencia` | No | **No**: práctica de entreno, no síntoma (`modelo.ts`; REGISTRO §2.1) | Ídem. **El parámetro se llama `nivel`, nunca «tolerancia» ni «estómago»**, para no convertir una respuesta de entreno en una inferencia digestiva (C7) |
| `tramo_edad` / `adulto` | No | No | Ídem; sirve para apagar el reparto a menores |
| **Peso** | No | Sí (AB-03) | **Solo en su dispositivo**; no lo tratamos (VALIDACION-PESO §3) |
| **La tabla escalada con el peso** | **Sí, en el dispositivo** | Sí: tabla ÷ banda = el peso | **Nunca sale del dispositivo**: ni «guardar mi plan», ni chat, ni analítica, ni URL, ni storage (C8). Sería el diseño S1 rechazado |

- **Minimización (5.1.c) y diseño (25):** dar **poca fibra a todos** evita preguntar el historial digestivo, que sería
  un dato de salud. Es la opción más protectora.
- **Sin decisiones automatizadas del art. 22:** el reparto no produce efectos jurídicos ni le afecta de forma
  significativa. Es orientativo y lo revisa el entrenador.
- **IA:** el reparto lo calcula el código. Si la IA redacta prosa alrededor, recibe lo mismo que hoy; las horas de
  las comidas no son datos nuevos. **La IA no redacta la tabla ni sus líneas fijas** (C6).
- **Menores (LOPDGDD art. 7; EIPD R-02):** la ley no lo prohíbe, pero un reparto comida a comida para un adolescente
  es **alimentación de la persona** en un grupo con más riesgo de TCA si se pone el foco en la comida y el peso.
  **Conservador: no se ofrece** con `14_a_17` ni sin constar adulto. Se quedan las líneas generales (C10).
- **No hace falta consentimiento nuevo ni nueva versión de `salud`.** Basta información (TEXTOS) y una línea en
  REGISTRO y en la EIPD (§11).

## 7. La composición de los alimentos: licencia de BEDCA (pregunta 5)

### 7.1 La norma y las condiciones

**Condiciones de uso de AESAN/BEDCA v1.0** (PDF del 26-08-2010, leído hoy):

- hay que citar la fuente: «AESAN/BEDCA Base de Datos Española de Composición de Alimentos v1.0 (2010)»;
- los datos no se pueden **modificar ni alterar su significado original**;
- la reproducción o «cualquier uso que no sea personal, educacional o no comercial» de los datos **en formato
  electrónico** queda sujeto a la **autorización expresa** de AESAN/BEDCA;
- contacto: `bedca.adm@gmail.com`.

Y la ley:

- **TRLPI arts. 133–135** (*sui generis*): se pueden extraer partes **no sustanciales**, pero no de forma repetida y
  sistemática.
- **TJUE C-30/14 *Ryanair*** **[VERIFICAR ECLI, como en VALIDACION-SALUD-CONSUMO §7.1]**: una base de datos sin
  protección puede quedar restringida igualmente **por las condiciones de uso**.

### 7.2 Veredicto

- Las cifras son hechos, y ~17 valores de 958 alimentos son una parte **no sustancial**: por derecho de autor y por
  *sui generis*, el riesgo es mínimo.
- **Pero las condiciones de uso son un contrato**, y nuestro uso es **comercial**. El servicio capta clientes y el
  informe se entrega en formato electrónico (VALIDACION-SALUD-CONSUMO §5.2 y §6.1). Además, redondear a raciones
  puede leerse como «modificar» los datos.
- **Consultarlo para investigar** (el brief del 2-dic) cabe en «educacional / no comercial». **Publicarlo en el
  informe, no.**

**Opción conservadora (C14):**

1. **No publicar cifras atribuidas a BEDCA** mientras no haya autorización escrita.
2. **Pedirla** (gratis) al contacto de sus condiciones. Explicar el uso: unos 17 alimentos, hidratos por ración
   redondeados, citando la fuente; preguntar si el redondeo por ración es aceptable. El modelo de solicitud de Pablo
   (`docs/LICENCIAS.md` de su paquete) sirve de base, **cambiando** «menús orientativos» por «raciones de ejemplo de
   la carga de hidratos».
3. **Mientras tanto**, los valores salen de **USDA FoodData Central** (dominio público; atribución recomendada), con
   el identificador y la fecha de cada alimento. BEDCA queda como **contraste** interno.
4. Siempre «**aprox.; manda la etiqueta**».
5. **Las raciones** («100 g en crudo», «una rebanada de 30 g») **son nuestras**: no son de ninguna base.

**Lo que no se hace:** copiar BEDCA en bloque. Es lo que hizo Pablo, y su paquete la descarta
(`ANALISIS-PAQUETE-PABLO.md` §1.7).

## 8. Producto sanitario (pregunta 6)

**Sin cambios** frente a VALIDACION-SALUD-CONSUMO §4: es bienestar y rendimiento (MDR, considerando 19; MDCG 2019-11).
**Condición:** la poca fibra se explica como **comodidad** («para ir más ligero») y nunca como «prevenir problemas
digestivos» o «evitar diarreas». El reparto tampoco se presenta como algo que previene la «pájara» como problema de
salud (C13).

## 9. Las condiciones (todas obligatorias)

| # | Condición | Dónde se comprueba |
|---|---|---|
| **C1** | **Solo hidratos.** Ni kcal, ni gramos de proteína, grasa o fibra, ni otros nutrientes | Tipos de `reglas.ts` (sin campos de otros nutrientes); test |
| **C2** | **El resto de la comida no se toca.** Línea fija: «Suma, no cambies: estos hidratos van además de lo que ya comes. El resto de cada comida, como siempre» | Línea 2 de §7.3 de las decisiones |
| **C3** | **Ejemplos, no menús.** Dos ejemplos por fila, de la parte de hidratos; nunca un plato completo con su guarnición, proteína o aceite. Línea fija: «Son ejemplos… cámbialos por lo que te siente bien» | Línea 1; catálogo §6.2 |
| **C4** | **Alcance cerrado:** solo la ventana de la carga (36–48 h) y el desayuno del D0. Nada antes ni después | Algoritmo §5.1 |
| **C5** | **Sin seguimiento:** no se ajusta según lo que comió, no se pregunta qué comió, no hay «registro de comidas». El chat no lo recalcula | Chat: la puerta de salud y una puerta nueva «qué comí» → «háblalo con tu entrenador» |
| **C6** | **Cifras por código.** La IA no redacta la tabla ni las líneas fijas, ni cambia cifras o alimentos | `trazabilidad.test.ts` y `frases-prohibidas.ts` |
| **C7** | **Sin datos del cuerpo ni de salud en el servidor:** ni peso, ni sexo, ni ciclo, ni historial digestivo, ni alergias. El nivel se llama `nivel` (práctica de entreno), no «tolerancia» | `modelo.ts`; `minimizacion-ia.test.ts` |
| **C8** | **La tabla escalada con el peso vive solo en el navegador:** fuera de todo `<form>`, sin storage, sin URL, sin «guardar», sin chat ni analítica. Se puede **imprimir** (es su papel) | El test de la calculadora (VALIDACION-PESO §8.5), ampliado a la tabla |
| **C9** | **Vocabulario.** Sí: «carga de hidratos», «reparto orientativo», «ejemplos», «gramos de hidratos». **Nunca:** «plan nutricional», «dieta», «menú», «pauta dietética», «consulta», «nutricionista» (salvo en la derivación), «personalizado/a» junto a dieta o nutrición, «come menos» | `frases-prohibidas.ts` (ampliar, §11) |
| **C10** | **Solo adultos.** Con `14_a_17` o sin constar adulto: ni reparto ni calculadora; líneas generales en `base` | `REPARTO_SOLO_ADULTOS`; test |
| **C11** | **Nadie se presenta como dietista-nutricionista**, y el reparto no se atribuye a Pablo como profesional (AB-15) | TEXTOS, página pública, PDF |
| **C12** | **Derivación junto a la tabla:** «Es un reparto orientativo para una persona sana. Si tienes diabetes, una enfermedad digestiva o renal, una alergia o intolerancia a algún alimento, o un trastorno de la conducta alimentaria, no lo sigas sin hablarlo antes con tu médico o con un dietista-nutricionista» | Línea 7 de §7.3 de las decisiones; también en el A4 |
| **C13** | **Sin promesas ni salud.** Sin rendimiento cuantificado, sin «previene» ni «evita», sin adelgazar ni controlar el peso, sin cifras de kilos ganados, sin propiedades de un alimento; tampoco en la promoción del servicio (RD 1907/1996 arts. 4.8, 4.9 y 4.12) | `frases-prohibidas.ts`; revisión de la página pública |
| **C14** | **Composición con licencia:** sin cifras atribuidas a BEDCA sin autorización escrita; mientras, USDA FDC con identificador y fecha; siempre «aprox.; manda la etiqueta» | Fuente de cada ración en `R3.raciones` |

Más las **8 condiciones de AB-04** (VALIDACION-SALUD-CONSUMO §1.3) y las **6 de VALIDACION-PESO §4**, que siguen.
La condición 2 de VALIDACION-PESO debe decir ahora «R4: la comida previa, **1–4 h** antes» (§11).

## 10. Riesgo residual

**Bajo**, un punto por encima del de la tabla general. Tres riesgos:

1. **Una denuncia del colegio** que lea un reparto con horas como «individualizar una prescripción». Defensa
   documental: regla general de consenso con fuente; las entradas son logísticas y de práctica, no fisiológicas;
   ejemplos intercambiables; solo hidratos; sin evaluación ni seguimiento; aprobado por el entrenador; derivación
   visible.
2. **Alguien con una patología no declarada que lo siga.** Lo cubren la derivación, «nada nuevo, pruébalo antes» y
   que no se recorta nada de su alimentación.
3. **BEDCA**, si se publicara sin autorización. Lo cierra C14.

**Si se rompe C1, C3, C5 o C7, el riesgo pasa a medio y hay que volver a validar.**

## 11. Cambios, fichero a fichero (los hace otro agente; los de `reglas.ts` y `modelo.ts` se espejan en entrenos-atleta)

| # | Fichero | Cambio |
|---|---|---|
| 1 | `lib/preparacion-carrera/reglas.ts` (+ espejo) | Parámetros y algoritmo de `carga-de-hidratos-decisiones.md` §3 y §5. `REPARTO_SOLO_ADULTOS`. Sin campos de kcal ni de otros nutrientes. `REGLAS_VERSION` → `pc-reglas-1.4`. Tests colocados: menores sin reparto; ejemplos deterministas; topes por comida |
| 2 | `cargaConMiPeso` + `calculadora-de-carga.tsx` (+ test) | Escala la **tabla entera**. El test de «cero red, cero storage» cubre también la tabla escalada (C8) |
| 3 | `lib/preparacion-carrera/frases-prohibidas.ts` | Patrones nuevos: `dieta|menu|plan nutricional|pauta dietetica|nutricionista` (perdonar solo la línea de derivación), `kcal|calorias`, `gramos de (proteina|grasa|fibra)`, `\b\d+\s*(kg|kilos)\b` cerca de «bascula» o «peso», y rendimiento cuantificado (`\d+\s*%[^.]{0,30}(mas rapido|mejora|rendimiento)`) |
| 4 | `components/preparacion-carrera/informe-carrera.tsx` · `informe-impreso.tsx` (+ Nexo) | La tabla y las 7 líneas de §7.3 de las decisiones. La derivación (C12) **junto a la tabla**, también en el A4. Sin la columna «poca fibra» (lo dice la línea 3) |
| 5 | `entrenos-atleta/lib/preparacion-carrera/chat-salud.ts` | Puerta «qué comí / cuánto como / ajústame la comida» → «Eso háblalo con tu entrenador; para tu alimentación del día a día, con un dietista-nutricionista» (C5) |
| 6 | `docs/legal/preparar-carrera/TEXTOS.md` | En la información del informe: «El reparto de la carga es una guía orientativa con reglas generales que aprueba tu entrenador, a partir de tu hora de salida y de lo que nos contaste de tus entrenos. No es una consulta de nutrición». La derivación de C12 |
| 7 | `REGISTRO.md` | Actividad del informe: «el reparto de la carga usa hora de salida, duración, `hidratos_entreno_g_h` y `experiencia`; sin datos nuevos» |
| 8 | `EIPD.md` | **R-26 nuevo:** «el reparto comida a comida se percibe como dieta o se sigue con una patología no declarada». Probabilidad baja, gravedad media. Medidas: C1–C5, C10 y C12. Residual: bajo. **R-25** (el peso sale del dispositivo) amplía su alcance a la tabla escalada |
| 9 | `CHECKLIST.md` | AB-04: «revalidado para el reparto comida a comida (VALIDACION-PLAN-COMIDAS)». H-13 nuevo: «licencia de la composición de alimentos (BEDCA solo con autorización; USDA mientras)». DU-17 nuevo: «¿pedir la autorización a AESAN/BEDCA?» |
| 10 | `VALIDACION-PESO.md` §4.2 | «Solo R3 (36–48 h antes) y R4 (la comida previa, **1–4 h** antes); la calculadora escala también el **reparto por comidas** (VALIDACION-PLAN-COMIDAS)» |
| 11 | `VALIDACION-SALUD-CONSUMO.md` §1.3, condición 3 | Añadir: «o un **reparto orientativo por comidas** de la carga, solo de hidratos y con ejemplos intercambiables (VALIDACION-PLAN-COMIDAS)» |
