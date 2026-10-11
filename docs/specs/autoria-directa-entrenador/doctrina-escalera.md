# Doctrina de escalera — extraída del histórico real del entrenador

> **De dónde sale.** No es teoría elegida: es medición de las dos fuentes reales
> del coach. **Fuente A** = 2 años de TrainingPeaks (1.099 filas, 44 escaleras
> reales, 230 sesiones; análisis en
> [`progresiones.md`](../importacion-historico-coach/progresiones.md), reglas
> R1-R6). **Fuente B** = su catálogo Excel en BD (bloques con escalera completa
> de ≥8 peldaños; 28 bloques muestreados por zona×disciplina, block_ids citados).
> Redactado 2026-07-31 tras el A/B de modelos que demostró que el techo de
> calidad era el contrato del generador, no el modelo
> (`docs/_archivo/specs/eje2-contenido/ab-mini-vs-gpt5.md`).
>
> **Decisión del coach que encuadra todo**: la progresión NO es solo reglas —
> hay "toque" (cambia distancias, sube distancia bajando repes…). Por eso la
> doctrina se divide en tres alturas: **ley dura** (código), **repertorio con
> pesos** (config medida), **toque** (agente peldañista). La dosis es ley, la
> forma es del agente, el gusto lo puntúa el juez.

## 1. El hallazgo estructural: "peldaño" son DOS ejes, no uno

| Eje | Dónde vive hoy | Qué escala | Evidencia |
|---|---|---|---|
| **Peldaño-tier** (consolidación) | `workouts.variation_index` del catálogo | MISMA dosis, menos fragmentación (más continuo, menos repes) | iso en 8-9 de 10 peldaños de los 28 bloques muestreados; Run Z4 bl.41: 14-15.000 m clavados del p1 al p10 |
| **Peldaño-semana** (dosis) | El calendario real del coach | Volumen ×1,20 mediano por semana cuando sube (65% entre +10% y +20%) | R3, 75 subidas medidas; el volumen del catálogo solo salta ENTRE bloques hermanos (bl.39→41: 11.000→15.000 m) |

**Consecuencia para el motor**: la escalera semanal no debe recorrer el
`variation_index` como si fuera carga — debe combinar los dos ejes: la DOSIS
semanal sigue la banda de R3 (y la ondulación del mesociclo, que ya existe), y
la CONSOLIDACIÓN avanza como textura dentro de la familia. Hoy ambos ejes van
aplastados en un solo índice.

## 2. Ley dura (validadores de código; valores en config, no hardcodeados)

1. **Tope de tramo continuo por zona×disciplina** (techos observados, ni un
   metro más sin aviso):

   | | Nado | Bici | Carrera |
   |---|---|---|---|
   | Z4 | — (muestra corta) | 60' en puerto / **2' en llano** (el contexto manda) | 15.000 m (solo peldaño 10) |
   | Z5 | 400 m | 15' | 5' |
   | Z6 | **100 m** | 20' (progresivo PZ3→PZ6) | **400 m** (jamás más, en 20 bloques) |
   | Z7 | **100 m** | 50" | 1'50" |
   | Z8 | 75 m | **30"** | 500 m |

2. **Repeticiones máximas: <30 SIEMPRE.** El coach jamás prescribe 40x400 ni
   92x25 (lo que generaron los modelos sin ley). Topes reales: carrera 28x200
   (bl.183), nado 24x25 (bl.259), bici 20x1' (bl.22).
3. **El descanso se ACOPLA a la longitud de la repetición (creciente)**:
   carrera Z8 R=2'(100m)→3'(200m)→5'(300m)→7-8'(400-500m); nado Z8
   5"(25m)→1'45(50m)→2'45(75m). Excepciones medidas que la config debe
   permitir declarar: bici Z7 (R'=3-4' FIJO aunque el trabajo suba) y nado Z5
   (r=100 **metros** fijo — el descanso del nado se mide en metros, no tiempo).
4. **En nado, dentro de una escalera, la zona NO se mueve (22/22) y el
   descanso casi tampoco (97%)** (R2). En bici es donde más juego hay (74%/60%).
5. **Banda de progresión de dosis cuando sube: ×1,10-1,25** (mediana ×1,20).
   Pasos concretos observados: +1 repetición (mediana) o +2' de intervalo.
6. **La escalera TERMINA CON FRENO (82%)**: descarga, recorte (G18: pico
   3x10' → reinicio 4x2'), o activación pre-carrera (solo calentamiento). Solo
   el 25% pica en el último peldaño. Un plan cuya escalera acaba en máximo es
   sospechoso por defecto.
7. **Dimensión de prescripción**: bici SIEMPRE minutos (12/12 bloques); nado
   SIEMPRE metros (14/14); carrera mixta — Z4/Z6/Z8 del catálogo van en METROS
   (bl.39/41: `11x1000`, `5000+4000+3000+2000+1000`), rodaje/tempo en minutos.
8. **El peldaño es ZONA-RELATIVO, jamás lleva ritmo embebido.** La prescripción
   dice "19x1000Z3"; el ritmo real lo pone DESPUÉS el atleta concreto vía la
   cascada nivel → umbral del atleta → override por zona
   (`level_thresholds` → `athlete_thresholds` → `athlete_zone_overrides`, con
   `zone_definitions` como fracciones del umbral). Cualquier tiempo/pace que
   aparezca en la contabilidad del catálogo (tiempo-en-zona, duraciones
   nominales) es referencia de dosis, no prescripción de ritmo. (Decisión del
   coach, 2026-08-01. Nota de estado: la cascada existe en esquema pero está
   SIN SEMBRAR — chip abierto.)
9. **Z1/Z2 (y en gran parte Z3): SIN escalera de catálogo.** 0 bloques con
   escalera completa en la Fuente B, en las tres disciplinas; las 8 escaleras
   aeróbicas de la Fuente A progresan duración simple. Doctrina: **sesión
   computada** — zona + duración derivada del presupuesto semanal (que ya
   ondula con el mesociclo). Los bloques-relleno "continuo" de 1 peldaño se
   retiran del catálogo.

## 3. Repertorio con pesos (la brújula del agente, por zona)

Distribución medida de palancas en las transiciones del histórico (R3 §3.3)
cruzada con la textura del catálogo:

| Zona | Mecánica dominante | Pesos medidos (sube/iso/baja) | Textura del catálogo |
|---|---|---|---|
| **Z3** | Consolidación | 29/36/31 (n=16) | — (sin escaleras B; confianza media) |
| **Z4** | **Ondulación**: sube Y recorta casi por igual | 43/11/**46** (n=36) | **~70% de peldaños con COMPUESTOS/pirámides en carrera** (bl.41 p6: `5000+4000+3000+2000+1000`); descanso 1'30→5' creciente |
| **Z5** | Volumen sube | 47/23/30 (n=30) | carrera: pirámides iso 13-16'; bici: plateau y salto +50% entre bloques |
| **Z6** | **Volumen sube** (la que más) | **58**/18/24 (n=38) | bici ~60% compuestos; carrera calca familia 4N.x (5.600 m fijos, R' se evapora) |
| **Z7** | Isovolumen | 25/**75**/0 (**n=5, confianza BAJA**) | bici: ciclos simétricos 400-500"→800-1000"→400-500", R' plano |
| **Z8** | **Arquitectura del descanso** (R6) | volumen CLAVADO (180" hist., 240" catálogo bl.273/276) | macro-descanso se evapora (5'→3'→2'→0), reparto migra hacia intervalos largos |
| **Z6 nado** | ← también DESC-ARQ | — | bl.142/143: 500-750 m clavados, R' 150→300; **extiende R6 más allá de lo que decía el doc** |

Tres palancas de subida, usadas casi por igual (el agente ELIGE, no repite):
+1 rep con intervalo fijo · +2' de intervalo con reps fijas · acortar descanso
para permitir más reps (G29: 1'→40" habilita 5→10).

## 4. El toque — mandato del agente peldañista

El coach no aplica fórmulas: en Z4 sube el 43% y recorta el 46% de las veces;
cambia distancias, sube distancia bajando repes, mete una pirámide cuando el
bloque lo pide. Eso NO se codifica con `if`s — es un agente con este mandato:

- **Recibe**: la familia (andamio + peldaños existentes), el punto del
  mesociclo (semana n/N, tipo CARGA/IMPACTO/REC), el repertorio de su zona
  (§3) y la ley dura (§2) ya inyectada como restricciones verificables.
- **Escribe como el coach** (R4): edita UNA isla del texto y deja el andamio
  verbatim (66% de las transiciones reales; nado 81% de texto intacto). Nada
  de regenerar la sesión entera para cambiar dos números.
- **Varía de verdad**: alterna palancas entre semanas; puede consolidar,
  recortar o reiniciar (G18) — el 46% de recortes de Z4 es parte del método,
  no un fallo.
- **No decide dosis total** (la pone la banda ×1,10-1,25 + la ondulación del
  meso) **ni viola la ley** (los validadores rechazan y se regenera la pieza).
- **El juez puntúa la forma** (variedad, fidelidad al estilo, coherencia con
  la zona) — la estética no se prohíbe por schema, se evalúa.

## 5. Cambios de contrato que esta doctrina ordena

1. `generateLadderProposal` (lib/ai/catalog-generators.ts): **eliminar** el
   `superRefine` que exige reps no-crecientes/tamaño no-decreciente (prohíbe
   las pirámides que el coach usa en el 70% de Run Z4) y el iso-volumen
   forzado; **añadir** validadores de ley dura §2 (topes continuos, <30 reps,
   acople de descanso por zona, dimensión de prescripción).
2. Separar los dos ejes del §1 en el motor (peldaño-tier ≠ peldaño-semana).
3. Z1/Z2 → sesiones computadas; retirar los bloques-relleno de 1 variación.
4. Parámetros del §2-§3 en config/tabla (doctrina configurable, no constantes).
5. Huecos de datos a cerrar antes de regenerar catálogo: bici Z4 (solo 2
   bloques), peldaños 1 ausentes (bl.216/224/241), bloques duplicados exactos
   (bl.259≡260, bl.522≡523).

## 5.bis Ley del detector (aprendida rechazando la tanda 2)

Antes de decidir en qué peldaño está un entreno suelto, **compara siempre con
la familia hermana o columna vecina que tenga escalera completa al mismo nivel
y el mismo total**. La hipótesis del coach ("el único es el LÍMITE de la
progresión") es un buen *default*, pero **no es universal**: en
carrera/Z8/mantenimiento el entreno existente (`6x10" prog a Z8 r=2’`) resultó
ser el **suelo**, no el techo — lo probó `bl.287` (hermana
`desarrollo_generico`, mismo N3, mismo total 60″), cuyo `vi1` es
estructuralmente idéntico. Generar "hacia abajo" desde un suelo produce filas
degeneradas casi idénticas entre sí.

Corolarios:

1. **Si existe molde de Borja para esa mecánica, se CALCA — no se extrapola de
   principios.** La familia hermana completa es siempre mejor guía que la
   doctrina general.
2. **La forma del techo depende de la ESCALA de la dosis, no solo de la zona.**
   A 60″ el techo es pieza única continua (`bl.287 vi10 = 60"Z8`); a dosis alta
   Borja **nunca** consolida a una pieza y remata en dos con el mayor
   macro-descanso de la escalera (`bl.291 2x300 R=6’`, `bl.292 2x400 R=7’`,
   `bl.294 2x500 R=8’`).
3. **El anidamiento `Nx(Mx…)` es propio de dosis altas** (≥600 m en la hermana);
   a escala de 60-120″ no aparece nunca.
4. **`"prog a Z8"` = progresivo HASTA la zona**: el tiempo EN zona es ~50% del
   tiempo de intervalo (`notes='30"'` con 6×10″; `zone_volume_seconds=60` con
   6×20″). Al validar el invariante hay que separar *trabajo de intervalo* de
   *tiempo en zona* — no son lo mismo en las coordenadas progresivas.

## 6. Confianza por celda

Alta: Z4/Z6/Z8 carrera, Z5/Z6/Z8 bici, Z6/Z8 nado (doble fuente coincidente).
Media: Z3 (solo Fuente A, mecánica inferida), Z5/Z7 nado (sin histórico A).
Baja: Z7 (n=5 en A), bici Z4 (2 bloques en B). Donde la confianza es media o
baja, el agente peldañista hereda el repertorio de la zona vecina más cercana
y lo declara en su rationale.
