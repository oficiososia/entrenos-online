# Proveedores (subencargados) y transferencias internacionales

> Borrador, 23-oct-2026. Censo hecho sobre el código de las dos apps ese día (ver
> `../specs/apis-integracion/garmin/alta-starter.md` §1.3). Lo marcado **[VERIFICAR]**
> se comprueba en la web del proveedor al aceptar su contrato.

El RGPD (art. 28.2 y 28.4) exige que el encargado (el titular) solo use subencargados
con **autorización del responsable** (el entrenador: va en el contrato de encargo) y
con **un contrato que les imponga las mismas obligaciones** (su DPA). Si están fuera
del Espacio Económico Europeo, además una **base para la transferencia** (art. 44-46).

## Subencargados

| Proveedor | Qué hace | Datos que recibe | Dónde | Contrato a aceptar | Transferencia | Estado |
|---|---|---|---|---|---|---|
| **Supabase Inc.** | Base de datos, ficheros y cuentas | Todos | Irlanda (`eu-west-1`) | DPA de Supabase (se acepta desde el panel de la organización) | Los datos están en la UE; la empresa es de EE. UU. → cláusulas contractuales tipo de su DPA [VERIFICAR] | ❌ Aceptar el DPA. **Ojo:** el proyecto está en la organización de Supabase de oficiosos, no en la de Miguel: lo acepta quien la administra |
| **Vercel Inc.** | Alojamiento y funciones de las dos apps | Todo el tráfico | Funciones en Dublín (`dub1`); red global | DPA de Vercel (en su web; se incorpora a sus términos) [VERIFICAR] | EE. UU.: Marco de Privacidad de Datos UE-EE. UU. y/o cláusulas tipo [VERIFICAR] | ❌ Comprobar y guardar copia |
| **OpenAI** (API) | El asistente de IA del entrenador y el dictado por voz | Contexto de entrenamiento del atleta, texto y audio del entrenador | EE. UU. | DPA de OpenAI para la API (formulario en su web) [VERIFICAR] | EE. UU.: cláusulas tipo de su DPA / Marco de Privacidad [VERIFICAR] | ❌ Firmar el DPA. Valorar pedir **retención cero** de datos |
| **Open-Meteo** | El tiempo que hizo en cada actividad | Coordenada y fecha (sin identidad) | UE (Suiza/Alemania) [VERIFICAR] | Sus condiciones; el plan gratuito es **no comercial** (encaja hoy, sin lucro) | — | ✅ Mientras no haya lucro. **No** se usa con datos de Garmin |
| **CARTO / OpenStreetMap, BRouter, IGN** | Mapas, rutas y desnivel | Zona o puntos de una ruta, sin identidad | Varios | Sus condiciones de uso | — | ✅ Mencionados en la política |

Notas:

- **El cliente MCP** (`app/api/mcp/route.ts` de la app del entrenador) solo funciona si
  el entrenador lo configura con su propio agente: el entrenador es quien decide
  mandarle datos. No es un subencargado del titular, pero **nunca** puede recibir
  datos de Garmin (acuerdo de Garmin §5.2(o)).
- **ExerciseDB** (imágenes de ejercicios de fuerza en la app del entrenador) no recibe
  datos de nadie; su licencia es de uso personal y hay que quitarlo si algún día hay
  lucro (`lib/strength/exercisedb.ts`).
- **Vercel Web Analytics** (solo app del entrenador) no usa cookies ni identifica.

## Terceros que NO son subencargados

intervals.icu y Garmin (cuando haya alta): el atleta conecta **su** cuenta con ellos. Cada uno es
responsable de lo que hace con sus datos según sus propias condiciones; nosotros
recibimos o enviamos lo que el atleta autoriza. Por eso van en la política como
**origen o destino** de datos, no como proveedores nuestros.
