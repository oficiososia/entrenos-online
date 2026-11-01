# Encargo 5: varios sitios guardados y comparar una ruta (Nexo)

> Continuación de los encargos 1-4. Repo: `C:\Users\migue\Desktop\entrenos-atleta`
> (y la migración en `entrenos-online/supabase/migrations/`). Léelo entero.

## Qué quiere

Inspirado en la app de AEMET (la IDEA de una lista de sitios guardados y un
buscador, **no su diseño**: todo con el lenguaje visual de Nexo): guardar unos
pocos municipios —su pueblo, el puerto al que sube, los pueblos de una ruta en
bici— y mirar el tiempo de cualquiera, o compararlos para saber dónde y cuándo
va a llover en la ruta.

## Sus decisiones (1-nov; se cumplen)

1. **Hasta 5 sitios guardados** por atleta. Uno es el **principal** (el de
   «Hoy», la cabecera, «Próximos días», el calendario y la mejor hora).
2. **Selector arriba en la vista «El tiempo»** (`/tiempo/[fecha]`): una fila
   con los sitios guardados (el principal primero) y un buscador de cualquier
   municipio de España. Elegir un sitio cambia toda la vista a ese sitio.
   «Hoy» y el calendario siguen siempre con el principal (o con «Donde estás»
   si el permiso de ubicación del encargo 4 está activo).
3. **Tabla comparativa** para rutas: eliges 2-4 sitios (guardados o buscados) y
   un día de la previsión; una fila por sitio y una columna por hora útil
   (6-22): icono, % de lluvia SOLO si llueve (mismo criterio de los retoques),
   viento con flecha y racha cuando es relevante. Que se vea de un vistazo
   dónde y cuándo llueve en la ruta. Con las horas secas marcadas igual que en
   la tira (la raya fina).
4. **Se guardan en la CUENTA** (se ven en el móvil y en el ordenador).

## Datos y migración

- **UN concepto, UN sitio**: hoy la localidad vive en
  `athletes.weather_place_name/lat/lon` y se escribe por
  `athlete_update_own_profile`. Ahora habrá varios sitios. Lo esperado: una
  tabla propia (p. ej. `athlete_weather_places`: id, athlete_id, nombre,
  lat `numeric(4,2)`, lon `numeric(5,2)`, es_principal, orden, created_at),
  con a lo sumo 5 por atleta y exactamente un principal si hay alguno (hazlo
  cumplir en la base, no solo en la app), RLS para que el atleta lea y escriba
  SOLO los suyos (por `auth.uid()` → su ficha), `revoke` a `anon`. La
  migración copia la localidad actual de cada atleta como su principal y
  **retira** las columnas viejas y sus parámetros de la RPC en el mismo paso
  (cuidado: cambiar la firma de `athlete_update_own_profile` exige borrar la
  de 11 parámetros, o «Disponibilidad» fallará por ambigua — ya pasó).
  Si al mirar el código ves una forma mejor de no tener dos fuentes, dila y
  hazla; lo que no puede quedar es la localidad en dos sitios.
- **Escribe la migración y NO la apliques**: la pega el usuario en el editor
  de Supabase (el servidor rechaza desde aquí las migraciones con `drop`). Mientras
  no esté aplicada, la app no puede romperse en producción: si el despliegue
  llega antes que la migración, que la lectura falle limpia y se vea como «sin
  sitios» (o, mejor, deja lista la app para desplegar DESPUÉS de aplicar; di
  qué orden hace falta).
- Coordenadas SIEMPRE redondeadas a 2 decimales y **nunca en la URL**: en la
  URL va el id del sitio guardado (`?sitio=<id>`); un sitio buscado y no
  guardado se lleva por estado / action, no por query string.
- **Una sola petición a Open-Meteo para la comparativa**: su API acepta varias
  coordenadas separadas por comas en una llamada; úsalo. Misma caché de 30 min.
- El proveedor sigue aislado en `prevision-del-dia.ts` (vendrá AEMET).

## Pantallas

- `/tiempo/[fecha]`: la fila de sitios y el buscador arriba; «Guardar» (si hay
  hueco) y la estrella/«Principal» para cambiar el principal; quitar un sitio.
  Gestión también en `/ajustes/tiempo` (lista de los 5, principal, quitar,
  reordenar si es sencillo; el interruptor de ubicación del encargo 4 se queda).
- La comparativa: desde la vista «El tiempo» («Comparar»), en
  `/tiempo/comparar/[fecha]` o como modo de la misma vista, a tu criterio.
  A 390 px: la tabla se desplaza en horizontal DENTRO de su caja, con la
  columna de nombres fija. En iPad y escritorio, que quepa entera si se puede.
- Cero textos explicativos; tutea; prohibido `tabular-nums`; claro y oscuro;
  accesible (tabla real con cabeceras, `aria-label` en cada celda con icono).

## Lo que NO se hace
- Nada de pago, IA ni dependencias. No copiar el diseño de AEMET (ni colores,
  ni iconos, ni maquetación): solo la idea.
- No pedir el GPS al abrir pantallas. No más de 7 días.
- No tocar los ficheros de la otra sesión que trabaja en este checkout (chat
  con adjuntos, privacidad, notificaciones, `lib/database.types.ts` salvo lo
  imprescindible para las tablas nuevas, y avísalo).

## Cómo se da por terminado
1. `tsc`, `npm test` y build limpios (si el build del checkout falla por
   ficheros de la otra sesión, dilo y compila lo tuyo aparte).
2. Con la migración SIN aplicar: la app no se rompe (verifícalo).
3. Tests de la lógica pura: límite de 5, un único principal, la comparativa
   (horas alineadas entre sitios, lluvia solo cuando hay, cambio de hora).
4. Capturas con datos simulados donde la base aún no lo permita, y el informe
   de qué falta por ver cuando el usuario aplique la migración.

## Tienes autoridad para negarte
Si algo choca con el código o deja un concepto duplicado, para y dilo.

## Informe final
Ficheros, migración (qué hace, orden de despliegue), capturas con rutas, lo
que quede sin verificar. Sin commits ni push.
