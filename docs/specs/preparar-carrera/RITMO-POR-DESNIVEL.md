# El ritmo por desnivel (regla RD)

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
