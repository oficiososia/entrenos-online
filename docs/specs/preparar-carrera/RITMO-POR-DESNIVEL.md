# El ritmo por desnivel y viento: el plan de ritmo (regla RD)

> **1-dic-2026: §1–§6 son la historia del 29-nov (solo desnivel, calculado al pintar). Lo vigente
> es §7: UN plan de ritmo (desnivel + viento) guardado en `cifras.plan.ritmo_por_tramos`.** El código,
> en `lib/preparacion-carrera/plan-de-ritmo.ts` (antes `ritmo-por-desnivel.ts`); la gráfica, en
> `components/preparacion-carrera/grafica-del-ritmo.tsx` (antes `perfil-por-tramos.tsx`).

> 29-nov-2026. Decisión del dueño, mirando el mapa de Carla (Valencia 2026): «el pacing hay que
> hacerlo en base al desnivel que no se muestra y quiero que se muestre». El perfil, partido en tramos
> de subida y bajada, y en cada tramo su ritmo objetivo; el ajuste sale del objetivo con un modelo
> CITADO; los parámetros, de doctrina; la suma de los tramos = el tiempo objetivo; una carrera llana,
> pocos tramos y lo dice («llano: ritmo constante»).

## 1. El modelo (citado, sin inventar)

**Minetti AE, Moia C, Roi GS, Susta D, Ferretti G (2002).** Energy cost of walking and running at
extreme uphill and downhill slopes. *J Appl Physiol* 93(3):1039–1046. doi:10.1152/japplphysiol.01177.2001.
10 corredores de montaña en cinta, de −45 % a +45 %: el coste de correr por metro, C(i), es
3,40 J·kg⁻¹·m⁻¹ en llano, mínimo (1,73) hacia −20 % y 18,93 a +45 %. Su polinomio de 5.º grado (el que
reproduce y usa como factor de ritmo C(i)/C(0) Jaén-Carrillo y Pattis 2026, *Sensors* 26:3731,
doi:10.3390/s26123731):

C(i) = 155,4 i⁵ − 30,4 i⁴ − 43,3 i³ + 46,3 i² + 19,5 i + 3,6

Los dos, en la bibliografía del brief (`docs/investigacion/preparar-carrera-evidencia.md` §11, 79 y 80),
que es donde los busca `trazabilidad.test.ts`.

Es el modelo de los «GAP» de uso común (ritmo ajustado por pendiente). El de Strava (2017) no es un
estudio publicado: no se usa. Límites que el propio estudio dice y que quedan como parámetros, no
escondidos: se midió en cinta y con corredores de montaña (aplicarlo a un popular en carretera es
extrapolar: grado «baja», `extrapolado`), y en bajada su velocidad máxima estimada supera la de las
competiciones (`factor_en_bajada`, por defecto 1 = el modelo tal cual; el entrenador puede bajarlo).

## 2. El reparto (la suma ES el objetivo)

A potencia metabólica constante, el tiempo de cada metro es proporcional a su coste. Con f(i) = C(i)/C(0):

- W_k = Σ (metros · f(pendiente de cada paso de 50 m)) dentro del tramo k;
- t_k = T · W_k / Σ W, para cada extremo del rango de R7 (`ritmoDeCarrera().tiempo_s`: el objetivo
  ±2 % con el calor previsto, o la marca). El último tramo cierra la cuenta al segundo: **Σ t_k = T**.
- El ritmo del tramo, t_k / km del tramo. Nunca un ritmo único: siempre el rango de R7.

No ajusta por calor ni por cansancio (ya van en R7 y R8); no aplica a la bici (el coste es de correr);
en triatlón R7 no da ritmo y no sale.

## 3. Los tramos

Del perfil guardado (`extra.altimetria.carrera.puntos`, [km, m], el de la guía), llevado a la
distancia oficial (como el mapa), cada 50 m y con media móvil de `suavizado_m`:

1. cada paso es subida (≥ +`umbral_pendiente_pct`), bajada (≤ −umbral) o llano; los seguidos del
   mismo tipo, juntos;
2. el más corto por debajo de `tramo_minimo_m` (o si hay más de `tramos_max`) se junta con el vecino
   de pendiente más parecida, y se vuelve a clasificar por su pendiente media; hasta que no quede ninguno;
3. si todos son llano: UN tramo, `llano: true`, «Llano: ritmo constante».

## 4. Los parámetros (doctrina, `reglas.ts` → `PARAMETROS_POR_DEFECTO.RD`, ESPEJO en Nexo)

| Parámetro | Por defecto | Grado | De dónde |
|---|---|---|---|
| `coeficientes_coste` | [155,4, −30,4, −43,3, 46,3, 19,5, 3,6] | baja, extrapolado | Minetti 2002 |
| `pendiente_tope` | 0,45 | moderada | el rango medido |
| `factor_en_bajada` | 1 | ausente, propuesta | 1 = el modelo sin tocar |
| `umbral_pendiente_pct` | 1 % | ausente, propuesta | diseño 29-nov |
| `tramo_minimo_m` | 1.000 m | ausente, propuesta | diseño 29-nov |
| `suavizado_m` | 400 m | ausente, propuesta | diseño 29-nov |
| `tramos_max` | 12 | ausente, propuesta | lo que cabe en una tabla del A4 |

Un concepto, un sitio: el reparto vive en `lib/preparacion-carrera/ritmo-por-desnivel.ts` (+ test) y
sus números solo en RD. Se aplican con `parametrosCon(entradas.parametros)` como los demás. Aún SIN
`rango_editable`: la revisión no los enseña como editables (decisión de este paso: primero que se vea
el resultado). `REGLAS_VERSION` no cambia: RD no entra en las cifras guardadas (se calcula al pintar).

## 5. Dónde se pinta

- `lib/preparacion-carrera/mapa/plano.ts`: `planosDeLaCarrera` pone `perfil_por_tramos` en el plano
  de la carrera a pie cuando hay perfil y R7 aplica (`mapasDelInforme` recibe `ritmo` =
  `cifras.plan.ritmo` y `parametros` = `entradas.parametros`; los pasan `leerMapasDeLaFila` y
  `/competiciones/[id]/imprimir`).
- `components/preparacion-carrera/perfil-por-tramos.tsx` (+ test): el perfil con las bandas de los
  tramos (subida cálida, bajada fría, llano neutro), el ritmo encima de cada uno, los avituallamientos
  con sus colores y la tabla (tramo, km, pendiente, ritmo, tiempo, total). Llano: una frase.
- Bajo el mapa del recorrido, en el A4 (`informe-carrera.tsx`), en Nexo (`informe-impreso.tsx`) y en la
  pestaña «Nexo» y el A4 de la revisión (que reciben los mismos `mapas`).
- Sin base del mapa (la carrera no ha pasado por el script) no hay plano y tampoco sale (el perfil
  viene de la misma línea).

## 6. Valencia 2026 (Carla)

Con el trazado reconstruido (MAPA-RECORRIDO.md §7) y el DEM: 2–30 m en 42 km → ningún tramo pasa del
1 % en 1 km → **«Llano: ritmo constante», 5:38–5:53 /km, 3:57:47–4:08:28** (el rango de R7 de su v3).
Mientras el perfil no se escriba (`--apply` del script), el informe de Carla no lo enseña.

Pendiente (no hecho aquí): dar `rango_editable` a RD cuando el dueño lo quiera en la revisión; llevar
el perfil por tramos a la guía genérica (`guia-carrera.tsx`, que pinta su propio perfil).

## 7. Ritmo unificado (1-dic-2026, decisión del dueño)

**Qué decidió el dueño.** (1) UN plan de ritmo cerrado en su OBJETIVO: la meta es el objetivo ±
`R7.banda_objetivo_s` (60 s; antes ±2 %, unos ±5 min en maratón). Sin objetivo, el centro del rango
de su marca (Riegel 1,06–1,08, +10 min en maratón) ± la banda. Un objetivo poco realista frente a
la marca se sigue igual, con el aviso de siempre (`objetivo_mas_rapido_que_la_marca`), que el
entrenador ve y puede enmendar. (2) El ritmo de cada tramo = esfuerzo parejo ajustado por la
PENDIENTE y por el VIENTO a la hora a la que pasa, repartido para que la suma sea la meta exacta.
(3) UNA gráfica que sustituye al perfil por tramos y a las bandas de viento del mapa. (4) Todo lo de
después usa esos números.

**El calor con objetivo.** Antes, el calor previsto (R7, Mantzios 2022) alargaba el rango; con la
meta cerrada en el objetivo, NO la mueve: `ajuste_calor` queda como aviso («lo esperable es ir un
3–4 % más lento que tu objetivo; si aprieta, el plan B»). Sin objetivo (meta = predicción de la
marca), sí la mueve (el medio del 0,3–0,4 %/°C). Es una consecuencia de (1), dicha aquí para que el
dueño la vea y la pueda deshacer.

### 7.1 El modelo

Energía por metro de cada paso de 50 m: **E = C(i)·f_bajada + k_aire · u · |u|**, con u = v + w,
v = distancia / meta (m/s) y w la componente de CARA del viento a la altura del cuerpo (+ de cara,
− a favor): w = viento a 10 m · cos(ángulo entre su rumbo y el ORIGEN del viento) ·
`factor_altura_viento`. Si u < 0 (el aire empuja), ese término × `factor_a_favor`. El tiempo de cada
paso ∝ E; t_tramo = T · Σ_tramo E·dm / Σ_total E·dm; el último tramo cierra al segundo (**Σ = T**).

- El viento depende de cuándo pasa, y el cuándo del ritmo: 3 pasadas hora ↔ ritmo (vale la hora
  de la previsión en punto, como en la guía). Su hora: SU salida (la de su oleada).
- Sin previsión por horas (semanas antes) o sin la línea del recorrido: viento 0 y el plan es
  EXACTAMENTE el del desnivel solo (test). La gráfica lo dice: «el viento por tramos lo añade la
  previsión de dos días antes».
- Los tramos se cortan por tipo de pendiente Y de viento (de cara: componente ≥ 6 km/h a 10 m; a
  favor: ≤ −6; de lado: componente lateral ≥ 6; si no, «flojo»); los cortos (< `tramo_minimo_m`) o
  los que sobran de `tramos_max` se juntan con el vecino de COSTE más parecido.

### 7.2 La evidencia: lo establecido y lo supuesto

| Pieza | Valor | Fuente | Grado | ¿Establecido? |
|---|---|---|---|---|
| Coste por pendiente C(i) | polinomio de §1 | Minetti 2002 | baja, extrapolado | medido en cinta, corredores de montaña |
| Coste del aire `k_aire` | 8,2·10⁻³ J·kg⁻¹·m⁻¹·(m/s)⁻² | Léger y Mercier 1984 (término v³ de Pugh 1970), a 20,1 J/ml | baja | el coeficiente sí (n pequeño); la conversión a 20,1 J/ml es nuestra. Yamashita 2024 (n = 14, túnel con menos turbulencia) mide unas 3 veces menos (≈2,4·10⁻³): rango editable 0–0,012 |
| Aire en calma a ritmo de maratón | 1,3–3,0 % del gasto a 2,6–3,9 m/s | Léger 1984 (cuenta nuestra); Davies 1980: 2 % a 5 m/s | baja | orden de magnitud coherente |
| Cara frente a favor | la cuadrática ya hace que a favor devuelva MENOS (v = 3, w = 2: +16 / −8) | resistencia ∝ u² | — | establecido (la forma) |
| Empuje con el aire por detrás, `factor_a_favor` | 0,29 | Davies 1980 (eficiencia +0,35 de cara, −1,2 a favor; n = 3) | muy baja | **contradicho** por Yamashita 2024 (a favor −3,1 % frente a +2,2 % de cara). Casi nunca actúa: hace falta viento a favor, a la altura del cuerpo, más rápido que el corredor |
| Viento de lado | sin término | no hay medidas metabólicas | muy baja | supuesto: solo cuenta la componente a lo largo |
| De 10 m al cuerpo, `factor_altura_viento` | 0,5 | WMO-No. 8 cap. 5, perfil logarítmico (0,47 con z0 = 0,1 m; 0,33 con 0,25) | baja | supuesto: ningún estudio de corredores lo hace; en calles encajonadas puede ser menos |
| Tiempo ∝ energía por metro | elasticidad 1 | Kipp, Kram y Hoogkamer 2019 (ec. 2: 1,17 a 2,6 m/s, 1,0 a 3,0, 0,81 a 3,9) | moderada | aproximación de primer orden: el tamaño del ajuste entre tramos puede errar ±20 %; la meta no (se reparte) |

Contraste (cuenta nuestra): a 3,2 m/s, 1 m/s de cara a la altura del cuerpo en todo el recorrido
≈ +1,5 % (unos 3 min en un maratón de 3:30); ida y vuelta, ~+0,2 %. Nikolaidis et al. 2019 (Boston,
todas las direcciones mezcladas): +19 s por km/h de viento diario a 10 m. Mismo orden.

Las referencias completas están en `docs/investigacion/preparar-carrera-evidencia.md` §11 (81–87),
que es donde las busca `trazabilidad.test.ts`.

### 7.3 Los parámetros nuevos (todos con `rango_editable`: salen en la revisión)

| Parámetro | Por defecto | Rango | Grado |
|---|---|---|---|
| `R7.banda_objetivo_s` | 60 s | 0–600 | ausente, propuesta (decisión del dueño) |
| `RD.k_aire` | 0,0082 | 0–0,012 | baja, extrapolado |
| `RD.factor_a_favor` | 0,29 | 0–1 | muy baja, propuesta |
| `RD.factor_altura_viento` | 0,5 | 0,2–1 | baja, propuesta |
| `R10.d2_ritmo_tramo_minimo_s_km` | 5 s/km | 0–30 | ausente, propuesta |

Retirado: `R7.tolerancia_objetivo_pct` (±2 %). `REGLAS_VERSION` = `pc-reglas-1.3`.

### 7.4 Quién usa el plan (un concepto, un sitio)

- `plan.ts` → `planDeRitmoDelInforme` lo calcula UNA vez con la meta de R7, el perfil y la línea del
  catálogo (`extra.altimetria.carrera`, `recorrido_a_pie` de la entrada), SU salida y las horas de la
  previsión, y lo guarda en `cifras.plan.ritmo_por_tramos` (con su perfil cada 250 m, unos 2 KB).
- De él salen: los PASOS (`pasosDelRitmo` con `tiempoEnElKm`; el rango de cada paso es la banda de la
  meta en proporción), el PLAN B (el paso del km 10), las TOMAS (minuto ↔ km con `tiempoEnElKm` y
  `kmEnElTiempo`), los minutos entre PUESTOS, el DÍA D y la luz (la meta), la PULSERA y el FONDO
  (los pasos), el .FIT (los tramos con su ritmo ± banda y «con viento de cara / a favor» en la nota)
  y el chat de Nexo (`chat-herramientas.ts`, «por_tramos»).
- La gráfica (`grafica-del-ritmo.tsx`, espejo en Nexo): el ritmo por tramo en escalones (más arriba,
  más rápido) con el ritmo medio, una banda de viento por tramo (de cara, a favor, de lado), el perfil
  con puestos y tomas y la hora en los pasos; debajo, la tabla de tramos. Dos dibujos (ancho y
  estrecho) según el ancho de su caja; al imprimir, el ancho. En el A4 y en Nexo va en «Ritmo y
  estrategia»; «El tiempo» solo la señala (`VIENTO_EN_TU_PLAN`). Ya no hay bandas de viento en el
  mapa del A4 (`mapas-del-a4.ts`, retirado) ni perfil bajo el mapa.
- En la guía (sin ritmo personal): la misma gráfica en modo `generica`, con el corredor de
  referencia: perfil, viento y la FORMA del esfuerzo parejo (± % sobre el medio), sin tiempos.

### 7.5 La previsión de D-2

`cambiosEntreVersiones` (motor/ciclo.ts) compara ahora la meta Y el ritmo de cada km (`ritmoPorKm`).
En la D-2 (`ritmoMenor`, prevision/resumen.ts) el cambio es un toque si la meta se mueve menos de
`R10.d2_ritmo_minimo_s` en los dos extremos Y ningún km cambia `R10.d2_ritmo_tramo_minimo_s_km` o más;
si no, «Aprobar y enviar». Con objetivo la meta no se mueve con el tiempo: decide el viento por km.
La D-7 (`cambioMaterial`) no cambia de regla: cualquier cambio de ritmo es material, y la primera
previsión (que trae el viento) lo es casi siempre: el entrenador la revisa.
