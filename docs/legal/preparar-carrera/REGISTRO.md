# Preparar la carrera — actividades nuevas del registro (RGPD art. 30)

> **Borrador, 27-nov-2026. No es asesoramiento jurídico**: lo redacta un agente para que
> lo revise el abogado del dueño. Completa el registro vigente
> ([`../registro-de-actividades.md`](../registro-de-actividades.md), actividades 1-8, y
> las 9-10 propuestas en el anexo A.6 de la
> [auditoría del 10-nov](../AUDITORIA-CUMPLIMIENTO-2026-11-10.md)). **Un concepto, un
> sitio:** cuando el responsable apruebe estas filas, se copian a
> `registro-de-actividades.md` y este fichero se queda como justificación (no como un
> segundo registro).
>
> Marcas: ⚖️ **AB-nn** = lo decide el abogado · 🟧 **DU-nn** = lo decide o lo hace el
> dueño (o el responsable) · **[VERIFICAR]** = no comprobado desde el código. La lista
> completa de puntos abiertos está en [`CHECKLIST.md`](CHECKLIST.md) §0.
>
> Hoy **no hay código** de esta función: el registro describe **cómo debe construirse**.
> Si el producto se construye distinto, este registro deja de ser cierto.
>
> **Revisión del 29-nov-2026 (validación SIN abogado, decisión del dueño:
> [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §4, §5, §6, §7, §9 y §10).** Ya hay código y
> esto lo describe: Anthropic es **Anthropic Ireland, Limited** (subencargado) con envío a
> **Anthropic, PBC** por **cláusulas tipo, módulo 3** (no DPF); cafeína y productos del
> catálogo **no son salud**; el **chat de Nexo** tiene la puerta de salud **antes de
> guardar** (se guarda «[pregunta de salud]»), IA **solo con 18 o más**, aviso antes de la
> primera pregunta y marca legible por máquina, y **el entrenador lo lee** desde que su
> atleta acepta `terminos-2026-11-29.1` (decisión P-2; migración 20261129130000). La
> política de Nexo lo publica en `privacidad-2026-11-29.1`, apartado 14 (P-4).
>
> **Revisión del 30-nov-2026 (formulario sin correo, [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md)
> §12).** Sin doble confirmación ni correo obligatorio: la petición queda en firme y la persona se
> lleva en pantalla su **enlace personal** (solo su huella en la base). Hoy **no se envía ningún
> correo** (Resend sin uso). La actividad 12 guarda el contacto **aparte**
> (`destinatarios_comerciales`) y **sin verificar** no recibe nada. Cambian las actividades 11 y
> 12, §2.1 (correo), §3 (correo) y §4.
>
> **Revisión del 1-dic-2026 («mi hotel», [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §13).** La
> persona (o, en Nexo, su entrenador) puede decir **dónde duerme la noche antes**: se guarda **solo
> un punto con 3 decimales** (~100 m) en `respuestas.hotel`, nunca el texto; el texto se busca en
> **Nominatim** (Fundación OpenStreetMap, Reino Unido), que es **destinatario**, no encargado.
> Cambian las actividades 11 y 13, §2.1 (fila nueva y lista de «no preguntar»), §2.3 y §3. Política
> de Nexo `privacidad-2026-12-01.1`.
>
> **Revisión del 3-dic-2026 (reparto comida a comida y bibliotecas de ideas de hidratos;
> [`VALIDACION-PLAN-COMIDAS.md`](VALIDACION-PLAN-COMIDAS.md) y [`VALIDACION-BIBLIOTECAS.md`](VALIDACION-BIBLIOTECAS.md)).**
> **Sin datos nuevos del atleta.** El reparto usa lo que ya había; las ideas de cada fila son **contenido del
> entrenador**. §2.4 nueva; las actividades 11 a 13 no cambian de finalidad, base ni plazos.
>
> **Revisión del 4-dic-2026 (textos definitivos; [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §14.7
> y §18).** Sin datos, fines, bases ni destinatarios nuevos. Los textos públicos quedan definitivos
> (sin «borrador»): las pruebas de la actividad 11 se guardan desde hoy con `pc-condiciones-2026-12-04.1`
> o `pc-cond-auto-2026-12-04.{1,2}` (y `-c` con el campo del correo), y las de la 12 con
> `pc-nexo-2026-12-04.1`; las anteriores no se reescriben. La información al interesado va por capas
> (art. 11 LOPDGDD): una línea en el formulario y la completa en su página.
>
> **Revisión del 4-dic-2026 (pc-reglas-1.5; [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §17).**
> **Sin datos nuevos.** Dos respuestas que ya se recogían pasan a USARSE, para la misma finalidad
> (el plan): los hidratos que ya toma en entrenos limitan la banda del día de la carrera a lo
> practicado + un escalón y dicen cuántas semanas entrenarlo para subir; la sesión más larga
> (solo la pone el entrenador) da un aviso si se queda corta para el tiempo previsto. §2.1
> dice ahora, dato a dato, **para qué se usa** (minimización, art. 5.1.c). Ningún texto
> publicado cambia de versión.

## 0. Lo que cambia respecto a lo que ya hay

| Antes (registro vigente) | Con «Preparar la carrera» |
|---|---|
| Solo se tratan datos de **atletas con ficha** (relación de entrenamiento) | Se tratan datos de **cualquier persona** que rellene una página pública, **sin cuenta** |
| «No hay comunicaciones comerciales» (auditoría, L-04) | El entrenador **enviará comunicaciones comerciales** a quien lo pida (LSSI art. 21) |
| «Gratuito y sin ánimo de lucro; tus datos no se usan para ganar dinero» (política §1 y §4) | Captar clientes para el entrenador **es actividad económica**. Esas frases dejan de ser ciertas tal como están (⚖️ **AB-02**) |
| La IA recibe datos de atletas conocidos | La IA redacta un informe para desconocidos: **solo** recibe datos de la carrera y cifras ya calculadas, nunca identidad ni salud (§2.3) |

## 1. Quién es quién

| Papel | Quién | Nota |
|---|---|---|
| **Responsable** (art. 4.7) | **El entrenador**, Borja Langarica Gines (`RESPONSABLE_NOMBRE` de `entrenos-atleta/lib/legal/titular.ts`) · contacto `oficiososia@gmail.com` · NIF y domicilio: [POR COMPLETAR] | Decide para qué se piden los datos: darles el informe y, si lo aceptan, ofrecerles sus servicios. Es coherente con el reparto vigente (`../README.md`) |
| **Encargados** (art. 28) | Los dos co-titulares (OficiosOsIA) | Operan la página, el motor de reglas, la IA y los envíos **por cuenta del entrenador**. Hay que **ampliar el contrato de encargo** con estas actividades (🟧 **DU-07**) |
| **Subencargados** | §3 | Varios **están por elegir** (correo, protección contra bots) |

⚖️ **AB-01 — ¿Responsable único o corresponsables?** Si los titulares usan también la
página para su propio producto (enseñar la plataforma, captar entrenadores, medir uso
para mejorarla), para esa parte dejarían de ser encargados (art. 28.10) y habría
corresponsabilidad (art. 26) con un acuerdo escrito y su resumen en la política. Este
borrador supone **responsable único = el entrenador**. Si se elige otra cosa, cambian
este registro, los textos y el contrato.

## 2. Las actividades nuevas (registro A, del responsable)

### Actividad 11 — Informe de preparación de carrera desde la página pública

| Campo (art. 30.1) | Contenido |
|---|---|
| **Finalidad** (30.1.b) | Preparar para quien lo pide un informe para **una** carrera de 2027 (descripción y reglamento, avituallamientos, hidratos por hora, bandas de hidratación, plan de los días previos, ritmos), que el entrenador **revisa y aprueba**, darlo en el **enlace personal** de la persona (30-nov; antes, «enviar en PDF») y **actualizarlo a 7 días de la carrera** con la previsión del tiempo. {Cuando haya enviador:} avisar por correo de que está listo, solo si lo pide |
| **Base jurídica** | **Art. 6.1.b**: la persona pide el informe y se le da (servicio gratuito solicitado; Directrices EDPB 2/2019, §§ 30-33 sobre servicios pedidos por el interesado). El peso no se recoge (DU-01 cerrado). La actualización D-7 forma parte del servicio pedido y se puede quitar (TEXTOS §1.2). El aviso por correo (casilla (a)) también es servicio, no consentimiento, y **hoy no se ofrece** (`VALIDACION-DATOS.md` §12.2) |
| **Interesados** (30.1.c) | Personas de **14 años o más** que rellenan la página (LOPDGDD art. 7.1); no tienen por qué ser atletas del entrenador |
| **Datos** (30.1.c) | Ver la tabla §2.1. Mínimo (30-nov): carrera, objetivo (tiempo o nivel), nivel de entrenamiento reciente en bandas, hidratos que ya tolera en entreno (en bandas), cafeína y productos, declaración de edad, la **huella** del secreto del enlace personal y la huella de la IP (límites). **El correo, solo** si marca (a) (cuando exista); si no, un relleno no enrutable (`p<32 hex>@sin-correo.invalid`) que no es dato personal. Sin nombre. **1-dic:** si lo da, **dónde duerme la noche antes** como un punto a ~100 m (nunca la dirección). **Datos de salud: ninguno** |
| **Datos derivados** | Las cifras del informe (hidratos/h, banda de hidratación, ritmos por tramo, plan de días previos) y el PDF. Es **elaboración de perfiles** en el sentido del art. 4.4 (evalúa aspectos de la persona para adaptarle la pauta), **sin decisiones automatizadas** con efectos jurídicos o similares (art. 22 no aplica: es una recomendación que la persona sigue o no). Se informa igual (LOPDGDD art. 11.2) |
| **Destinatarios** (30.1.d) | Nadie fuera de los encargados y subencargados de §3, salvo, **1-dic**, el **texto** del alojamiento si lo escribe, que va sin nada de la persona a **Nominatim** (Fundación OpenStreetMap), destinatario con fines propios (§3). **No se ceden.** El entrenador ve sus expedientes en Competiciones («Solicitado», carrera, respuestas, fecha, estado); **no** ve el correo de (a) (solo «aviso por correo: sí/no», art. 25.2) ni el `comercial_id`; el peso no existe (DU-01) |
| **Transferencias** (30.1.e) | EE. UU.: Vercel, Supabase (empresa) y Anthropic. El proveedor de correo (Resend), **hoy sin uso** (30-nov): entra cuando se active. **Anthropic** (la IA del informe y del chat): se contrata con **Anthropic Ireland, Limited** (Irlanda) y el envío a **Anthropic, PBC** (EE. UU.) va con las **cláusulas tipo** (Decisión (UE) 2021/914, **módulo 3**, de encargado a encargado) de su DPA de 24-2-2025, que **no** invoca el DPF (`VALIDACION-DATOS.md` §4). Para el resto: DPF (Decisión (UE) 2023/1795) si está adherida o cláusulas tipo **[VERIFICAR cuál por proveedor]**. A Anthropic **no** van datos identificativos (§2.3). **Reino Unido** (Nominatim, 1-dic): decisión de **adecuación** (art. 45), renovada hasta el 27-12-2031 |
| **Conservación** (30.1.f) | Petición y PDF: **hasta 30 días después de la carrera**, y **nunca más de 12 meses** desde la petición (art. 5.1.e); el correo de (a), con la petición. ~~Petición **sin confirmar** el correo: **72 h**~~ (30-nov: ya no hay peticiones sin confirmar). La página solo ofrece carreras de los próximos 11 meses, para que la D-7 llegue siempre dentro del plazo. Prueba de lo aceptado: **bloqueada 3 años** tras el borrado (LOPDGDD art. 32 y plazos de prescripción de los arts. 72-74; mismo criterio que la política §9) ⚖️ **AB-07** |
| **Seguridad** (30.1.g, art. 32) | §4 |

#### 2.1 Los datos del formulario, uno a uno

| Dato | ¿Salud? (art. 4.15 y 9.1) | ¿Hace falta? | Qué hacer |
|---|---|---|---|
| Correo electrónico | No | **30-nov: No** para el informe (va en el enlace personal). Solo para el aviso de (a) y para Avisos de Nexo (actividad 12) | **Opcional**, solo si marca una casilla que lo necesita; (a) no se ofrece mientras no haya enviador (`VALIDACION-DATOS.md` §12.2). ~~Pedirlo y confirmarlo antes de generar nada~~ (27-nov) |
| Enlace personal (secreto de 64 hex) | No | **Sí**: es la llave de la persona | Solo su **huella** en la base; no se puede recuperar (art. 11.2 si se pierde) |
| Nombre | No | **No** | **No se pide** (30-nov). Antes: opcional, solo nombre de pila |
| Carrera (de la lista 2027) | No | **Sí** | De una lista cerrada (`docs/specs/preparar-carrera/datos/`), no texto libre |
| Objetivo: tiempo o nivel | No | **Sí** (ritmos) | Tiempo objetivo **o** «terminar / mejorar / competir». **Para qué (4-dic):** el tiempo objetivo da la meta y el ritmo (R7) y la duración prevista, que decide la banda de hidratos (R1), la carga (R3) y el aviso de la sesión larga (R8); el nivel («terminar / mejorar / competir») y la `experiencia` («primera vez / repite») solo eligen el calentamiento (CA) y, con los hidratos de entreno, el nivel de la carga (R3, `nivel_alto_si`). Nada más |
| Nivel de entrenamiento reciente | No | **Sí** (ritmos y plan previo) | **En bandas** (p. ej., km o horas por semana y la tirada más larga en las últimas 4-6 semanas), no el histórico. **4-dic: la página pública NO los pregunta**; solo los pone el entrenador al lanzar el informe (`components/competiciones/lanzar.tsx`). **Para qué:** la **sesión larga** (`sesion_larga_min`), para avisar si su tope no llega al 60 % del tiempo previsto (R8, `tirada_larga_min_pct`; un aviso de rendimiento, no mueve ninguna cifra). El **volumen semanal** (`volumen_semanal_h`) **no entra en ninguna cifra** (`R3.nivel_exigir_volumen` apagado, decisión del dueño del 3-dic): solo lo ve el entrenador en su revisión. **4-dic, decisión del dueño: ya no se pregunta** (fuera de `lanzar.tsx`; la clave sigue válida solo para lo ya guardado) |
| Hidratos que ya toma en entreno (en tramos) | **No** (práctica de entreno, no un síntoma; `VALIDACION-DATOS.md` §5) | **Sí** | La pregunta pública lo dice ya: «Con esto decido cuánto puedes tomar en carrera». **Para qué (4-dic, pc-reglas-1.5):** el techo de la banda de hidratos del día de la carrera (lo practicado + un escalón, R1), cuántas semanas entrenarlo para subir y si da tiempo (R2), y el nivel de la carga (R3). Nunca se pregunta por molestias |
| **Masa corporal (peso)** | **Sí, por prudencia** ⚖️ **AB-03**: el registro vigente ya lo trata como salud (actividad 2); el TJUE interpreta ampliamente las categorías especiales cuando se pueden deducir (C-184/20, *OT*, 1-ago-2022; C-21/23, *Lindenapotheke*, 4-oct-2024) y en una pauta de alimentación el peso se usa para dosificar | **No.** Los hidratos **durante** la carrera son una cantidad absoluta (g/h), no por kilo; las bandas de hidratación del brief **no** se normalizan por peso (`docs/investigacion/hidratacion-y-calor-evidencia.md` §10(a): «normalizar por peso no la cierra»). Solo lo usaría la carga de hidratos de los días previos (g/kg/día) | **No se recoge** (DU-01 cerrado, `VALIDACION-PESO.md`, 30-nov). El A4 da la carga y la comida previa en gramos y una **tabla general por kilos** (50 a 90 kg, la regla del entrenador). En el informe (Nexo y enlace personal, solo a mayores de edad) hay una **calculadora en el dispositivo**: la persona escribe su peso y su navegador multiplica la banda por kilo aprobada (R3 y R4). El peso no viaja, no se guarda, no lo ve el entrenador ni la IA: no hay tratamiento nuestro (cdo. 18; art. 25). Lo vigila un test que espía la red y el almacenamiento (EIPD R-25) |
| Edad | No (dato ordinario) | **No** para las cifras; **sí** para saber si puede dar el consentimiento | **No pedir la fecha de nacimiento.** Solo una declaración: «tengo 18 o más» / «tengo entre 14 y 17» (menos de 14: no se puede pedir, `CHECKLIST.md` E) |
| Sexo | No es categoría especial por sí mismo | **No**: en sudor y necesidades, el efecto del sexo «se disuelve al ajustar» (brief §1.8) | **No pedirlo** |
| Historial digestivo (molestias GI) | **Sí** (síntomas) | **No** tal cual. Lo útil es **cuánto hidrato ha probado ya en entreno**, que es una práctica de entrenamiento, no un síntoma (brief §7.3: «entrenar el estómago») | 🟧 **DU-02**. **Recomendado:** sustituirlo por «¿Cuántos hidratos por hora has tomado ya en entrenos? nunca / hasta 30 g / 30-60 g / más de 60 g», sin preguntar por molestias |
| Cafeína: «la quiero» / «ya la he probado» | **No** (`VALIDACION-DATOS.md` §5, AB-03 cerrado): es elección y práctica | **Sí** (la cafeína de las tomas) | No preguntar **por qué** no la quiere (palpitaciones, fármacos: eso sí sería salud). Nunca con menos de 18 |
| Productos elegidos (del catálogo) | **No**: alimentos o complementos, no medicamentos (C-21/23 no se extiende) | **Sí** (las tomas) | No van a la IA (ni nombres ni marcas) |
| Nombre libre del producto (≤ 40) | **Puede serlo** («sin gluten» deja deducir celiaquía) | Sí, para reconocerlo | Filtro de términos de salud y dieta: el nombre queda en null y la cifra sigue (`VALIDACION-DATOS.md` §11, cambio 10) |
| **Dónde duerme la noche antes** («mi hotel», 1-dic) | No (localización; para quien corre en su ciudad puede ser casi su domicilio: con prudencia) | **Opcional**: solo para los trayectos a pie y las tiendas cercanas | Plegado y vacío. El texto (nombre del alojamiento, calle y número **sin piso ni puerta**, o un enlace de mapa; ≤ 200) **no se guarda ni se registra**: se busca en Nominatim desde el servidor, acotado a ~15 km de la salida, solo si la petición sigue (casilla de condiciones), y queda **solo el punto con 3 decimales** en `respuestas.hotel` (la base lo exige: `private.hotel_valido`, migración 46). Ni IA, ni guía, ni chat; a Overpass, solo una caja de ≥ 2,4 km. Se borra con la petición (`VALIDACION-DATOS.md` §13) |

**No preguntar nunca en la página pública** (principio de minimización, art. 5.1.c, y
protección de datos por defecto, art. 25.2):

- enfermedades, medicación, embarazo, ciclo menstrual, alergias o intolerancias,
  antecedentes de golpe de calor o de hiponatremia, resultados de test de sudor, dieta
  (vegana, celíaca…): **son salud** y la pauta no los necesita; el descargo manda a un
  profesional a quien los tenga (`TEXTOS.md` §4);
- fecha de nacimiento, teléfono, dirección **postal como dato de contacto o de identidad**
  (1-dic: «dónde duermes la noche antes» no lo es; solo se guarda un punto aproximado, fila
  de arriba), DNI, club, dorsal, foto, enlaces a Strava u otras redes, ubicación del
  dispositivo;
- **ningún campo de texto libre** («cuéntanos algo más»): atrae datos de salud y
  acabaría en la IA. **Única excepción (1-dic):** el del alojamiento, que no se guarda, no
  va a la IA y solo se convierte en un punto (`CHECKLIST.md` A-01 y A-10).

#### 2.2 Las cifras no las pone la IA

Las cifras salen de **reglas** con su fuente (brief §10: bandas y no litros por hora,
silencio por debajo de unos 60 min, nada de mg de sodio personalizados, nunca empujar a
beber más). La IA solo redacta el texto alrededor. Es una medida de protección de datos
(minimización hacia el proveedor de IA, Anthropic) **y** de seguridad del contenido (EIPD, riesgos R-02 y R-03).

#### 2.3 Lo que recibe la IA, Anthropic (minimización)

| Va | No va nunca |
|---|---|
| La carrera (datos públicos del reglamento y de la organización) | Nombre, correo, IP, identificador de la petición |
| La banda de objetivo y la de nivel | Peso, edad, sexo, cualquier dato de salud, dónde se aloja (el punto de `respuestas.hotel` ni lo calculado con él; 1-dic) |
| Las cifras ya calculadas (o marcadores que se sustituyen después: preferible) | El PDF o el texto final con cifras personales |
| La previsión de la zona de la carrera (WBGT y componentes, D-7) | Nada del atleta de Nexo distinto de lo de la columna izquierda (§ actividad 13) |

En el **chat de la carrera** (Nexo, con sesión) va, además, la pregunta que escribe el atleta (texto libre, hasta 500 caracteres) y las respuestas anteriores de esa conversación (solo los pares cerrados, sin los de salud); tampoco su nombre, su correo ni su peso. Y **solo si es adulto** (`adulto === true`: la fecha de su ficha o, sin ella, el `adulto` del informe); con menos de 18 o sin saberlo, contestan reglas fijas y **nada** va a Anthropic (`VALIDACION-DATOS.md` §6). Una pregunta que la **puerta de salud** (`chat-salud.ts`) reconoce **no va a la IA ni se guarda**: la puerta va **antes** de guardar y en la base queda «[pregunta de salud]» (§5). Lo que la puerta no reconoce sí sale: riesgo **R-21** de la EIPD.

Con eso Anthropic recibe, en la práctica, **datos que no identifican a nadie por sí
solos**. Para nosotros siguen siendo datos personales seudonimizados (considerando 26;
Directrices EDPB 01/2025 sobre seudonimización); para un destinatario que no puede
reidentificar podrían no serlo (TJUE C-413/23 P, *EDPS c. SRB*, 4-sep-2025
**[VERIFICAR alcance]**). Por prudencia, Anthropic se trata como subencargado igual.

#### 2.4 La carga de hidratos y las ideas del entrenador (3-dic)

| Pieza | ¿Dato del atleta? | Qué se apunta |
|---|---|---|
| **Reparto comida a comida** de la carga (R3, R4) | Usa la hora de salida, la oleada, la duración (`tiempo_objetivo_min`), `hidratos_entreno_g_h`, `experiencia` y el tramo de edad: **ya estaban** (§2.1) | Misma finalidad y base de la actividad 11 (y 13). Sin datos nuevos. Menores sin reparto (`REPARTO_SOLO_ADULTOS`) |
| **Bibliotecas de ideas de hidratos** (`bibliotecas_de_hidratos`) | **No**: es contenido que escribe el entrenador | **El entrenador es autor de contenido**, no un dato tratado de sus atletas. Cabe en la actividad de los titulares «Cuentas de entrenador» (`../registro-de-actividades.md`, registro B; art. 6.1.b), cuyos datos pasan a ser «nombre, correo **y el contenido que crea en la plataforma (bibliotecas de ideas)**», mientras use la plataforma; se borra con su cuenta (cascada). **Cuando el responsable lo apruebe, se copia allí** |
| **Copia de la biblioteca** en la versión del informe (`entradas.parametros`) y `informes_carrera.biblioteca_id` | No (qué material se usó) | Parte del informe: se conserva y se borra con él (actividad 11: 30 días tras la carrera, máx. 12 meses) |
| **Alimentos de referencia** (`alimentos_de_referencia`, USDA) | No: datos públicos de composición | Sin datos personales; solo el entrenador los lee |
| **«Combina tus ideas»** y su filtro «oculta lo que no tomas» (Nexo) | **Sí, si salieran** (lo que piensa comer; el filtro dejaría deducir una dieta o una alergia) | **No hay tratamiento nuestro:** viven solo en la memoria de su dispositivo, sin red ni almacenamiento (cdo. 18; art. 25), como la calculadora del peso. Test que lo vigila (EIPD R-25) |
| **El chat de la carrera** con las ideas en su contexto | Las ideas no son del atleta; la pregunta sí, como hoy | Igual que §2.3: puerta de salud antes de guardar; a Anthropic solo con adultos |
| **Firma de un dietista-nutricionista** en una biblioteca (nombre, colegio, número, fecha) | No es del atleta; **sí es dato personal de un tercero**, y se publica en los informes | **Hoy no existe**: con el interruptor `nutricion_firma_dn_activa` a 0 la base no deja escribirla. Si se enciende (DU-18): base, el contrato con él (art. 6.1.b); información, en ese contrato (art. 13); conservación, la de la biblioteca y la de cada informe que la copie |

**Pablo Antonio Candela Córcoles**, parte del equipo de desarrollo y cotitular (su paquete de nutrición es
trabajo del propio equipo (Pablo, cotitular), sin licencia aparte), aporta
**contenido** (traducciones, datos de fabricante, fichas para contraste). Eso **no** le da un papel nuevo en el
tratamiento: como autor no recibe datos de atletas. Su acceso como **cotitular y coencargado** (§1) sigue regido
por el encargo, que le prohíbe usarlos para fines propios (art. 28.10; `CONTRATO-ENCARGADO.md`, cláusula 3).

### Actividad 12 — Comunicaciones comerciales del entrenador

| Campo | Contenido |
|---|---|
| **Finalidad** | Que el entrenador envíe **por correo electrónico** información sobre **sus propios** servicios de entrenamiento (planes, plazas, novedades) a quien lo haya pedido |
| **Base jurídica** | **Consentimiento** (RGPD art. 6.1.a) **y** solicitud o autorización expresa previa (**LSSI art. 21.1**). Casilla **aparte, sin marcar**, no condiciona el informe (RGPD art. 7.4; LOPDGDD art. 6.3; considerando 32; TJUE C-673/17, *Planet49*). **No** se apoya en la excepción del art. 21.2 LSSI: pedir un informe gratuito no es una «relación contractual previa» de contratación de productos o servicios similares ⚖️ **AB-06** |
| **Interesados** | Personas de **18 años o más** que marcaron «Avisos de Nexo» (`pc-nexo-borrador-2026-11-30.1`; desde el 4-dic, `pc-nexo-2026-12-04.1`; la base rechaza 14-17). **30-nov:** el correo **no se verifica** al pedir; solo recibe comerciales quien lo confirme después (`VALIDACION-DATOS.md` §12.3) |
| **Datos** | En `destinatarios_comerciales`, **aparte** del informe: correo y **carrera elegida** (para escribirle de lo suyo), `correo_verificado_at` (NULL hasta confirmar) y fecha de baja; en `consentimientos`, por petición, tipo, versión, **texto literal**, fecha y retirada; en la petición, solo el puntero interno `comercial_id` (el entrenador no lo ve) para retirarlo desde el enlace. Sin nombre (30-nov). **Nunca** nivel, objetivo, peso ni nada del informe para segmentar: evita un perfilado comercial que no se ha informado (art. 21.2 y 21.3 RGPD) |
| **Destinatarios** | **Hoy ninguno: no se envía nada** (30-nov). Al activarlo, el proveedor de correo (Resend, 🟧 **DU-03/DU-04**). No se ceden. Los correos los manda el entrenador, de sus servicios; si los titulares usaran la lista para la plataforma, serían responsables de eso (art. 28.10) |
| **Transferencias** | Según el proveedor. **Recomendado: uno con servidores y empresa en la UE** para no transferir **[VERIFICAR opciones gratuitas]** |
| **Conservación** | **12 meses** desde el consentimiento (o desde su última renovación expresa), o hasta la baja si es antes (decisión del dueño). **30-nov: sin verificar, se borra con su petición** (o a los 12 meses, lo que antes) y, tras la confirmación que se le mande, a las 72 h si no confirma (`VALIDACION-DATOS.md` §12.3). Tras la baja, solo el **correo en forma de huella (hash)** en una **lista de exclusión**, para no volver a escribirle aunque reaparezca en otra petición (art. 21.3 RGPD; criterio análogo al art. 23 LOPDGDD) ⚖️ **AB-07**. Prueba del consentimiento: bloqueada **3 años** (infracción grave del art. 38.3.c LSSI, prescripción del art. 45 LSSI **[VERIFICAR literal]**) |
| **Seguridad** | §4 + baja con un toque en cada correo (LSSI art. 22.1) |

**Nota:** la **Lista Robinson** (LOPDGDD art. 23) no hace falta consultarla para quien ha
dado su consentimiento (art. 23.4), pero sí si algún día se escribiera a quien no lo dio
(que este diseño no contempla).

### Actividad 13 — Informe de preparación de carrera para atletas de Nexo

| Campo | Contenido |
|---|---|
| **Finalidad** | El mismo informe, generado desde la ficha del atleta para sus carreras (`athlete_goal_events` / `carreras`), con la misma actualización D-7 y aviso en la app |
| **Base jurídica** | **Art. 6.1.b** (relación de entrenamiento: preparar la carrera forma parte de entrenar para ella; fin compatible con el de la actividad 1, art. 6.4). El informe **no** lee `athletes.body_weight_kg` (`USAR_PESO_DEL_ATLETA = false`; **DU-10 = no**, mientras la calculadora local de `VALIDACION-PESO.md`): el consentimiento de **salud** vigente (`salud-2026-11-10.1`) no nombra la carrera ni la alimentación y no se amplía. Con su peso, la cuenta la hace su navegador y no nos llega |
| **Interesados** | Atletas con ficha |
| **Datos** | Los de la actividad 1 que el informe necesite (carrera, objetivo, nivel, ritmos y umbrales) y, si el atleta se lo dice a su entrenador, dónde duerme la noche antes como un punto a ~100 m (el entrenador lo escribe; el texto, como en la actividad 11). **Nunca el peso**: ni de la ficha ni del que escribe en la calculadora, que no sale de su dispositivo (`VALIDACION-PESO.md`) |
| **IA** | **La misma minimización que en la actividad 11**: ni nombre ni salud, **aunque el atleta haya dado `ia_salud`**. El informe no necesita la salud para redactar; así no depende de ese consentimiento |
| **Destinatarios** | Los de la actividad 1; servicio push para el aviso D-7 (actividad 7). **No** es comunicación comercial: sin ofertas ni novedades dentro (auditoría L-04 sigue en verde) |
| **Transferencias** | Las de la actividad 1 |
| **Conservación** | El PDF, hasta 30 días después de la carrera (se puede regenerar); los datos de origen, como la actividad 1 |
| **El chat «Pregúntale a tu carrera»** | **Finalidad:** resolver dudas de SU informe entregado. **Base:** 6.1.b (la misma relación). **Datos:** la pregunta (texto libre) y la respuesta, con sus citas y herramientas; la de salud, solo «[pregunta de salud]». **IA:** solo con 18 o más (si no, reglas), aviso **antes** de la primera pregunta y marca legible por máquina (`data-ai-generated` en la pantalla, `generado_por_ia` en la base; RIA art. 50). **Destinatarios:** el atleta y **su entrenador**, que lee el hilo solo desde que el atleta acepta `terminos-2026-11-29.1` (decisión P-2; RLS de la migración 20261129130000; lo anterior, no); Anthropic como subencargado. **Conservación:** 30 días desde cada mensaje (`DIAS_CHAT_CARRERA`), antes si se borra el informe o la cuenta. **Información:** política de Nexo §14 y línea fija «Tu entrenador puede leer esta conversación» |

**Si un atleta de Nexo usa la página pública**, su petición se trata como la de
cualquiera (actividad 11): **no se cruza** con su ficha (criterio 8 de la lista de la
AEPD: combinar registros de tratamientos distintos).

## 3. Encargados y subencargados que entran o cambian

| Proveedor | Qué hace aquí | Datos que recibe | Dónde | Contrato | Garantía de transferencia | Estado |
|---|---|---|---|---|---|---|
| **Supabase** | Peticiones, consentimientos, lista de exclusión, PDF en almacenamiento privado | Todos los de la actividad 11-12 | Región del proyecto **[VERIFICAR]** (se da por `eu-west-1`); empresa de EE. UU. | DPA de Supabase | DPF o cláusulas tipo **[VERIFICAR]** | ❌ Sin aceptar (ya pendiente, `../PENDIENTE-DUENO.md` §1) |
| **Vercel** | Página pública, funciones (Dublín, `dub1`), cron de la D-7 y de la purga | Tráfico, IP, cabeceras | Funciones en Dublín; empresa y red de EE. UU. | DPA de Vercel | DPF o cláusulas tipo **[VERIFICAR]** | ❌ Sin guardar copia (ya pendiente) |
| **Anthropic Ireland, Limited** (API de Claude), que usa a **Anthropic, PBC** | Redacta el texto del informe (también el de la D-7 y el de la guía en PDF) y las respuestas del chat de la carrera (solo con adultos) | Solo §2.3 (sin identidad ni salud) y, en el chat, la pregunta del atleta que no es de salud | Irlanda (contrato) y EE. UU. (Anthropic, PBC) | Condiciones comerciales (17-6-2025: §B no entrena con los datos; borra a los 30 días salvo abuso) y DPA (24-2-2025) | **Cláusulas tipo 2021/914, módulo 3**; **no** DPF (su DPA no lo invoca y no consta adherida) | 🟧 Falta que el dueño confirme la **cuenta comercial** de la Consola (factura de Anthropic Ireland), guarde en PDF condiciones y DPA con su fecha, y pida o descarte la retención cero (`VALIDACION-DATOS.md` §11, cambio 15; `CHECKLIST.md` J-09) |
| **Proveedor de correo transaccional** (~~confirmación, informe, D-7~~; 30-nov: el aviso de (a) y la confirmación de Avisos de Nexo; **3-dic (55): el aviso «ya está listo»**) | Enviaría los correos del servicio | Correo, nombre de la carrera y, **desde el 3-dic, en el aviso «ya está listo» (solo 18+), el enlace personal** (VALIDACION-DATOS §16.1); nunca el informe. Hasta enviarlo, correo y enlace se guardan **cifrados** aparte (`private.informes_avisos_listo`) y se borran al enviar | **Resend** (elegido el 28-nov, EE. UU.) 🟧 **DU-03** | Su DPA | DPF o cláusulas tipo **[VERIFICAR]** | ⚪ **Sin uso (30-nov): no recibe ningún dato**, no se nombra en la primera capa ni en la política hasta activarlo (`VALIDACION-DATOS.md` §12.7). **Hace falta un dominio** (SPF, DKIM, DMARC): hoy no hay |
| **Proveedor de correo comercial** | Enviaría las comunicaciones del entrenador y gestionaría las bajas | Correo y carrera (sin nombre, 30-nov) | El mismo, Resend 🟧 **DU-04** | Su DPA | Como el anterior | ⚪ Sin uso (30-nov) |
| **Protección contra bots** | Distinguir personas de robots en el formulario | IP, señales del navegador | **Vercel BotID** (Basic, sin widget ni cookies de seguimiento; decisión D1 del dueño, `lib/preparacion-carrera/anti-bots.ts`), ya subencargado | DPA de Vercel | Como Vercel | ✅ Nombrado en la política de Nexo §12 (29-nov); exento de consentimiento (LSSI 22.2, seguridad del servicio pedido, `VALIDACION-DATOS.md` §8) |
| **Open-Meteo** | Previsión de la zona de la carrera (D-7) | La coordenada **de la carrera** y la fecha; **ningún dato de la persona** | Suiza | Sus condiciones; clave de pago (`OPEN_METEO_API_KEY`) **[VERIFICAR]** | Adecuación (art. 45); de todas formas no son datos personales | ✅ si la clave está puesta |
| **Servicios push** | Aviso D-7 en Nexo (actividad 13) | Lo de la actividad 7 | EE. UU. | Sus condiciones | — | Ya existente |
| **Nominatim** (Fundación OpenStreetMap, *company limited by guarantee*, Inglaterra y Gales, n.º 05912761) · **1-dic** | Convertir el nombre o la dirección del alojamiento en un punto | El **texto** escrito, desde nuestro servidor (nuestra IP y User-Agent); nada de la persona | Reino Unido y Países Bajos, copias en la UE (su política de privacidad, 25-1-2026) | **Ninguno: no es encargado**, es **destinatario** con fines propios (registra el uso y puede analizar las búsquedas, por interés legítimo). Su política de uso: 1 petición/s, sin autocompletar, «no datos personales» | **Adecuación** del Reino Unido (art. 45; renovada hasta el 27-12-2031, IP/25/3059) | ✅ Nombrado en la primera capa y en la política de Nexo §6 y §14 (`VALIDACION-DATOS.md` §13) |
| **Overpass** (servidores públicos de OpenStreetMap) | Calles, supermercados y farmacias alrededor del alojamiento | Una **caja** de ≥ 2,4 km redondeada a 0,01°, nunca el punto ni nada de la persona | Según el servidor | Ninguno; no son datos personales | — | ✅ Ya en la política §6 |

## 4. Medidas de seguridad (art. 32; LOPDGDD art. 28)

Las del registro vigente (cifrado en tránsito, RLS, buckets privados, mínimo privilegio),
y además, propias de una página pública:

1. ~~**Doble confirmación del correo** antes de generar el informe o activar los comerciales.~~
   **30-nov:** sin doble confirmación; **enlace personal** (secreto de 64 hex, solo su huella
   guardada) como única llave; **nada comercial** a un correo sin verificar
   (`correo_verificado_at`).
2. **Protección contra bots, límites por IP y por correo** y un tope diario de informes y
   de gasto en la IA (también es una medida de disponibilidad). **30-nov, más estrictos:**
   por IP 3/hora y 6/día; global 30/hora y 120/día; por correo 3/día si hay correo.
3. El formulario escribe por **una función del servidor que valida** (no una inserción
   abierta a `anon`); la tabla de peticiones con RLS sin lectura pública.
4. El PDF, en **almacenamiento privado**; se entrega con un **enlace aleatorio** (no
   adivinable) que caduca; el correo **no** lleva datos del informe en el cuerpo ni
   adjuntos. **30-nov:** el informe solo se ve en el enlace personal; un aviso por correo,
   si llega a existir, no lleva ese enlace.
5. **Registros técnicos sin contenido**: ni el cuerpo del formulario ni el texto de la IA
   en los logs; la IP, solo truncada o con huella y solo lo que dure el límite de
   peticiones.
6. **Purga diaria** (el cron RGPD existente, `/api/cron/rgpd`) con los plazos de §2.
7. Acceso del entrenador a la lista de peticiones **sin** el peso (si se llegara a pedir).

Detalle y responsable de cada punto en [`CHECKLIST.md`](CHECKLIST.md).

## 5. Registro B (del encargado) — fila nueva

| Por cuenta de | Categorías de tratamiento | Subencargados | Transferencias | Medidas |
|---|---|---|---|---|
| Borja Langarica Gines | Actividades 11, 12 y 13 | Supabase, Vercel (también BotID), Anthropic, servicios push; Resend **cuando se active** (30-nov: sin uso); sin datos personales: Open-Meteo y Overpass; **no subencargado sino destinatario**: Nominatim (1-dic) | EE. UU. con DPF o cláusulas tipo **[VERIFICAR por proveedor]** | §4 |

## 6. Delegado de protección de datos

Sigue sin parecer obligatorio (art. 37.1; LOPDGDD art. 34): una página pública de un
entrenador no es tratamiento «a gran escala» de categorías especiales, y menos si no se
pide el peso. Si el volumen creciera mucho (miles de peticiones al año **y** con salud),
revisarlo ⚖️ (auditoría R-15).
