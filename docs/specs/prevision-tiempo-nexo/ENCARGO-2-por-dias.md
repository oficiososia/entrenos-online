# Encargo 2: la previsión POR DÍAS en «Hoy» y en el calendario (Nexo)

> Continuación de `ENCARGO.md` (en producción desde `entrenos-atleta` 5404ab5).
> Repo: `C:\Users\migue\Desktop\entrenos-atleta`. Léelo entero antes de tocar nada.

## Qué quiere el atleta

De un vistazo, cómo viene la semana: qué días llueve, frío o viento, para
colocar o mover una salida. La tira por horas del día (encargo 1) sigue siendo
el detalle; esto es el resumen por días.

## Sus decisiones (1-nov; se cumplen, no se discuten)

1. **«Hoy»: una tira «Próximos días» con 7 días** (hoy + 6), con los días que
   tienen sesión pendiente al aire libre **resaltados**. Tocar un día lleva a
   su detalle (`/calendario/dia/[fecha]`), donde ya está la tira por horas.
2. **Calendario, vista de semana: el tiempo en TODOS los días** de la semana
   que caigan dentro de la previsión (hoy..hoy+6), haya sesión o no, sea
   piscina o no. Días pasados o más allá de 7 días: nada (ni un guion).
   Esto cambia la regla de ayer solo PARA ESTE RESUMEN: la tarjeta por horas
   del detalle sigue saliendo solo con sesión al aire libre.
3. **Cifras de cada día: icono + máxima/mínima + % de lluvia + viento**; el
   viento SOLO si es fuerte (mismos umbrales que la tarjeta: ≥ 15 km/h o
   rachas ≥ 30 — reutiliza las constantes, no las copies).
4. **El % de lluvia del día = el MÁXIMO de las horas de 6 a 22**, el mismo
   criterio y las mismas horas útiles que la tira por horas. Así un día que en
   la tira tiene una franja al 60 % dice 60 %, nunca otra cifra.

Boceto aprobado: en «Hoy», rejilla de 7 columnas (día «L 2», icono, máx en
negrita, mín en gris, %), resaltando con fondo los días de sesión; el % y el
icono pasan a color de lluvia (azul, el mismo de la tira por horas) desde el
umbral de «no seco». En la semana del calendario, a la derecha de la cabecera
de cada día: icono · máx/mín · % (y el viento si toca), en una línea.

## Lo que YA existe (úsalo; UN concepto, UN sitio)

- `lib/meteo/prevision-del-dia.ts` (`obtenerPrevisionDelDia`, `franjasDelDia`,
  `enMadrid`, `dentroDeLaPrevision`, `DIAS_DE_PREVISION`), `ventanas-secas.ts`
  (la regla de «seco» y las horas útiles), `tiempo-de-la-sesion.ts` (umbrales de
  viento, iconos por `weather_code`), `tiempo-del-dia.ts`, `localidad.ts`,
  `cardinal.ts`.
- `components/meteo/` — la tarjeta por horas, su CSS y la action del GPS.
- La localidad guardada (`athletes.weather_*`) ya está en producción.
- «Hoy»: `components/hoy/hoy-screen.tsx`, `panel-semana.tsx` («Esta semana»),
  `hoy.module.css`. Calendario: `components/calendario/vista-semana.tsx`
  (`VistaSemana` → `Dia` de `dias.tsx`).

Si para el resumen diario necesitas el icono, el umbral de lluvia, las horas
útiles o el umbral de viento, **impórtalos de donde ya están**. Si hay que
moverlos para compartirlos, muévelos y retira el original en el mismo paso
(comprobado con `git grep`), nada de dos copias.

## Qué hay que construir

### 1. Datos: UNA petición para los 7 días
- `obtenerPrevisionDeLaSemana(lat, lon, hoy)` (nombre a tu criterio) que pida
  los 7 días **en una sola llamada** a Open-Meteo (no 7) y devuelva las franjas
  de cada día con el mismo `franjasDelDia`. Misma caché de 30 min por
  `(lat2dec, lon2dec, hoy)`. Si la tarjeta por horas del detalle puede leer de
  esta misma respuesta en caché sin cambiar su contrato, mejor; si no, no la
  fuerces.
- Los días por la hora de Madrid (`enMadrid`), no por la del servidor.

### 2. Lógica pura y testeada: `lib/meteo/resumen-del-dia.ts`
- De las franjas de un día → `{ icono, maxC, minC, probLluviaPct, viento | null }`.
- `maxC`/`minC`: de las 24 h del día (es la temperatura del día, no la de las
  horas útiles). El **% de lluvia: el máximo de 6 a 22**, con el mismo
  tratamiento de `null` que las ventanas secas (sin dato no es 0 %: dilo).
- Icono del día: el de la peor franja relevante entre 6 y 22 (lluvia > nubes >
  sol), no el de las 12 a ciegas. Documenta la regla en la cabecera.
- Viento: el de la franja más fuerte de 6 a 22 si pasa el umbral; si no, `null`.
- Tests: día seco, lluvia solo de madrugada (03:00 al 80 % → el % del día NO
  lo recoge), lluvia a las 18, probabilidades `null`, día de 25 horas, viento
  justo en el umbral.

### 3. Pantallas
- **«Hoy»**: sección «Próximos días» debajo de «Esta semana» (misma
  `CabezaDeSeccion`). Con localidad guardada se pinta en el servidor; sin
  localidad, una sola línea «Guarda tu localidad» que enlace a
  `/ajustes/tiempo` (no pide GPS al abrir Hoy). Si Open-Meteo falla: «No se ha
  podido cargar el tiempo», sin tumbar Hoy.
- **Calendario (semana)**: el resumen en la cabecera de cada día dentro de la
  previsión. Solo con localidad guardada; sin ella, nada en las filas (una sola
  pista discreta en la semana actual como mucho, a tu criterio, sin textos
  largos). Un fallo de Open-Meteo no puede romper el calendario.
- Atribución CC BY 4.0 (`ATRIBUCION_OPEN_METEO_ENLACE`) una vez por pantalla
  donde se muestre el dato.
- Accesibilidad: cada día con un `aria-label` completo («Martes 3: soleado,
  máxima 15, mínima 4, lluvia 0 %»). El icono, `aria-hidden`.

### Estilo (Nexo)
- Mismo lenguaje que la tarjeta por horas ya publicada (`tiempo.module.css`):
  reutiliza sus clases o tokens, no inventes otra paleta. Móvil primero: a
  390 px, las 7 columnas tienen que caber **sin scroll horizontal** y sin
  cortar «15°»; revisa también 1366×1024 y 1024×1366 (iPad, sin hover).
- **Prohibido `tabular-nums`.** Cero textos explicativos. Tutea al atleta.
- Las animaciones, con los tokens `--dur-*`/`--ease-*` que ya existen.

## Lo que NO se hace
- No tocar la vista de MES del calendario.
- No ajustar ritmos por lluvia. No previsión más allá de 7 días.
- No llamar a Open-Meteo desde el cliente. No pedir GPS al abrir Hoy ni el
  calendario.
- Sin IA, sin dependencias nuevas.

## Cómo se da por terminado
1. `npx tsc --noEmit`, `npm test` (suite entera) y `npm run build` limpios.
   No toques `package-lock.json` (su diff local es ruido de Windows).
2. En pantalla real con `tests/.auth/atleta-prueba.json` (Carla, guardada en
   Alcobendas): Hoy y `/calendario` en la semana del 2 al 8 de noviembre, a
   390×844, 1366×1024 y 1024×1366, claro y oscuro (el oscuro es
   `<html data-theme="dark">`). **No adelantes la fecha del servidor.**
3. Cruza los 7 días pintados con la respuesta real de Open-Meteo (máx, mín,
   % máximo de 6 a 22, viento) y di si coinciden.
4. Para ver un día con lluvia, cambia temporalmente la localidad de Carla a
   un sitio lluvioso desde `/ajustes/tiempo` y **déjala otra vez en Alcobendas**
   al acabar.

## Tienes autoridad para negarte
Si algo de esto no encaja con el código o duplica un concepto, para y dilo.

## Informe final
Ficheros, qué se movió y qué se retiró (con su `git grep`), qué viste en
pantalla con rutas de capturas, el cruce con Open-Meteo, y lo que quede sin
verificar. Sin commits ni push: los hago yo tras revisarlo.
