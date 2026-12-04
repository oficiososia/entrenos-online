# Validación legal sin abogado: las bibliotecas de ideas de hidratos del entrenador (3-dic-2026)

> **Qué es.** El delta de [`VALIDACION-PLAN-COMIDAS.md`](VALIDACION-PLAN-COMIDAS.md) para el paquete A0 de
> [`PLAN-INTEGRACION-PABLO.md`](../../specs/nutricion/PLAN-INTEGRACION-PABLO.md): las ideas de cada fila de la carga
> dejan de salir solo del código y pasan a salir de **bibliotecas que escribe y aprueba el entrenador**; se añade
> una línea de «después de meta» (R13); y se prepara, apagada, la firma de un dietista-nutricionista.
> Valida la lista cerrada §0.2 (X1–X11) y las tablas §3.2 y §3.3 del plan.
>
> **Método (regla del dueño, 29-nov):** la norma en su fuente primaria, con artículo y fecha. Si no lo zanja, la
> opción más conservadora y el riesgo que queda. Lo leído de segunda mano va marcado **[2.ª mano]**. No es
> asesoramiento jurídico. **No toca código.**
>
> **Las decisiones del dueño (3-dic) que aquí se dan por tomadas:**
> 1. la biblioteca se asigna **por defecto del entrenador y por informe**; nunca por atleta ni por grupo;
> 2. R13 «después de meta» = **una línea general más ideas**, solo hidratos y bebida, **sin g/kg en el servidor**;
> 3. las fichas de evidencia de Pablo, **solo como contraste en `docs/`**, nunca en el RAG;
> 4. el trabajo de Pablo es trabajo del propio equipo (Pablo, cotitular) y **no necesita licencia ni firma suya** (3-dic); **se mantienen las licencias de las fuentes EXTERNAS que él compiló** (BEDCA, USDA, Open Food Facts);
>    mientras, **traducimos nosotros** el subconjunto de USDA y **sus datos de fabricante esperan**;
> 5. la firma de un dietista-nutricionista = **metadatos e interruptor a 0**; el nivel 2 no se construye;
> 6. **ninguna marca en las bibliotecas**.

## 0. Los veredictos

| # | Pregunta | Veredicto | ¿Bloquea un paquete del plan? |
|---|---|---|---|
| 1 | ¿Una biblioteca de ideas del entrenador es acto propio del dietista-nutricionista (LOPS 7.2.g; CP 403.1)? | **No**, como **material genérico** que sirve a muchos atletas, asignado por informe, con X1–X11 cerradas en el borde (§3) | No |
| 2 | ¿Alguien se presenta como dietista-nutricionista (CP 403.2; LCD 5.1.g)? | **No**, con el interruptor a 0 y Pablo citado por su nombre y su titulación real, nunca «nutricionista» (§4) | No |
| 3 | Publicidad sanitaria (RD 1907/1996) | **No** en la pantalla del entrenador ni en el informe. En la promoción, las restricciones de C13 valen también para las ideas (§5) | No |
| 4 | Consumo (TRLGDCU, LCD 5 y 7) | Sin cambio de fondo. **«Ideas de tu entrenador»** es lo veraz; la línea de firma solo si es verdad (§6) | No |
| 5 | RGPD | **Sin datos nuevos del atleta ni consentimiento nuevo.** El entrenador es autor de contenido. La elección y el filtro de Nexo, **solo en el dispositivo** (§7) | No |
| 6 | Propiedad intelectual: USDA, traducciones, datos de fabricante, fichas (TRLPI) | Cifras de USDA libres (CC0). Las traducciones y las compilaciones de Pablo son **trabajo del propio equipo (Pablo, cotitular)**: sin licencia aparte. Las fuentes externas que él compiló conservan la suya: BEDCA, autorización escrita de AESAN (DU-17); USDA, CC0; Open Food Facts, ODbL (§8) | **Solo BEDCA (DU-17)**; A1 y A2 ya no esperan a Pablo, §11 |
| 7 | R13 «después de meta» | **Sí, como línea general**: solo hidratos y bebida, sin cifras por kilo, sin proteína, sin cantidades de bebida, solo adultos (§9) | No (condiciona A7) |
| 8 | Firma de un dietista-nutricionista | **Bien apagada**. Encenderla exige contrato, colegiación comprobada y que la línea sea verdad (§10) | No |
| 9 | **Final** | **«Sí, como guía general»** con las condiciones de §11 (CB1–CB16). Riesgo residual **bajo**, igual que el del reparto (§12) | A1, A2, A3 y A5 cambian (§11.2) |

## 1. Fuentes

| Fuente | Versión | Cómo |
|---|---|---|
| **LOPS, Ley 44/2003** (BOE-A-2003-21340), arts. 7.2 (apertura) y 7.2.g | Consolidada, última actualización 05-06-2021 | Leída hoy en el BOE para VALIDACION-PLAN-COMIDAS §1 (mismo día). No se releyó para este delta |
| **RD 1907/1996** (BOE-A-1996-18085), arts. 1, 4.8, 4.9 y 4.12 | Consolidado, sin modificaciones desde 06-08-1996 | Ídem |
| **Código Penal, art. 403** (BOE-A-1995-25444) | Consolidado; **la última actualización que muestra hoy el BOE es la del 09-04-2026**, la misma que leyó VALIDACION-SALUD-CONSUMO §1.2 | Comprobado hoy que no hay versión posterior. El artículo **no se releyó literal** hoy (la página se corta antes del Libro II); vale la lectura de VALIDACION-SALUD-CONSUMO |
| **LCD, Ley 3/1991** (BOE-A-1991-628), arts. **5.1.a** (naturaleza del servicio), **5.1.g** (cualificaciones del profesional) y **7.1** (omisiones engañosas) | Consolidada, última actualización **27-12-2025**, en vigor desde el 28-12-2025 | **Leída hoy en el BOE** |
| **TRLPI, RDLeg 1/1996** (BOE-A-1996-8930), arts. **10.1** (obras originales), **11.1.º** (traducciones), **12.1** (colecciones de datos), **13** (textos oficiales), **32.1** (cita), **133.1** (*sui generis*: «inversión sustancial» para obtener, verificar o presentar), **134.1** (partes no sustanciales) y **135** (excepciones); para la carta de licencia, **43.1** (la cesión queda limitada a las modalidades «expresamente previstas»), **43.2** (sin plazo dicho, cinco años; sin territorio, el país de la cesión), **45** («Toda cesión deberá formalizarse por escrito») y **48** (la exclusiva hay que darla expresamente) | Consolidado, última actualización **30-03-2022** | **Leído hoy en el BOE** |
| TRLGDCU · RGPD · LOPDGDD | Las versiones de VALIDACION-SALUD-CONSUMO §10 y VALIDACION-PESO §1 | No se releyeron hoy: este delta no toca su fondo |
| USDA FoodData Central: CC0 1.0 / dominio público | La de VALIDACION-PLAN-COMIDAS §7.3 y `ANALISIS-PAQUETE-PABLO.md` §1.7 | No se releyó hoy |
| `docs/legal/registro-de-actividades.md`, `README.md`, [`CONTRATO-ENCARGADO.md`](CONTRATO-ENCARGADO.md), `entrenos-atleta/lib/legal/titular.ts` | Árbol del 3-dic | Leídos: **Pablo Antonio Candela Córcoles es uno de los dos cotitulares de la plataforma y, por tanto, coencargado del tratamiento** (§7.4) |
| `lib/preparacion-carrera/frases-prohibidas.ts`, `informe.ts` (`TEXTOS_DE_LA_CARGA`), `reglas.ts` (`REPARTO_SOLO_ADULTOS`) | Árbol del 3-dic (con cambios sin commitear del agente de la carga) | Leídos |

## 2. Qué cambia frente a VALIDACION-PLAN-COMIDAS

Es la tabla §3.2 del plan, con el veredicto de cada fila:

| Lo nuevo | Riesgo | Veredicto | Condición |
|---|---|---|---|
| Las ideas las **escribe el entrenador**, no el código | Que escriba un menú, un plato completo, kcal, proteína o «dieta» | **Aceptable** si el texto libre **no llega al informe sin pasar un validador** en el borde y si el modelo **no tiene dónde** guardar otros nutrientes | CB1–CB4 |
| La **misma biblioteca para muchos atletas** | — | **A favor.** Es la prueba documental de que el material es genérico y no una prescripción individual: el núcleo que reclamaría el colegio («individualizar una prescripción dietética», CGCODN 2021) | CB5 (nunca por atleta) |
| La persona **combina** ideas en Nexo | Que se convierta en un registro de lo que come o en un ajuste | **Aceptable**: es planificar con ejemplos, igual que «cámbialos por lo que te siente bien» (C3). No se guarda | CB10, CB11 |
| **R13** «después de meta» | Que se convierta en un protocolo de recuperación (proteína, g/kg/h, rehidratación por peso perdido) | **Aceptable como línea general** (§9). **Amplía C4**: el alcance pasa a ser la carga, el desayuno del día D **y la primera hora tras la meta** | CB12 |
| **Firma** de un dietista-nutricionista en una biblioteca | Que se lea como consulta o aval personal | **Aceptable apagada**; encendida, solo con contrato y si es verdad (§10) | CB13 |
| **Sin marcas** en las bibliotecas (decisión 6) | — | **A favor**: quita el roce con RD 1907/1996 art. 4.9 y con el Reglamento (CE) 1924/2006 (H-10). Las marcas siguen saliendo solo de lo que elige la persona en el catálogo para sus tomas | CB4 |
| **Asignación por defecto y por informe** (decisión 1) | — | **A favor** (X8): ninguna «biblioteca de Fulano» continuada | CB5 |

Lo que **no** cambia: las cifras (gramos por fila) siguen saliendo de la banda de consenso por código (R3, R4); la
IA no las toca; no hay peso, sexo ni salud en el servidor; el entrenador aprueba cada informe; menores fuera.

## 3. Profesión reservada (LOPS 7.2.g; CP 403.1)

### 3.1 La norma (igual que VALIDACION-PLAN-COMIDAS §3.1)

- **LOPS 7.2.g**: «alimentación de la persona o de grupos de personas, adecuadas a las necesidades fisiológicas y,
  en su caso, patológicas». La apertura del 7.2 («ni de las que puedan desarrollar otros profesionales») impide
  leerla como reserva cerrada.
- **CP 403.1**: castiga los **actos propios** de la profesión sin título. Hace falta un acto reservado, no
  cualquier consejo sobre comida.
- **La vara del colegio** (CGCODN, 31-05-2021): individualizar una prescripción dietética; evaluar, diagnosticar,
  tratar y hacer seguimiento.

### 3.2 La biblioteca, contra cada elemento del núcleo

| Elemento | ¿Lo hace la biblioteca? | Por qué |
|---|---|---|
| Evaluar a la persona | **No** | La biblioteca no conoce a nadie: no tiene ni una columna del atleta (X4). La elige el entrenador para un informe de carrera |
| Diagnosticar | **No** | Ninguna entrada de salud; la derivación de C12 sigue junto a la tabla |
| Prescripción adaptada a sus necesidades fisiológicas | **No** | La cifra de cada fila sigue siendo la **banda de consenso** calculada por código; la biblioteca solo cambia **los ejemplos** con los que llegar a ella. Una misma biblioteca sirve a todos los atletas del entrenador |
| Dieta completa | **No** | Solo raciones de hidratos (X1, X2). «El resto de cada comida, como siempre» (C2) |
| Tratar y hacer seguimiento | **No** | Una carrera; la elección en Nexo no se guarda; nada se ajusta según lo que comió (X5) |
| Presentarse como dietista-nutricionista | **No** | §4 |

### 3.3 Veredicto

**No es acto propio** con las condiciones de §11. La diferencia con el reparto ya validado es **quién escribe los
ejemplos**, no qué son. El riesgo nuevo es que el entrenador escriba algo que cruce la raya; por eso la defensa no
es su buena fe sino **el modelo de datos y el validador** (CB1–CB4), que hacen imposible guardar X1–X3.

**Lo que no zanja la norma:** que un colegio lea «ideas que el entrenador elige para cada informe» como
individualizar. **Lo conservador:** la elección por informe es del **material** (qué lista de ejemplos), no de la
**cifra**; y nunca hay una asignación continuada a la persona (CB5).

### 3.4 La lista cerrada X1–X11 del plan, validada

| # | Veredicto | Comprobación (quién la construye) |
|---|---|---|
| X1 kcal u otros nutrientes | Cruzaría la raya. **Bien cerrada** si el tipo `Biblioteca` no tiene esos campos y el validador rechaza «kcal», «calorías», «proteína», «grasa», «fibra» con cifra | A3: test con «20 g de proteína» y «450 kcal»; A1: test de que `alimentos_de_referencia` no tiene esas columnas |
| X2 platos o menús | Cruzaría la raya. **Bien cerrada** si cada ración es **una** fuente de hidratos y el validador rechaza «menú», «dieta», «plato», «guarnición» y combinaciones con proteína o aceite como ración | A3: test con «pasta con atún y aceite» |
| X3 días fuera de la ventana | Cruzaría la raya. **Bien cerrada** con `momento` como enum cerrado; **amplía C4** con `despues_de_meta` (§9) | A3 y A4: el enum en el tipo y en el CHECK de la tabla |
| X4 datos del atleta en el servidor | RGPD art. 9 y C7. **Bien cerrada**: ninguna columna del atleta; el atleta no lee la tabla | A4: test de RLS (el atleta no tiene permisos) |
| X5 seguimiento | C5 y MDR. **Bien cerrada** si «Combina tus ideas» y su filtro viven solo en memoria del dispositivo | B1: el test de «cero red, cero storage» |
| X6 peso como objetivo | RD 1907/1996 4.8. **Bien cerrada** por `perder_peso` en `frases-prohibidas.ts` | A3: el validador llama a `buscarFrasesProhibidas` |
| X7 suplementos, analíticas | Pauta sanitaria. **Bien cerrada** | Ídem |
| X8 asignación al atleta | Se parecería a una pauta continuada. **Cerrada por la decisión 1** | A4 y A6: no existe columna `athlete_id` ni grupo en la tabla; solo `informes_carrera.biblioteca_id` y `por_defecto` |
| X9 menores | C10. **Bien cerrada** si las ideas, la línea de R13 y «Combina tus ideas» cuelgan de `REPARTO_SOLO_ADULTOS` | A6, A7 y B1: test con `14_a_17` y sin constar adulto |
| X10 la IA compone o cambia ideas o cifras | C6. **Bien cerrada** si las ideas van del entrenador al informe sin pasar por la IA, y en el chat solo se citan | A6 (`trazabilidad.test.ts`), B3 (número fuera de la estructura, rechazado) |
| X11 presentarse como dietista-nutricionista | CP 403.2 y LCD 5.1.g. **Bien cerrada** con §4 | A5 y B2: ningún texto con «nutricionista» salvo la derivación y la línea de firma con el interruptor a 1 |

**La lista X1–X11 es suficiente** para el alcance de hoy. **Si se relaja X1, X2, X3, X5 u X8, el riesgo pasa a
medio y hay que volver a validar.**

## 4. Presentarse como profesional (CP 403.2; LCD 5.1.g)

- **CP 403.2** agrava con prisión a quien **se atribuye públicamente** la condición de profesional. **LCD 5.1.g**
  (leída hoy) considera engañosa la información falsa sobre las **cualificaciones** del profesional.
- **Lo que se hace:**
  - el entrenador aparece como **entrenador**: «ideas de tu entrenador»;
  - **Pablo** se cita, si el equipo lo decide, como autor de las traducciones o de la compilación, **con su
    nombre y su titulación real**; **nunca** «nutricionista», «dietista», «experto en nutrición» ni nada que
    sugiera que revisó una biblioteca o un informe (su propio paquete dice «no experto en nutrición»; AB-15,
    VALIDACION-SALUD-CONSUMO §1.4);
  - con el interruptor a 0, **nadie** aparece como dietista-nutricionista; la palabra solo sale en la derivación (C12).
- **Veredicto:** sin riesgo con estas reglas.

## 5. Publicidad sanitaria (RD 1907/1996)

- **La pantalla de la biblioteca** es una herramienta interna del entrenador: no es publicidad.
- **El informe** sigue siendo la prestación del servicio (VALIDACION-PLAN-COMIDAS §4).
- **La promoción** (página pública, correos, redes del entrenador) no puede decir «las ideas de comida que te
  harán más rápido», atribuir propiedades a un alimento de la biblioteca (art. 4.9) ni sugerir que sustituyen su
  alimentación (art. 4.8). La firma, si llega, **no** se usa como reclamo («plan avalado por nutricionista»).
- **Sin marcas** en las bibliotecas (decisión 6): no hay alimento con nombre comercial al que atribuir nada.

## 6. Consumo (TRLGDCU; LCD 5 y 7)

- **LCD 5.1.a** (naturaleza del servicio): llamar a la biblioteca «tu dieta», «tu menú» o «plan nutricional»
  engañaría sobre lo que es. **Lo veraz:** «ideas de tu entrenador», «ejemplos», «pauta orientativa general».
- **LCD 7.1** (omisiones): el informe tiene que seguir diciendo qué **no** es (no es una consulta de nutrición) y
  quién elige los ejemplos (el entrenador). Va en [`TEXTOS.md`](TEXTOS.md) §4.6.
- **TRLGDCU**: la defensa sigue siendo la diligencia demostrable. Se suman tres piezas: la **versión** de cada
  biblioteca, su **aprobación** por el entrenador y la **copia** que queda en la versión del informe (lo que vio la
  persona es reconstruible).

## 7. Datos personales (RGPD)

### 7.1 Del atleta: nada nuevo

| Pieza | ¿Dato del atleta? | Qué hacer |
|---|---|---|
| `bibliotecas_de_hidratos` | **No** | Contenido del entrenador; el atleta no tiene permisos |
| Copia de la biblioteca en `entradas.parametros` del informe | No (es contenido del entrenador dentro del informe) | Se borra con el informe (purga de siempre) |
| `informes_carrera.biblioteca_id` | No (qué material se usó) | Ídem |
| «Combina tus ideas» (qué ideas toca) | **Sí, si saliera**: revela lo que piensa comer | **Solo en memoria del dispositivo**, como la calculadora (C8): sin red, sin storage, sin URL, fuera de todo `<form>` |
| Filtro «oculta lo que no tomas» | **Sí, y sensible si saliera**: puede dejar deducir una alergia, una intolerancia o una dieta religiosa o vegana (art. 9.1) | **Solo en memoria**: ni `localStorage`; no se precarga de nada; no va al chat |
| El chat con las ideas en su contexto (B3) | Las ideas no son del atleta; la pregunta sí, como hoy | Igual que hoy: puerta de salud antes de guardar, IA solo con adultos (R-21, R-24) |

**No hace falta consentimiento nuevo ni versión nueva de `salud` ni de la política** por las bibliotecas: basta
la información del informe (TEXTOS §4.6). La política de Nexo no cambia mientras no haya firma (§7.3).

### 7.2 El entrenador como autor de contenido

- Las bibliotecas llevan `coach_id` y su contenido. Es el uso de la plataforma por el entrenador: cabe en la
  actividad de los titulares **«Cuentas de entrenador»** (`registro-de-actividades.md`, registro B; art. 6.1.b),
  ampliando sus datos con «contenido que crea el entrenador (bibliotecas de ideas)». Se propone en
  [`REGISTRO.md`](REGISTRO.md) §2.4.
- Si el entrenador borra su cuenta, sus bibliotecas se borran (cascada). Los informes ya aprobados conservan su
  copia hasta su propia purga.

### 7.3 El dietista-nutricionista que firme (solo con el interruptor a 1)

Su nombre, colegio, número y la fecha son **datos personales de un tercero** que además se publican en los informes.
Con el interruptor a 0 **no se pueden escribir** (A4). Para encenderlo:
- **base**: el contrato con él (art. 6.1.b);
- **información**: en el propio contrato (art. 13), incluido que su nombre y número salen en los informes;
- **conservación**: la de la biblioteca y la de cada informe que la copie;
- **comprobación**: su colegiación, en el registro público de su colegio, con una captura fechada.

### 7.4 Pablo es cotitular de la plataforma

Pablo Antonio Candela Córcoles es **uno de los dos cotitulares** y, por tanto, **coencargado** del tratamiento de
todos los entrenadores (`registro-de-actividades.md`; [`CONTRATO-ENCARGADO.md`](CONTRATO-ENCARGADO.md)). Eso tiene
dos consecuencias:

1. **La frase «no ve datos de nadie» no es verdad de su papel de cotitular.** Lo que sí es verdad, y es lo que dice
   el encargo, es que **como autor** no recibe ni necesita datos de atletas, y que no puede usarlos para su propio
   trabajo de nutrición: eso le haría **responsable** (art. 28.10; cláusula 3 del encargo, «no los usa para fines
   propios»). Si el dueño quiere que la frase amplia sea cierta, **tiene que quitarle el acceso a producción**
   (Supabase, Vercel, registros) y decirlo por escrito: es una decisión del dueño, no un hecho.
2. **Su aportación de contenido no crea un papel nuevo**: ni encargado aparte ni corresponsable. Lo que aporta es contenido; no
   decide fines ni medios del tratamiento de los atletas.

## 8. Propiedad intelectual y licencias (TRLPI, leído hoy)

| Material | Qué protege la ley | Veredicto | Condición |
|---|---|---|---|
| **Cifras de USDA FoodData Central** (hidratos por 100 g, porciones, `fdc_id`) | Hechos: no son obra (art. 10.1). La base de USDA es CC0 / dominio público | **Libre**, con la atribución recomendada (`ATRIBUCION_USDA`) | CB14 |
| **Nombres en inglés** de USDA | Parte de la base CC0 | Libres | — |
| **Traducciones al español de Pablo** (`traducciones_usda_es.csv`) | **Art. 11.1.º**: las traducciones son obra derivada **si son originales** (art. 10.1). Un nombre corto y descriptivo («arroz blanco, grano largo, crudo») apenas tiene originalidad; pero **el conjunto** de miles de nombres puede estar protegido como colección (art. 12.1) o, si hubo **inversión sustancial** en obtenerlo o verificarlo, por el derecho *sui generis* (art. 133.1) | **Es trabajo del propio equipo (Pablo, cotitular): no hay un tercero que licencie.** Se usan como fuente de `nombre_es` (`docs/specs/nutricion/datos/traducciones-usda-es.csv`, por `fdc_id`), con el glosario propio de respaldo para lo que no cubren. Las cifras siguen saliendo solo de los ficheros oficiales de USDA | CB15 (cerrado 3-dic) |
| **Su selección y limpieza** del subconjunto (`kb/alimentos/food_items.csv`: categorías, `calidad`, `cho_usda_incluye_fibra`) | La **verificación** es una de las inversiones que protege el art. 133.1; al ser trabajo del propio equipo (Pablo, cotitular), no hace falta su permiso | **El subconjunto y las cifras se sacan de la descarga oficial de USDA** (comprobable), no de su CSV, y los criterios (hidratos disponibles, fibra) los aplicamos nosotros | CB15 (cerrado 3-dic) |
| **Datos de fabricante** (37 filas + 76 correcciones, con URL y fecha) | Cada cifra es un hecho de etiquetado (art. 10.1). La **compilación verificada** puede tener *sui generis* (art. 133.1) | **Ya no espera a ninguna licencia**: es trabajo del propio equipo (Pablo, cotitular). Cada producto entra como candidato `verificado = false` hasta que el entrenador lo confirme contra la web o la etiqueta del fabricante | CB15 (cerrado; A2 desbloqueado) |
| **Fichas de evidencia** (`claims.jsonl`) | Los datos y las ideas de un estudio no se protegen; su **redacción** sí (art. 10.1) y su **compilación** puede (arts. 12.1 y 133.1) | **Solo como contraste en `docs/`** (decisión 3), citando **la fuente primaria** con citas cortas (art. 32.1). No se copia su texto. **Nunca** en el RAG ni a la IA | CB16 |
| **Texto completo de los 219 papers** de su paquete | Copyright de cada editorial o autor (licencias CC BY, BY-NC, BY-NC-ND…, sin recoger en su manifiesto) | **Fuera.** Pablo no puede licenciar lo que no es suyo; la carta lo excluye | CB16 |
| **BEDCA** | Sus condiciones de uso exigen autorización expresa para el uso comercial (VALIDACION-PLAN-COMIDAS §7) | **Fuera** hasta la autorización de AESAN (C14, DU-17); la carta excluye cualquier dato derivado de BEDCA | C14 |
| **Open Food Facts** | ODbL: atribución y *share-alike* de la base derivada | **Fuera en bloque** | — |
| **Ideas y raciones que escribe el entrenador** | Son suyas. Las usa en su servicio | El entrenador las publica en sus informes; no hace falta más | — |

## 9. R13 «después de meta» (decisión 2)

- **Dentro de «una carrera»**: es la primera hora tras su meta, no la semana siguiente ni un plan de recuperación.
  **Amplía C4** de VALIDACION-PLAN-COMIDAS de «carga + desayuno del D0» a «carga + desayuno del D0 + primera hora
  tras la meta».
- **Qué puede decir**: una línea general («come algo con hidratos y bebe en la primera hora; si vuelves a entrenar
  o competir en menos de 8 horas, que no se te pase») y **dos ideas de la biblioteca**, como en la tabla.
  La evidencia la resume A7 antes (AND/DC/ACSM 2016: la recarga rápida solo importa con menos de 8 h hasta la
  siguiente sesión).
- **Qué no puede decir**:
  - **proteína**, ni en gramos ni como «añade proteína» (X1; nivel 2 de §3.3 del plan);
  - **g/kg o g/kg/h** calculados en el servidor (C7); la persona no da su peso;
  - **cantidades de bebida**: ni litros ni «repón el 150 % del peso perdido». Esa regla exige pesarse antes y
    después (peso al servidor o al texto) y empuja a beber, contra H-04 y R-02. **Bebida, solo en texto general**:
    «bebe según la sed»;
  - «recuperación muscular», «evita lesiones», «previene»: C13 (RD 1907/1996 art. 4; MDR).
- **Menores**: la sección no se muestra (X9); se quedan las líneas generales de siempre.
- **Veredicto:** **sí**, con CB12.

## 10. La firma de un dietista-nutricionista y el interruptor (§3.3 del plan)

| Función (tabla §3.3 del plan) | Veredicto hoy |
|---|---|
| Biblioteca de ideas de hidratos (carga, desayuno del D0, después de meta), del entrenador | **Guía general: sí**, con §11 |
| Asignarla a un informe y verla en la revisión del motor único | **Sí** |
| Combinar ideas y escalar con el peso, en el dispositivo | **Sí**, con CB10 y C8 |
| Productos de fabricante en el catálogo | **Sí** como hoy (`verificado`), y **los de Pablo** entran como candidatos `verificado = false` (§8) |
| Comida completa con proteína y grasa; recuperación con proteína (nivel 2) | **No se valida hoy.** La LOPS permite a un dietista-nutricionista hacer alimentación «de grupos de personas» (7.2.g), así que una biblioteca genérica firmada **puede** ser el camino; pero es esquema nuevo y cruza X1–X2: **validación nueva** cuando haya firmante |
| Bibliotecas de días de entreno (nivel 2) | Ídem |
| Kcal y macros diarios, periodización, Temporada (nivel 3) | **Fuera**: responsable profesional, historia clínica (LOPS 4.7.a), base del art. 9.2.h y contrato |
| Asistente de IA de nutrición | **Fuera**; con el nombre «nutricionista», **prohibido** (CP 403.2, LCD 5.1.g) |
| Check-in, REDs, peso en el servidor, analíticas, suplementos | **Prohibido** (MDR, RGPD art. 9, X4–X7) |
| Menores | **Prohibido** (X9) |

**El interruptor `nutricion_firma_dn_activa`:**
- **A 0 (hoy):** las cuatro columnas de firma no se pueden escribir (la base lo impide); el informe no nombra a
  ningún dietista salvo en la derivación. **Bien.**
- **A 1:** solo lo pone el dueño, y solo con **DU-18 cerrado**: contrato firmado con un dietista-nutricionista
  colegiado, colegiación comprobada con captura fechada, y el texto exacto de TEXTOS §4.6 (que diga que son ideas
  generales y no una consulta). La firma **se borra al editar** la biblioteca: una línea de firma que ya no describe
  lo que firmó sería engañosa (LCD 5.1.g).
- **El nivel 2 no se construye detrás del interruptor.** Bien: no queda código que alguien encienda sin firma.

## 11. Las condiciones

### 11.1 CB1–CB16 (todas obligatorias; se suman a C1–C14 de VALIDACION-PLAN-COMIDAS, las 8 de AB-04 y las 6 de VALIDACION-PESO)

| # | Condición | Dónde se comprueba |
|---|---|---|
| **CB1** | **Solo hidratos en el modelo.** El tipo `Biblioteca` y la tabla no tienen campos de kcal, proteína, grasa, fibra ni sodio; `alimentos_de_referencia` tampoco. `fibra_alta` es solo una marca, nunca gramos | A1 y A3: tests sobre el tipo y la migración |
| **CB2** | **Una ración = una fuente de hidratos.** Nada de platos, guarniciones ni combinaciones con proteína o aceite | A3: validador y test |
| **CB3** | **Momentos cerrados:** los cinco de la carga, `desayuno_d0`, `desayuno_d0_liquido` y `despues_de_meta`. Nada más | A3 (enum) y A4 (CHECK) |
| **CB4** | **Validador en el borde** al guardar y al aprobar: `buscarFrasesProhibidas` con los patrones de VALIDACION-PLAN-COMIDAS §11.3; topes de tamaño; y **ninguna marca**: ni escrita a mano ni elegida del catálogo (decisión 6). Las marcas del catálogo sirven de **lista negra** | A3: test con «Maurten», con un producto del catálogo y con «menú» |
| **CB5** | **Asignación solo por defecto del entrenador y por informe.** Ninguna columna de atleta ni de grupo | A4 y A6 |
| **CB6** | **Aprobación del entrenador** antes de asignar o marcar por defecto; solo `aprobada` llega a un informe | A4 (estado) y A6 |
| **CB7** | **Copia congelada**: el informe aprobado guarda la copia en `entradas.parametros`; editar la biblioteca no lo cambia; la D-7 usa la copia | A6: test |
| **CB8** | **Las cifras siguen por código.** La biblioteca solo cambia los ejemplos; los gramos por fila salen de R3 y R4 | A3 (`aParametros` sobre el JSON = lo de hoy) y A6 (`trazabilidad.test.ts`) |
| **CB9** | **Vocabulario** del atleta: «ideas de tu entrenador», «ejemplos». Nunca «tu dieta», «tu menú», «plan nutricional», «tu biblioteca». En la pantalla del entrenador, «Ideas de hidratos» o «biblioteca de ideas» | A5, B2 y TEXTOS §4.6 |
| **CB10** | **«Combina tus ideas» solo en memoria**: sin red, sin storage, sin URL, fuera de todo `<form>`, sin «guardar», sin chat ni analítica. Si la suma pasa del rango, se enseña el número sin «come menos» ni «te sobra» | B1: el test de la calculadora, ampliado |
| **CB11** | **El filtro «oculta lo que no tomas», solo en memoria** y sin precargarse de nada (deja deducir dieta, alergia o religión) | B1: el mismo test |
| **CB12** | **R13**: línea general + dos ideas; solo hidratos y bebida; sin proteína, sin g/kg, sin cantidades de bebida, sin «150 %», sin «recuperación muscular»; no a menores | A7: tests y `frases-prohibidas` |
| **CB13** | **Firma**: interruptor a 0 hasta DU-18; con él a 0 la base no deja escribir la firma; editar la biblioteca la borra; la línea, solo el texto de TEXTOS §4.6 | A4 (migración y test) y B2 |
| **CB14** | **Atribución de USDA** en la pantalla de la biblioteca y al pie de la tabla del informe; «aprox.; manda la etiqueta» | A5 y B2 |
| **CB15** | **Lo de Pablo es trabajo del propio equipo (Pablo, cotitular) (decisión del dueño, 3-dic): no necesita licencia ni firma.** Sus traducciones entran como fuente de `nombre_es` y sus datos de fabricante como candidatos `verificado = false`; las cifras de alimentos salen de la descarga oficial de USDA. **Se mantienen las licencias de las fuentes EXTERNAS que él compiló:** BEDCA exige la autorización escrita de AESAN (DU-17), USDA es CC0 y Open Food Facts ODbL (atribución y compartir igual). **Nunca** se le cita como «nutricionista» ni «dietista» | A1 y A2; DU-17; DU-19 (cerrada) |
| **CB16** | **Fichas de evidencia solo como contraste en `docs/`**, citando la fuente primaria con citas cortas; nunca en el RAG, la IA ni el informe; ningún texto completo de papers | Revisión de `docs/investigacion/*` |

### 11.2 Lo que esto cambia en los paquetes del plan (§4 del plan)

| WP | Efecto |
|---|---|
| **A1** | **Cambia la fuente**: el subconjunto sale de la **descarga oficial de USDA** (SR Legacy 2018-04 y Foundation 2026-04, CC0), no de `kb/alimentos/food_items.csv`; `nombre_es` lo traducimos nosotros; los criterios de hidratos disponibles y de fibra los aplicamos nosotros. Los nombres de Pablo (trabajo del propio equipo (Pablo, cotitular)) entran como fuente de `nombre_es`, con el glosario propio de respaldo. **Sin esto, A1 no puede cerrarse tal como está escrito** |
| **A2** | **Desbloqueado** (3-dic): trabajo del propio equipo (Pablo, cotitular), sin licencia aparte. Entra como candidatos `verificado = false`, sin ninguna fila BEDCA (DU-17) |
| **A3** | «Marcas solo del catálogo» pasa a **ninguna marca** (CB4); el test añade un producto del catálogo como rechazado |
| **A5** | El editor **no** ofrece «elegir un producto del catálogo» como idea; sí «según etiqueta» con nombre genérico |
| **A7** | Bebida sin cantidades y sin «150 %»; no a menores (CB12) |
| **B1** | El filtro, sin `localStorage` (CB11) |
| A4, A6, B2, B3 | Sin cambios de alcance; cumplen CB5–CB8, CB13 y CB14 tal como el plan los describe |

## 12. Riesgo residual

**Bajo**, el mismo que el del reparto comida a comida (VALIDACION-PLAN-COMIDAS §10). Tres riesgos:

1. **Que un entrenador escriba un menú o algo de salud en una idea.** Lo cierran el modelo sin campos y el
   validador (CB1–CB4). Lo que el validador no reconozca (un texto raro pero inocuo) lo ve el entrenador al aprobar.
2. **Una denuncia del colegio** que lea la elección por informe como individualizar. Defensa documental: la misma
   biblioteca para muchos atletas, versión y aprobación guardadas, cifra por regla general, sin evaluación ni
   seguimiento.
3. ~~Usar trabajo de Pablo sin licencia.~~ **Retirado (3-dic):** es trabajo del propio equipo (Pablo, cotitular). Lo que queda es el riesgo de las fuentes externas que compiló (BEDCA), que cierra DU-17.

**Si se rompe CB1, CB2, CB3, CB5 o CB10, el riesgo pasa a medio y hay que volver a validar.** Encender el
interruptor sin DU-18 lo pasaría a **alto** (LCD 5.1.g y, si se anunciara, CP 403.2).

## 13. Los documentos que cambian (A0, hechos el 3-dic)

| Fichero | Cambio |
|---|---|
| [`CHECKLIST.md`](CHECKLIST.md) | AB-04 revalidado (reparto y bibliotecas). H-13 (licencia de la composición, pendiente de VALIDACION-PLAN-COMIDAS §11.9) y **H-14** «bibliotecas solo de hidratos». DU-17 (AESAN/BEDCA, ídem), **DU-18** «firma de un dietista-nutricionista» y DU-19 (cerrada 3-dic: trabajo del propio equipo (Pablo, cotitular), sin licencia) |
| [`EIPD.md`](EIPD.md) | **R-30** «una biblioteca o el reparto se perciben como menú». Recoge también el riesgo del reparto que VALIDACION-PLAN-COMIDAS §11.8 llamaba «R-26» (ese número ya estaba usado). R-25 amplía su alcance a la tabla escalada y a «Combina tus ideas» |
| [`REGISTRO.md`](REGISTRO.md) | §2.4: el entrenador como autor de contenido; sin datos nuevos del atleta; la firma de un tercero, solo con el interruptor a 1 |
| [`TEXTOS.md`](TEXTOS.md) | §4.6, que añade a §4.7 (las líneas del reparto, escritas el mismo día por el agente de la carga): «Los ejemplos son ideas de tu entrenador» dentro de la línea de qué es; la cita de Pablo solo con licencia; la línea de después de meta; la de «Combina tus ideas»; la de firma (condicional) y las palabras |
