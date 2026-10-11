# Revision del mockup: copiloto de individualizacion

> Fecha: 2026-06-30. Ancla: `diseno.md` y `foundation.md` (leer primero).
> Objeto revisado: `mockup/index.html` (y `diseno.md` para coherencia de modelo).
> Consolida tres revisiones expertas independientes: diseno/UX, entrenador de triatlon e interaccion/producto.

---

## 1. Veredicto global

El mockup es una base solida y datos-primero genuina. La tabla-foto densa (fase, microciclo, horas por disciplina, zonas Z1-Z8, carga plan/real y ratio) es el modelo mental correcto: se siente WKO/TrainingPeaks, no generico ni "de IA". El diferenciador real del producto (rationale citado mas diales reversibles) esta bien planteado y el mecanismo dial -> tabla recalcula de verdad (horas, zonas, ECO por semana, re-normalizando zonas a 100% en las 23 filas).

Lo que baja la nota se reparte en tres frentes, uno por revisor:

- **Diseno/UX:** accesibilidad floja (foco de teclado, ARIA, contraste, reduced-motion) y densidad mal repartida (tres columnas de zona casi vacias).
- **Entrenador:** incoherencias fisiologicas que un coach detecta en 10 segundos y que matan la confianza (distribucion de zonas no propia de Ironman, "ratio carga" sin definir, diales con fisica inventada que ignora los invariantes del propio diseno), mas columnas clave que faltan (TSB/forma, long ride/long run, ACWR por fila).
- **Interaccion/producto:** los diales pisan ediciones manuales sin rastro ni aviso, no hay estado visual "editado a mano", y el scroll horizontal entierra la seccion de carga.

### Puntuacion

| Revisor | Puntuacion |
|---|---|
| Diseno / UX | 82 / 100 |
| Entrenador de triatlon | No numerica; "buena base, no lo construiria tal cual sin corregir los P0" |
| Interaccion / producto | No numerica; base valida con un P0 estructural (diales destruyen ediciones) |
| **Media de referencia** | **~80 / 100** (anclada en la unica nota numerica; los otros dos coinciden en "buena base, bloqueada por P0 concretos") |

Consenso: no se construye el motor encima de este mockup sin resolver antes los P0. Hay coincidencia entre los tres revisores en que el corazon del producto (dial/propuesta -> tabla) es correcto, pero hoy ese bucle es una trampa para el coach (pisa su trabajo) y no se fia de la foto (zonas y carga incoherentes).

---

## 2. Lo que FUNCIONA y hay que conservar

Acuerdo unanime en mantener:

- **Las columnas nucleo de la tabla:** Fase / Tipo (microciclo carga:descarga) / H.plan vs H.real / NAT-BIK-RUN / Z1-Z8% / TSS-ECO plan vs real / Ratio. Es el modelo correcto (TrainingPeaks ATP + PMC).
- **El mecanismo dial -> tabla.** Mover diales recalcula horas/zonas/ECO por semana y re-normaliza zonas a 100%. Es real y creible, no decorativo.
- **Edicion inline** con delta de impacto visible.
- **Toggle ECO/TSS** y zonas colapsables.
- **Estados de flujo** ya presentes: guardado, microciclo activo, propuesta, revertir.
- **Panel de individualizacion:** umbrales con fecha y frescura, limitador, ramp rate vs tolerancia. Es justo lo que se le pide a una herramienta pro y lo que diferencia frente a TP/TrainerRoad/Intervals.
- **Taper coherente en intencion:** sem 22 baja a 6h pero conserva Z4/Z5 (mantener intensidad, bajar volumen). La logica es buena; solo falta hacerla legible (ver P2).

---

## 3. Punch list priorizada

Items fusionados entre revisores. La columna "Fuente" indica que revisores lo senalaron (UX = diseno, COACH = entrenador, PROD = interaccion). Donde dos revisores apuntan a lo mismo desde angulos distintos, se unifica en un solo item.

### P0 — Bloqueantes (rompen confianza o destruyen trabajo)

**P0.1 — Los diales pisan las ediciones manuales sin rastro ni aviso.** (Fuente: PROD)
`applyDialsToTable()` reescribe TODOS los valores desde `ORIGINAL_WEEKS` cada vez que se mueve un dial. Si el coach edito a mano (p.ej. 5,5h en bici sem 10) y luego toca un dial, ese override se destruye en silencio. No hay indicacion de que valores son "del motor" vs "editados a mano", asi que el coach puede no enterarse hasta dias despues. En produccion esto es perdida de trabajo real.
- **Que cambiar:** `applyDialsToTable()` debe recalcular sobre `SAVED_WEEKS` (estado en servidor, incluyendo overrides) y no sobre `ORIGINAL_WEEKS` (estado inicial de sesion). Los diales recalculan solo lo no editado; los overrides manuales sobreviven al movimiento del dial.
- **Donde:** `mockup/index.html`, `applyDialsToTable()` y la fuente de verdad `ORIGINAL_WEEKS` / nuevo `SAVED_WEEKS`.

**P0.2 — Sin estado visual "editado a mano".** (Fuente: PROD; refuerza P0.1)
Todas las celdas usan el mismo color (`plan-val`, blanco). Los reales historicos usan verde (`real-val`). Falta un tercer estado para "este valor lo edito el coach". Sin el, el coach no puede escanear un plan de 23 semanas y saber que esta personalizado vs que sigue siendo propuesta automatica, y no sabe que puede pisar el dial.
- **Que cambiar:** introducir tres estados de celda: sin marca (valor del motor), marca sutil de override (punto o fondo levemente distinto = editado a mano y aun no pisado por el dial), check verde (valor real registrado).
- **Donde:** clases CSS de celda (`plan-val` / `real-val` / nuevo `override-val`) y el render de la tabla.
- **Nota:** P0.1 y P0.2 se resuelven juntos. Sin el estado visual, arreglar la logica no basta; sin la logica, el estado visual miente.

**P0.3 — Las zonas no cuadran con un Ironman.** (Fuente: COACH)
La fila activa (sem 8) marca Z2 44% con Z1 solo 18% y Z4 16% + Z5 10% (26% en/sobre umbral). Para IM la base aerobica (Z1+Z2) deberia rondar 75-80% del tiempo; aqui Z1+Z2 = 62% y el trabajo duro (Z4-Z6 ~29%) es propio de un 70.3 agresivo o de medio fondo, no de un IM. Z1 18% es demasiado bajo para volumen de IM. Un coach detecta esto en 10 segundos y deja de fiarse de la foto.
- **Que cambiar:** recalibrar las plantillas de zona de IM a ~75-80% aerobico (polarizado real ~80/20, no 62/29).
- **Donde:** plantillas de distribucion de zona por fase/distancia. En el motor real: `foto-fill-core.ts` (pesos de zona por fase) y la tabla canonica de `diseno.md` / `reference_modelo_horas_reparto`. En el mockup: los datos semilla de `ORIGINAL_WEEKS`.

**P0.4 — El "Ratio carga" no esta definido y se contradice.** (Fuente: COACH)
En el texto (sec 4.6) dice "Ratio carga 1.21"; en los datos `ratio = ecor/eco ~ 1.0`. No se sabe si es cumplimiento (real/plan) o ACWR. Si es ACWR, 1.21 es carga alta y deberia avisar; si es cumplimiento, el nombre engana.
- **Que cambiar:** definir y etiquetar la columna sin ambiguedad. Recomendacion del coach: separar cumplimiento (real/plan) de ACWR, anadiendo ACWR como columna propia con semaforo.
- **Donde:** definicion de la columna ratio en la tabla y su origen en datos; alinear con la nomenclatura de `diseno.md`.

**P0.5 — Los diales mueven la tabla con fisica inventada que viola los invariantes del propio diseno.** (Fuente: COACH)
`eco = eco * volFactor * (1 + intShift * 0.15)` y sumar el sobrante entero a Z2 para cuadrar a 100 produce distribuciones que rompen los invariantes declarados (suma = 1, tope HIT/semana, minimo 2% por zona). El dial de intensidad sube Z4/Z5 sin tocar `max_hit_sessions`: se pueden generar 3-4 sesiones HIT en una semana de IM sin que nada lo frene.
- **Que cambiar:** que el recalculo de los diales respete los invariantes (suma = 1, tope `max_hit_sessions`, minimo 2% por zona) en vez de volcar el sobrante a Z2. Validar el tope HIT al subir intensidad.
- **Donde:** funcion de recalculo de zonas en `applyDialsToTable()` (mockup); en el motor, el reparto de zona y el guardarrail de HIT.

**Accesibilidad bloqueante (un solo bloque P0 de a11y, Fuente: UX):**

**P0.6 — Sin foco de teclado visible.** `input.inline-edit` y varios controles usan `outline:none` sin reemplazo; diales, items de paleta, toggle ECO/TSS y celdas editables no tienen `:focus-visible`. Un coach con teclado no ve donde esta.
- **Que cambiar:** `:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }` global.
- **Donde:** `<style>`, aprox. lineas 247-258 y 369-387.

**P0.7 — Botones icon-only sin nombre accesible.** Mic y send (lineas ~1007, ~1023) solo tienen `title`; `toggle-wrap`, `cmd-btn` y celdas con `onclick` no son focusables por teclado ni tienen rol/aria.
- **Que cambiar:** `aria-label` en cada boton-icono; convertir toggles y celdas a `<button>` o anadir `role="button" tabindex="0"`.
- **Donde:** botones del dock y celdas editables de la tabla.

**P0.8 — Sin `prefers-reduced-motion`.** `@keyframes blink` (punto activo), `wave` (mic) y transiciones de toast corren siempre.
- **Que cambiar:** `@media (prefers-reduced-motion: reduce){ *{animation:none!important} }`.
- **Donde:** bloque `<style>`.

### P1 — Importante (se ve barato, o falta dato que el coach mira cada semana)

**P1.1 — "Revertir diales" borra todo sin warning y con scope ambiguo.** (Fuente: PROD; ligado a P0.1)
El boton solo aparece cuando los diales difieren del default (40/50/20). Hace `Object.assign` desde `ORIGINAL_WEEKS`, descartando tambien las ediciones inline. El label dice "Revertir diales" pero hace "revertir TODO el plan al estado inicial". Solo tiene borde ambar, sin confirmacion. Un coach que lleva 20 min ajustando semanas pierde todo.
- **Que cambiar:** separar semanticamente dos acciones. "Revertir diales" devuelve solo los sliders a su posicion y recalcula desde lo que esta en BD (incluyendo overrides). "Descartar ediciones manuales" es accion distinta, con confirmacion explicita.
- **Donde:** handler del boton revertir y `applyDialsToTable()`. Resuelto en gran parte por P0.1 (recalcular sobre `SAVED_WEEKS`).

**P1.2 — Faltan columnas clave que el coach mira cada semana.** (Fuente: COACH)
Cuatro columnas ausentes que un usuario de TP echaria en falta:
- **TSB / forma proyectada por semana.** El header muestra CTL global 72 -> 105, pero la columna que gobierna el taper es el TSB semana a semana. Sin el, no se sabe si la descarga descarga de verdad ni si se llega fresco a la A. Es la columna numero 1 que falta.
- **Long ride / long run explicitos (h).** En IM la sesion clave de la semana es la tirada/rodaje largo. No verla por fila es ir a ciegas.
- **Ramp rate por fila (delta CTL real esa semana)** con alerta al superar tolerancia. El dato ya esta en el panel; exponerlo en la tabla.
- **ACWR / ramp con semaforo por fila, separado del cumplimiento** (ver P0.4).
- **Dias/sesiones totales** por fila (hay sesiones por disciplina en datos pero no se renderiza la cuenta).
- **Donde:** nuevas columnas en la tabla; los datos de CTL/ATL/TSB y ramp ya existen conceptualmente en el panel de individualizacion.

**P1.3 — El limitador no llega a las zonas, solo a las horas.** (Fuente: COACH)
Limitador "Carrera (declarado)" con sport bias "Carrera +20%", pero el sesgo solo afecta horas globales. Si el limitador es economia de carrera, deberia empujar volumen Z2 RUN especificamente. La conexion limitador -> zona esta en el diseno (sec 2.3) pero el mockup no la demuestra.
- **Que cambiar:** que el limitador module la distribucion de zona de la disciplina afectada, no solo el reparto de horas.
- **Donde:** logica del panel de individualizacion -> recalculo de zona; en el motor, `seed-plan-volume-core.ts` (sesgo por limitador) ligado a `foto-fill-core.ts`.

**P1.4 — Contraste insuficiente en `--text3` (#6e7681).** (Fuente: UX)
4.12 sobre `--bg` y 3.52 sobre `--surface2`. Los labels de columna (Z1%..., 10px uppercase, lineas ~135-148) y los `--` (valores vacios) fallan WCAG AA (4.5).
- **Que cambiar:** subir labels de cabecera a ~#8b949e (`--text2`, pasa 6.15); los `--` a un gris algo mas claro.
- **Donde:** variables de color y labels de cabecera.

**P1.5 — Tres columnas de zona casi muertas malgastan ancho.** (Fuente: UX y COACH coinciden)
Verificado: Z8% = 0 en las 23 filas; Z7 1-2%; Z6 <=4%. Consumen ~25% del ancho y fuerzan scroll horizontal antes de tiempo.
- **Que cambiar:** fusionar Z6-Z8 en una sola columna "Z6+%" o colapsarlas por defecto; dejar Z1-Z5 donde esta la senal.
- **Donde:** cabecera y celdas de zona de la tabla. Relacionado con P1.6 (default de zonas colapsadas).

**P1.6 — Zonas colapsadas por defecto + columnas de carga visibles sin scroll.** (Fuente: PROD; complementa P1.5)
Con zonas expandidas son 8 columnas Z1-Z8 + separador antes de TSS plan/real y Ratio. En monitores de 1440px las columnas de carga quedan fuera de la viewport inicial; quien no sabe que hay scroll nunca ve el ratio plan/real. El toggle colapsar existe pero no esta activo por defecto y su label `[colapsar]` a 10px uppercase es casi invisible.
- **Que cambiar:** zonas colapsadas por defecto en pantallas <= 1600px, expandidas solo en >= 1600px. Asi la tabla cabe en 1440px mostrando Semana + Fase + Tipo + H.plan + H.real + NAT/BIK/RUN + ECO plan/real + Ratio (las 4-5 columnas que se miran el 80% del tiempo). Las zonas son contexto de diagnostico, no de supervision diaria.
- **Donde:** estado inicial del toggle de zonas y media query; visibilidad del label del toggle.

**P1.7 — La tarjeta de propuesta esta desconectada del dato y tapa lo que evalua.** (Fuente: UX y PROD coinciden)
`#proposal-card` esta fijada `position:fixed; bottom:68px; right:16px; width:480px` (linea ~502). En pantallas anchas flota en el vacio derecho, lejos de las semanas 8-12 que modifica. Con el panel de perfil abierto (340px), ocupa la interseccion y tapa exactamente las semanas 8-12 del lado derecho (zona y carga), que son las mas relevantes para juzgar la propuesta. El coach tiene que leer propuesta y tabla a la vez, pero la card bloquea lo que necesita ver.
- **Que cambiar:** anclar la card cerca del rango de semanas afectado y/o resaltar y hacer scroll-to a esas filas al abrirla. Cerrar el bucle visual dial/propuesta -> tabla, que es el corazon del producto.
- **Donde:** posicionamiento de `#proposal-card` y logica de apertura de propuesta.

**P1.8 — Estados vacios sin semantica.** (Fuente: UX)
No hay loading/skeleton ni empty-state. Las semanas futuras (8-23) muestran filas de `--` que parecen datos faltantes, no "aun sin ejecutar".
- **Que cambiar:** encabezar el bloque futuro con un separador "Planificado / Sin ejecutar" o atenuar la fila entera, no solo la celda.
- **Donde:** render del bloque de semanas futuras.

### P2 — Pulido

**P2.1 — "TIPO 3:0" / "3:1" criptico sin leyenda.** (Fuente: UX y COACH) Verificado: no existe leyenda real. Tooltip: "carga:descarga (microciclo)".

**P2.2 — Taper poco legible.** (Fuente: COACH) Documentar en la fila que el volumen cae y la intensidad se conserva (hoy no se lee como tal).

**P2.3 — Semana RACE mal representada.** (Fuente: COACH) Sem RACE con TSS 150 y "ses 1/1/1": un IM es la carrera. Esa fila deberia marcar el evento, no entrenamientos.

**P2.4 — Frescura de umbrales sin derivado.** (Fuente: COACH) El aviso >90 dias no se ve en accion. Mostrar tambien el derivado del umbral (p.ej. FTP 248W -> 3,4 w/kg con el peso) para validar de un vistazo.

**P2.5 — "Aplicar solo sem 8" sin contexto de consecuencias.** (Fuente: PROD) Aplicar solo una semana puede crear un escalon de volumen incongruente con la logica de build 8-12. Anadir tooltip/aviso del impacto en la rampa.

**P2.6 — Cmd+K vs dock de texto: dos entradas para lo mismo sin jerarquia.** (Fuente: PROD) Texto libre, mic y Cmd+K se solapan ("Rellenar foto" esta en Cmd+K pero tambien se podria dictar). Dar senal de que pathway elegir.

**P2.7 — Scrollbars finos (6px) invisibles.** (Fuente: UX) En el scroll horizontal el usuario puede no notar que hay mas columnas. Indicador de scroll o sombra de borde sticky.

**P2.8 — Sin sombra en el thumb de columna sticky.** (Fuente: UX) Al hacer scroll horizontal las sticky no proyectan sombra y el corte se ve plano. `box-shadow: 2px 0 4px rgba(0,0,0,.4)` en `td.sticky-col:last-of-type`.

**P2.9 — Header denso a la izquierda.** (Fuente: UX) Nombre/breadcrumb/CTL/pills sin separadores claros. Un divisor sutil o mas gap mejora la jerarquia.

---

## 4. Cambios recomendados ANTES de implementar el motor

El motor (vector de enfasis -> `seed-plan-volume-core.ts` / `foto-fill-core.ts` / `plan-quality-score.ts`) no se debe construir sobre el estado actual del mockup. Hay dos clases de cambio: arreglos rapidos en el mockup (HTML/CSS/JS de demo) y decisiones de fondo que condicionan el modelo de datos y la logica del motor real.

### 4.1 Rapidos en el mockup (no condicionan el motor)

Se pueden hacer ya, son cosmetica o JS de demo:

- P0.6, P0.7, P0.8 (a11y: foco visible, aria-label, reduced-motion).
- P1.4 (contraste de labels y `--`).
- P1.5 / P1.6 (colapsar Z6-Z8 y zonas colapsadas por defecto < 1600px).
- P1.7 (anclar y resaltar la card de propuesta).
- P1.8 (separador "Planificado / Sin ejecutar").
- P2.1, P2.7, P2.8, P2.9 (leyenda 3:1, scrollbars, sombra sticky, header).

### 4.2 Decisiones de fondo (condicionan el motor y el modelo de datos)

Hay que resolverlas antes de tocar el motor, porque definen contratos:

- **P0.1 + P0.2 + P1.1 — Modelo de "fuente de verdad" de la tabla.** Decidir el contrato de tres estados de celda (motor / editado a mano / real) y la separacion `SAVED_WEEKS` (servidor, con overrides) vs `ORIGINAL_WEEKS` (propuesta del motor). Esto define como el motor y las ediciones del coach coexisten en BD: el motor recalcula lo no editado; los overrides persisten y se marcan. Es la decision arquitectonica mas importante y bloquea tanto el mockup como el motor.
- **P0.3 — Plantillas de zona por distancia/fase.** Recalibrar IM a ~75-80% aerobico. Afecta a la tabla canonica de reparto y a `foto-fill-core.ts`. Sin esto, el motor produce fotos que un coach rechaza de entrada.
- **P0.4 — Definicion de "ratio" y separacion de ACWR vs cumplimiento.** Define columnas y semantica de carga que el motor debe rellenar.
- **P0.5 — Invariantes del reparto de zona (suma=1, tope `max_hit_sessions`, min 2%).** El motor y los diales deben compartir el mismo guardarrail. Decision de fondo: el recalculo (manual o por dial) nunca puede violar el tope HIT.
- **P1.2 — Columnas TSB/forma, long ride/long run, ramp/ACWR por fila.** Son salidas que el motor (y el PMC) debe calcular y exponer. Hay que decidirlas antes de fijar el esquema de salida del motor. TSB y long ride/long run son, segun el coach, no negociables para un coach de IM.
- **P1.3 — Conexion limitador -> zona de la disciplina.** Ya esta en el diseno (sec 2.3) pero no demostrada. Decidir como el limitador modula zonas y no solo horas afecta a `seed-plan-volume-core.ts`.

### 4.3 Lo minimo para que el coach se fie de la foto

Sintesis del coach, que marca la barra de entrada: con (1) columna TSB/forma proyectada, (2) columnas long-ride/long-run explicitas, (3) ACWR/ramp con semaforo por fila separado del cumplimiento, y (4) plantillas de zona de IM recalibradas a 75-80% aerobico con diales que respetan invariantes, esto supera a TrainingPeaks en explicabilidad. Sin el P0.3 (zonas) y el TSB, un coach de Ironman no se fia de la foto. A esto, los otros dos revisores anaden como innegociable el P0.1+P0.2 (no destruir el trabajo del coach) y la a11y de teclado.
