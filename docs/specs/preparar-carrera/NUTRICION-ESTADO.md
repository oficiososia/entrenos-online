# Nutrición (comer y beber en carrera y días previos): estado y qué reutilizar (28-nov-2026)

Censo hecho el 28-nov en los dos repos (`entrenos-online`, `entrenos-atleta`), 11 worktrees, ramas remotas tras `git fetch --all`, `git log --all` desde el 1-oct, `docs/`, engram y las carpetas hermanas del escritorio. No se ha tocado nada salvo este fichero.

## 0. Hallazgo principal

**No hay ningún trabajo de Pablo sobre nutrición en ningún sitio que se pueda leer.**

- `git log --all` desde el 1-oct: 5 autores distintos del dueño en total (`oficiososia` en Energym; en los dos repos solo `Miguel` y `Claude`). Ningún commit, rama ni worktree con «nutri», «aliment», «hidrat», «comida» o «dieta» de otra persona.
- Todos los «Pablo» de engram son de `codigo-restaurante` y `adminpanelct` (Casa Tomás, facturas, reservas, cuenta `oficiososia`). Nada que ver con entrenamiento.
- La sesión «Diseñar nutrición en Nexo» no tiene rastro en engram con ese título. Su rastro real es el resumen #3883 (27-nov, «parado para que siga el compañero») y `docs/specs/nutricion/PROPUESTA.md`, **del dueño con un agente**, no de Pablo.

Si Pablo ha trabajado en su máquina, en otro repo o en un Notion, **no está en lo que se puede leer desde aquí**: ver la decisión 1.

## 1. Qué hay (con procedencia)

| Pieza | Dónde | Autor y fecha | Estado |
|---|---|---|---|
| Borrador «Nutrición — PROPUESTA»: censo de lo que hay, 7 competidores, pendientes | `docs/specs/nutricion/PROPUESTA.md` (52 líneas). Entró como `RELEVO.md` en `7a7a5594` y quedó como PROPUESTA en `c8c00a78` | Miguel + Claude Opus 5.5, 27-nov | **Borrador parado.** Sin literatura, sin diseño, sin modelo de datos, sin decisiones. Sin código ni migración |
| Línea de enlace «Nutrición: diseño empezado y parado» | `docs/specs/mis-rutas/RELEVO.md` línea 40 | Miguel, 27-nov | Puntero |
| Resumen de sesión con «🔲 Nutrición: falta literatura, diseño y decisiones» | engram #3883 | 27-nov | Puntero |
| Brief de hidratación (~1.900 líneas; §10 = veredicto y tabla de lo prohibido) | `docs/investigacion/hidratacion-y-calor-evidencia.md` | Claude, 29-ago (commit `ce27c7ec`) | **Hecho y en uso** (lo citan `reglas.ts` y `frases-prohibidas.ts`) |
| Brief de preparar carrera (§1 hidratos en carrera, §2 carga y comida previa, §5 cafeína y REDs) | `docs/investigacion/preparar-carrera-evidencia.md` | Claude, otoño | **Hecho y en uso** |
| Reglas R1 a R4, R11, R12, H1, H2, AV | `lib/preparacion-carrera/reglas.ts`, `plan.ts`, `estrategia-avituallamientos.ts`, `dia-d.ts` | Miguel + Claude, 26 a 28-nov | **En el árbol, parte sin commit** (el informe y el motor entraron en `4538978e`; `reglas`, `plan` y `catalogo` tienen modificaciones sin commitear). Informe apagado al público |
| Validador de frases prohibidas | `lib/preparacion-carrera/frases-prohibidas.ts` | ídem | En el árbol |
| La guía PDF, con la nutrición **excluida a propósito** (§2: «ni dosis, ni nutrición») | `docs/specs/preparar-carrera/GUIA-CARRERA.md` (sin añadir a git) | Otro agente, 28-nov | En construcción |
| Nutrición en las apps (tabla, pantalla, prompt) | — | — | **No existe.** Los «kcal» son `calories` y `kilojoules` del reloj |

## 2. Solapes con las reglas actuales (un concepto, un sitio)

| Concepto | Dónde está ya | Dónde duplicaría o duplica | Quién debe mandar |
|---|---|---|---|
| Hidratos por hora en carrera (g/h, techos 60 y 90, glucosa y fructosa 0,8:1, intestino) | `reglas.ts` R1 (`PARAMETROS_POR_DEFECTO.R1`) | PROPUESTA lo lista como pendiente de literatura; TrainingPeaks Fueling Insights calcula otra cosa (hidratos **oxidados**, no ingeridos) | **R1.** Cualquier nutrición de entreno importa los parámetros de R1; nunca una segunda tabla |
| Entrenar el intestino (14 días mínimo, aviso a D-28) | R2 + respuesta `hidratos_entreno_g_h` del formulario | PROPUESTA: «qué tomó y cómo le sentó» en `workout_assignments.athlete_feedback` | R2 manda la regla; el registro por sesión, si se hace, solo alimenta el tramo de tolerancia, sin otro campo |
| Carga (8 a 10 g/kg/día, 36 a 48 h) y comida previa (1 a 4 g/kg, 2 a 3 h) | R3 y R4, en **tabla por tramos de peso** | `athletes.body_weight_kg` (ya existe en Nexo) permitiría calcular por atleta | R3/R4 con tabla. El peso del atleta no entra (`USAR_PESO_DEL_ATLETA = false`, DU-01 y DU-10) |
| Bebida y sodio: bandas baja, moderada y alta; silencio por debajo de 60 min | H1 y H2 (WBGT o aire máx.) | Brief §10 (la regla escrita) y `frases-prohibidas.ts` (la regla vigilada) | **El brief §10 es la fuente; H1/H2 la implementan; el validador la vigila.** Tres copias de la misma regla: cualquier cambio exige tocar las tres |
| Lo que nunca se dice (L/h, mg/h, perder peso, 120 g/h…) | Brief §10(c) y brief de carrera §10 | `frases-prohibidas.ts`, `TEXTOS.md` §4.4 | `frases-prohibidas.ts` (es lo único ejecutable). `TEXTOS.md` debería enlazarlo, no copiarlo |
| Cafeína «hasta 200 mg por toma» | R11 | La guía la quita del día D | R11 solo en el informe |
| Qué da cada puesto y gramos por hueco | `estrategia-avituallamientos.ts` (`daHidratos`, `hueco_g`) | La guía §3 página 6 lo repite como tabla visual | `estrategia-avituallamientos.ts` para el dato; la guía muestra solo la parte logística (qué da y distancia), sin `hueco_g` |
| Descargo médico y dietético | `TEXTOS.md` §4.1 a 4.3 | `GUIA-CARRERA.md` §2 y §8 | `TEXTOS.md` para el texto; la guía lo importa |
| Calorías fuera del grupo | `lib/grupo-social/privacidad.ts` | Cualquier nutrición futura | Ese fichero: la nutrición no va al grupo |

## 3. Qué se puede usar y dónde

| Material | Guía genérica (PDF, sin datos personales) | Informe personal (Nexo) |
|---|---|---|
| Tabla de avituallamientos: km, qué da cada puesto (agua, isotónica, geles, sólido), hueco hasta el siguiente | **Sí, tal cual.** Es dato oficial publicado; ya está previsto (§3 p. 6) | Sí, más los gramos por hueco |
| «Puestos con geles» (marcador `{{puestos_con_geles}}`) | **Sí** (un hecho, sin cantidad) | Sí |
| Ventana del desayuno «2 a 3 h antes de la salida», en hora real | **Sí** (es una hora). Ya en el día D de la guía | Sí, y con la tabla de g/kg |
| Supermercados que abren el día antes y el día D | **Sí** (ya previsto; es lo más útil sin cifras) | Sí |
| Reglas generales sin cifra: «No pruebes nada nuevo el día de la carrera»; «bebe según la sed, no bebas por beber»; «si ganas peso durante la carrera, bebes de más»; signos de alarma (dolor de cabeza fuerte, náuseas, confusión: para y pide ayuda) | **Sí, con el descargo** (`TEXTOS.md` §4.2 y 4.3). Cabe en media página sin ninguna cifra | Sí (ya están en el informe) |
| Bandas g/h por duración (R1) | **No** hasta decidirlo (decisión 2) | Sí |
| Fructosa y glucosa 0,8:1, intestino entrenado, recorte por carrera a pie, reparto por tramo en triatlón | No | **Solo informe** |
| Carga de hidratos y comida previa por tabla de peso (R3, R4) | No | **Solo informe** |
| Bandas de bebida y sodio por WBGT | No (necesita previsión o clima y la cifra «a la medida») | **Solo informe** |
| Cafeína (R11) | **No** (es una dosis) | Solo informe, con exclusiones de edad |
| Calendario de entrenar el intestino (D-28) | No | **Solo informe** |
| Registro de lo tomado por sesión (PROPUESTA) | No | Ni siquiera en el informe: es otra función de Nexo (decisión 4) |

## 4. Choques con lo legal y con las reglas del dueño

| Choque | Regla que lo prohíbe | Consecuencia |
|---|---|---|
| Registrar qué comió o cómo le sentó (síntomas digestivos) en Nexo | El texto de consentimiento `salud` enumera sus datos uno a uno y **no incluye comida ni síntomas digestivos** (`entrenos-atleta/lib/consentimientos/textos.ts`) | Exige versión nueva del consentimiento o tipo nuevo; actualizar `docs/legal/evaluacion-de-impacto.md` y `registro-de-actividades.md` |
| Usar `athletes.body_weight_kg` para g/kg exactos | `CHECKLIST.md` DU-01 y DU-10 («No»); AB-03 (¿el peso es dato de salud?); la columna ya está marcada «flag RED-S» | Tabla por tramos; sin peso |
| Pauta personalizada de hidratos | **AB-04 sigue abierta** (Ley 44/2003; intrusismo; CC art. 1902). La mitigación aceptada es «pauta general, citada, sin patologías» | Antes de ofrecer algo más personal que las bandas actuales: abogado |
| Productos tipo Fuelin o Saturday (kcal y macros por sesión, plan hora a hora, déficit) | Validador: `perder_peso`, déficit, `hidratos_120`, `hidratos_por_kilo_y_hora` | Un módulo de kcal de entreno chocaría con el validador (lenguaje de déficit) y con RED-S |
| Plan de líquidos hora a hora (Saturday, Precision) | Brief §10(a): nunca L/h personalizado; «la app nunca empuja a beber más» | No copiar ese patrón de competidor |
| Test de sudor (Precision Fuel & Hydration, 120–225 €) | Brief §4: mg/h personalizados prohibidos; regla «gratis primero» | Descartado |
| Glucosa continua (Supersapiens, cerró en 2024) | Dato de salud + coste | Descartado |
| Nutrición en el grupo | `privacidad.ts` ya excluye `calories` | No compartir |
| Texto de IA con cifras | `validarTextoDeIa`: ni una cifra suelta; las cifras son marcadores | Cualquier texto de nutrición generado por IA pasa por ese validador |
| La guía con cifras de nutrición | `GUIA-CARRERA.md` §2: decisión del dueño (28-nov): la nutrición es lo que vende el informe | Cualquier cambio es decisión suya (decisión 2) |
| Gasto de IA para literatura nueva | «No gastar OpenAI sin permiso»; «gratis primero» | La literatura que falta se pide a un agente de Claude, con permiso |

## 5. Decisiones del dueño

**1. ¿De dónde sale lo de Pablo?**

- **A (recomendada).** Me dices dónde está su trabajo (repo, rama, Notion o carpeta) y lo cruzo con las reglas actuales antes de decidir nada más.
- **B.** No hay trabajo de Pablo; la base es `PROPUESTA.md` y se hace la literatura que falta.
- **C.** El «Pablo» es el del restaurante y no tiene que ver; se descarta este hilo.

**2. ¿La guía PDF lleva algo de comer y beber?**

- **A (recomendada).** Media página **sin ninguna cifra**: las reglas generales del §3 (probar en entreno, beber a la sed, signos de alarma), los puestos con geles y los supermercados abiertos, y el descargo. El informe sigue siendo lo que vende las cantidades.
- **B.** Nada (lo actual). La nutrición solo aparece en el cierre como «lo que esta guía no tiene».
- **C.** Bandas generales de R1 por duración, citadas. Es lo más útil y lo más cercano a la pauta general que el abogado puede aceptar, pero **rompe tu decisión del 28-nov** y exige antes AB-04.

**3. ¿Quién manda sobre los parámetros de comer y beber?**

- **A (recomendada).** `reglas.ts` (`PARAMETROS_POR_DEFECTO`) es el único sitio; cualquier nutrición de entreno futura importa R1 a R4 y H1/H2, y `TEXTOS.md` enlaza el validador en vez de copiar su lista.
- **B.** Un módulo nuevo `lib/nutricion/` con sus parámetros propios y un test que compruebe que coinciden con las reglas.
- **C.** Dejar la duplicación hasta que haya diseño.

**4. ¿Se sigue con nutrición dentro de Nexo (registrar lo que toma el atleta)?**

- **A (recomendada).** Aparcar: primero el abogado (AB-04), la versión nueva del consentimiento de salud y la evaluación de impacto; entretanto el informe sigue siendo lo único.
- **B.** Registrar solo los gramos por hora tomados en cada sesión (un número, sin comida ni síntomas) dentro de `athlete_feedback`, sin tocar el consentimiento. Es lo más barato, pero la frontera con dato de salud no está aclarada.
- **C.** Construirlo entero con consentimiento nuevo. Es lo que ofrece la competencia, pero supone semanas de legal, base de datos y literatura.

## Lo que decidió el dueño (28-nov-2026)

| # | Decisión |
|---|---|
| 1 | Pablo **aún no ha hecho nada**: se sigue con el informe y el borrador parado. |
| 2 | La guía genérica lleva **media página de comer y beber SIN cifras personales** (qué da cada avituallamiento, dónde hay geles, hora del desayuno, supermercados, pautas generales con descargo); las cifras, en el informe personal como gancho. |
| 3 | Los parámetros de nutrición viven **solo en `reglas.ts`**. |
| 4 | El registro de lo que come y bebe el atleta, **aparcado** hasta el abogado (AB-04) y un consentimiento nuevo. |
