# Encargo 3: el tiempo, más profesional — cabecera, vista completa y retoques (Nexo)

> Continuación de `ENCARGO.md` y `ENCARGO-2-por-dias.md` (los dos en producción,
> último commit `entrenos-atleta` 235aa58). Repo:
> `C:\Users\migue\Desktop\entrenos-atleta`. Léelo entero antes de tocar nada.

## Qué quiere

Que el tiempo en Nexo parezca de una app profesional, no un añadido: verlo de
un vistazo en «Hoy» junto al saludo, y tener una pantalla para analizarlo a
fondo cuando quiera decidir cuándo salir.

## Sus decisiones (1-nov, con boceto; se cumplen, no se discuten)

1. **Cabecera de «Hoy»**, a la derecha de «Hola, Gonzalo» (debajo en móvil):
   icono + **temperatura de ahora** + máx/mín + % de lluvia del día + sitio
   («Alcobendas» o «Donde estás»), con un chevron. Es un enlace a la vista
   completa en el día de hoy. Sin localidad guardada: no sale nada en la
   cabecera (la sección «Próximos días» ya invita a guardarla).
2. **Vista completa del tiempo** (pantalla nueva), con TODO esto:
   - **Los 7 días arriba** como selector (mismo resumen que «Próximos días»).
   - **Gráfica por horas del día elegido**: temperatura en **curva**, lluvia
     en **barras** (mm, y el % en el detalle), **viento** con flecha de
     dirección y rachas.
   - **Luz del día**: amanecer y atardecer marcados, la noche sombreada.
   - **Calor (WBGT) para carrera**: el estrés térmico por horas con el
     `calcularWbgt` que ya existe (`lib/meteo/wbgt.ts`); con humedad < 30 %
     se marca confianza baja como ya hace ese módulo. En noviembre casi no
     saldrá: que no ocupe sitio cuando no aporta (p. ej. solo si alguna hora
     útil pasa del umbral de aviso que ya usa `ajuste-calor`).
   - **Mejor hora por sesión**: para cada sesión pendiente al aire libre de
     ese día, la franja que mejor encaja (ver §Mejor hora).
3. **Los cinco retoques** de lo ya publicado (tarjeta por horas del detalle y
   «Próximos días»):
   - El % de lluvia **solo cuando hay lluvia** (deja de repetirse «0 %»).
   - En la tira por horas, la temperatura como **curva** (mini-gráfica), no
     16 cifras sueltas.
   - Las horas secas como una **raya fina** encima de la tira, no el bloque
     verde entero.
   - **Amanecer y atardecer** marcados también en la tira por horas.
   - **Atribución en castellano** («Datos: Open-Meteo.com · CC BY 4.0»,
     enlazado; la licencia exige citar la fuente, no el idioma) y el sitio
     coherente en todas partes: «En Alcobendas» o «Donde estás», mismo
     formato y mismo lugar.
4. **Acceso**: desde el resumen de la cabecera y **tocando un día de
   «Próximos días», que abre la vista en ese día** (antes llevaba al detalle
   del día del calendario; cámbialo). **Sin entrada nueva en el menú.**

## Mejor hora por sesión (la regla, como PARÁMETROS con nombre)

Es una regla NUESTRA, no de literatura: escríbela así en la cabecera del
módulo y con todas las cifras como constantes con nombre.
- Candidatas: franjas de luz (entre amanecer y atardecer) y, si es hoy, solo
  las que quedan. La ventana dura lo que la sesión (redondeado a horas);
  sin duración, 1 h.
- Descartadas: las que tengan alguna hora no seca (la regla de
  `ventanas-secas.ts`).
- Entre las que quedan, mejor la de **menos viento** (rachas) y, en carrera,
  **menor WBGT** si hay calor; a igualdad, la más temprana.
- Si ninguna franja cumple: decirlo en una línea («Ninguna hora seca con
  luz») y enseñar la menos mala marcada como tal, nunca inventar una buena.
- Se ve en la gráfica como una banda y en texto: «Rodaje largo: mejor de 11 a
  13». Nada de «te recomendamos» ni textos largos.

## Lo que YA existe (UN concepto, UN sitio)

- `lib/meteo/`: `prevision-del-dia.ts` (una petición para 7 días,
  `franjasDelDia`, `enMadrid`), `resumen-del-dia.ts`, `ventanas-secas.ts`,
  `tiempo-de-la-sesion.ts` (`vientoRelevante`), `sesion-al-aire-libre.ts`,
  `tiempo-del-dia.ts` (`leerLosProximosDias`), `wbgt.ts`, `cardinal.ts`,
  `localidad.ts`.
- `components/meteo/`: tarjeta por horas, `proximos-dias.tsx`,
  `tiempo-de-la-semana.tsx`, `tiempo-en-la-fila.tsx`, `icono-del-tiempo.tsx`,
  `tiempo.module.css`.
- `components/hoy/cabecera-de-hoy.tsx` (el saludo), `hoy-screen.tsx`.
- `components/hoy/ajuste-calor.ts` (umbral de aviso de calor).
- Gráficas: **no hay librería**; las de la app son SVG a mano
  (`components/analitica/grafica-de-picos.tsx`). Sigue ese patrón y su
  `useEntraEnPantalla`; **sin dependencias nuevas**.

Datos que faltan: amanecer/atardecer (`daily=sunrise,sunset` en la MISMA
petición de 7 días) y lo que necesite el WBGT (la radiación ya se pide). La
temperatura de «ahora» = la franja de la hora actual de Madrid. Todo en la
petición única ya existente; ni una llamada más a Open-Meteo.

**Pensando en AEMET**: el usuario va a pedir la clave gratuita de AEMET y la
fuente cambiará más adelante. No acoples las pantallas al JSON de
Open-Meteo: las pantallas consumen `FranjaHoraria`/resumen/amanecer de
`lib/meteo`, nunca campos del proveedor.

## Ruta

`/tiempo/[fecha]` (fecha ISO, hoy..hoy+6; fuera de rango → redirige a hoy),
con su `loading.tsx` y `<Pantalla>` como el resto de rutas de `(app)`.
Antes de crear ficheros, mira `docs/ESTRUCTURA.md` si existe. Lógica pura en
`lib/meteo/` con test al lado (`mejor-hora.ts`, `luz-del-dia.ts`…).

## Estilo (Nexo, que parezca profesional)

- Denso y limpio, **cero textos explicativos** (su regla: «tablas, no
  pantallas muy IA»). Leyenda de la gráfica en una línea.
- Colores: los tokens de la app; la lluvia, el mismo azul ya usado; la
  temperatura, un único color cálido; la noche, la superficie más apagada.
  Que funcione en claro y en oscuro (`<html data-theme="dark">`).
- Móvil primero (390 px): la gráfica cabe sin scroll horizontal o, si hace
  falta, con desplazamiento horizontal SOLO dentro de la gráfica. iPad
  1366×1024 y 1024×1366 sin hover (el entrenador usa iPad).
- **Prohibido `tabular-nums`.** Tutea. Tokens `--dur-*`/`--ease-*`.
- Accesibilidad: la gráfica con `role="img"` y una descripción con los datos
  clave; cada día del selector con su `aria-label` completo.

## Lo que NO se hace
- Nada de pago, nada de IA, ninguna dependencia nueva.
- No ajustar ritmos por lluvia. No previsión más allá de 7 días.
- No llamar a Open-Meteo desde el cliente; no pedir GPS al abrir pantallas
  (el «Usar mi ubicación» que ya existe se queda).
- No tocar la vista de mes del calendario.

## Cómo se da por terminado
1. `tsc`, `npm test` entero y `npm run build` limpios; no toques
   `package-lock.json`.
2. En pantalla real con `tests/.auth/atleta-prueba.json` (Carla, Alcobendas;
   **sin adelantar la fecha**): cabecera de Hoy, `/tiempo/<hoy>` y
   `/tiempo/2026-11-03` (Carla tiene carrera + bici ese día: comprueba la
   mejor hora de cada una), la tarjeta por horas retocada y «Próximos días»
   retocado. 390×844, 1366×1024 y 1024×1366, claro y oscuro.
3. Un día con lluvia (cambia la localidad a un sitio lluvioso desde
   `/ajustes/tiempo` y **déjala en Alcobendas al acabar**): la mejor hora
   evita la lluvia, y si no hay hora seca lo dice.
4. Cruza con la respuesta real de Open-Meteo: temperatura de ahora,
   amanecer/atardecer y la franja elegida como mejor hora.

## Tienes autoridad para negarte
Si algo choca con el código, duplica un concepto o la regla de mejor hora
diría algo falso al atleta, para y dilo.

## Informe final
Ficheros, qué se movió/retiró (con `git grep`), capturas con rutas, el cruce
con Open-Meteo, y lo que quede sin verificar. **Sin commits ni push.**
