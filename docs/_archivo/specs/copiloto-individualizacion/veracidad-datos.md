# Veracidad de datos del motor de individualizacion

> Estado: **auditoria pre-implementacion**. Fecha: 2026-07-01.
> Proposito: verificar que TODO numero/afirmacion que va a MOVER EL MOTOR tiene fuente real,
> y separar VERIFICADO (medido) / HEURISTICA (practica, etiquetar) / INVENTADO (corregir antes de codificar).
> Metodo: cada DOI comprobado contra la fuente real via web; se contrasta el numero citado con lo que dice el estudio.

---

## Tabla-ledger

| # | Numero / afirmacion (donde se usa) | Fuente citada | Verificacion real | Veredicto | Valor correcto / matiz |
|---|---|---|---|---|---|
| 1 | **Taper: reducir volumen 41-60%, mantener intensidad** (`TAPER_BY_METHODOLOGY`, D-C, diseno 2.4) | Bosquet 2007, MSSE | DOI/paper REAL. n=27 estudios. Optimo: taper ~2 sem, volumen bajado **41-60% exponencial**, sin tocar intensidad ni frecuencia (ES volumen 0.72; intensidad 0.33; frecuencia 0.35). Coincide exacto. | **VERIFICADO** | Correcto. `intensity_pct` 0.95-1.0 esta bien; el 0.85 del diseno original contradice la fuente (rojo, ver abajo). |
| 2 | **Riesgo lesion salta sobre >30% semanal** (`computeRampRate`, cap rampa, foundation P1) | Nielsen 2014, JOSPT, doi:10.2519/jospt.2014.5164 | DOI/paper REAL. n=874 corredores **novatos**. >30% en **2 semanas** de *distancia de carrera* = mas lesion vs <10%. Es DISTANCIA, no CTL, y novatos. | **VERIFICADO** (con matiz de transferencia) | El numero 30% es real, pero aplica a distancia de carrera en novatos, no a CTL en cualquier atleta. El propio doc lo advierte (P#2). No usar como ley de CTL. |
| 3 | **La regla del 10% no tiene soporte** (foundation P1) | Buist 2008, doi:10.1177/0363546507307505 | DOI/paper REAL (AJSM, GRONORUN). RCT: programa graduado 13 sem vs estandar 8 sem = **misma tasa de lesion**. Apoya "10% sin soporte". | **VERIFICADO** | Correcto tal como se usa (como negativa, no como regla). |
| 4 | **ACWR no es predictor mecanicista** (comentario en `computeRampRate`, foundation P1) | Impellizzeri 2020, IJSPP 15(6):907-913, doi:10.1123/ijspp.2019-0864 | DOI/paper REAL. Concluye: "no hay evidencia que soporte ACWR"; artefacto estadistico de ratio. | **VERIFICADO** | Correcto. Se usa como caution, no como palanca. Bien. |
| 5 | **Polarizado +11.7% VO2peak** (foundation anexo; base de "mantener intensidad") | Stoggl & Sperlich 2014, doi:10.3389/fphys.2014.00033 | DOI/paper REAL. n=48, 9 sem. POL: **+11.7% VO2peak** (+6.8 ml/kg/min), +17.4% TTE. Coincide. | **VERIFICADO** (el numero) | El +11.7% es correcto. PERO: este estudio es de *distribucion de intensidad*, NO de taper. Citarlo en `TAPER_BY_METHODOLOGY` para "mantener intensidad en polarizado" es fuera de alcance -> reatribuir a Bosquet/Mujika. |
| 6 | **Ventaja polarizado pequena y condicional; SMD 0.24 VO2 / -0.01 TT** (foundation P0-intensidad) | Silva Oliveira, Boppre & Fonseca 2024, Sports Med, doi:10.1007/s40279-024-02034-z | DOI/paper REAL. Autores y titulo coinciden. VO2peak **SMD 0.24 [0.01, 0.48]** p=0.040; time-trial **SMD -0.01 [-0.28, 0.25]** p=0.92 (sin ventaja). Coincide exacto. | **VERIFICADO** | Correcto y bien matizado (ventaja solo en VO2, no en TT ni a largo plazo). |
| 7 | **Secuencia PYR->POL > etiqueta** (`phase_sequence_factor` direccion, diseno 2.2) | Filipas 2022, doi:10.1111/sms.14101 | DOI/paper REAL. n=60 corredores **hombres** bien entrenados, 16 sem. PYR->POL mejor (~3% VO2peak, ~1.5% 5k TT). Valida la DIRECCION. NO cuantifica shifts por zona. | **VERIFICADO** (direccion) / los **%** son HEURISTICA | La direccion esta respaldada. Los `+15%/-10%` por zona NO estan en Filipas. El doc ya lo marca como estimado -> mantener etiqueta explicita. |
| 8 | **`phase_sequence_factor` magnitudes: +15% Z1-Z2, -10% Z4-Z5, etc.** (diseno 2.2) | "Filipas 2022" (implicito) | Filipas NO da estos porcentajes. Son valores de ingenieria plausibles. | **HEURISTICA** (etiquetar, no citar Filipas como fuente del numero) | Mantener numeros como default configurable; rationale: "direccion Filipas 2022, magnitudes estimadas". |
| 9 | **Limitador deporte-especifico; k=0.10 sesgo** (`LIMITER_BONUS`/`k_limiter`, diseno 2.3) | Joyner & Coyle 2008, doi:10.1113/jphysiol.2007.143834 | DOI/paper REAL. Establece VO2max/LT/economia como determinantes deporte-especificos. **NO cuantifica** ningun % de reparto inter-disciplina. | direccion **VERIFICADO** / **k=0.10 HEURISTICA** | El doc ya lo dice (0.08 fijo era inventado; k proporcional es mas honesto pero sigue sin RCT). Etiquetar `[heuristica]`. No hay RCT de % optimo en triatlon. |
| 10 | **Cap rampa absoluto 5-8 CTL/sem; sub-cap 5 carrera** (D-B, `cap = min(0.30*ctl, 8)`) | Coggan/Allen (practitioner) | Guia de practitioner, no peer-reviewed. Nielsen (correr) da el 30%, no el absoluto. | **HEURISTICA** | Correcto como esta etiquetado. El hibrido 5/8 es razonable pero es juicio de ingeniero + practitioner, no evidencia. |
| 11 | **TSB objetivo +15/+25 dia A** (panel, `target_ctl`/taper) | Coggan/Couzens/Friel (practitioner) | Convencion de practitioner. Sin RCT que valide el rango exacto. | **HEURISTICA** | Correcto. Etiquetar `[heuristica]`. Default +20 aceptable. |
| 12 | **Constantes PMC CTL=42d / ATL=7d** (2.4, foundation) | Coggan/Allen, "Training and Racing with a Power Meter" | Defaults documentados y estandar de facto de la industria (EWMA 42/7). Verificado como convencion. | **VERIFICADO como convencion** (no como fisiologia RCT) | Correcto. Es estandar de industria, no ley fisiologica. Bien etiquetado como "estandar Coggan". |
| 13 | **Descarga flexible 4-8 sem; volumen -40/60% en deload** (diseno 2.4, param #3, D-A locked) | Bell 2022, doi:10.3389/fspor.2022.1073223 | DOI/paper REAL. PERO es **estudio cualitativo de percepciones de coaches en fuerza/fisico-culturismo**, no medicion de magnitud ni resistencia. | **HEURISTICA** (transferencia parcial) | El -40/60% NO es un resultado medido de Bell. Es practica. Etiquetar `[heuristica, transferencia de fuerza]`; no presentar como dato de resistencia. |
| 14 | **IM 75-80% aerobico** (mockup `buildWeeks`, comentario) | (sin cita en el codigo) | Consistente con literatura TID de Ironman (~69% Z1 + 25% Z2 sub-LT). | **VERIFICADO en direccion** (numero de mockup, no de motor) | Es dato de mockup de ejemplo, no mueve el motor real. Aceptable como ilustracion. |
| 15 | **Anclaje FTP/CP/MLSS no intercambiables** (foundation P0, vector de perfil) | Karsten 2021, doi:10.3389/fphys.2020.613151 | DOI/paper REAL. n=17. CP > FTP (256 vs 249 W, 91.7% prob). No intercambiables. Coincide. | **VERIFICADO** | Correcto. |
| 16 | **Migracion zone_templates: Z3=12% build larga, Z5-Z8<8%, etc.** (todos los `target_pct`) | "Laursen 2002, Friel Triathlete" | Laursen 2002 es **HIIT** (Laursen & Jenkins, Sports Med), NO un estudio Ironman de Z3 race-pace. El dato IM-TID real es de Munoz/Esteve-Lanao 2014, no Laursen 2002. Los `target_pct` concretos (12, 6, 20, 21...) NO salen de ningun estudio. | **INVENTADO (numeros) + cita mal atribuida** | Los porcentajes por zona son heuristica de ingenieria. Reatribuir la cita (quitar "Laursen 2002" como fuente del numero) y etiquetar los `target_pct` como plantilla heuristica, no como medida. |
| 17 | **Vectores OBJ del mockup: z2dev, umbral, durab, tecnica, vo2, fuerza, taper** (arrays `z:[...]`) | (sin cita) | Ningun estudio define estos 7 vectores de 8 zonas. Son valores de diseno del mockup. | **INVENTADO (si migran al motor)** | OK como mockup ilustrativo. Si alimentan el motor real hay que derivarlos de `methodology_zone_templates` + evidencia, no hardcodearlos. Marcar como placeholder visual. |
| 18 | **Arrays Z por fase del mockup (BASE/BUILD/PEAK/TAPER/RACE)** | (sin cita) | Valores de ejemplo de la foto de Sara. No mueven el motor determinista (el motor lee de BD). | **INVENTADO pero inocuo** (mockup) | Solo ilustracion. No codificar como fuente de verdad. |

---

## ROJOS: numeros a corregir o etiquetar ANTES de implementar

1. **`intensity_pct = 0.85` del taper (diseno.md 2.4 `TAPER_BY_METHODOLOGY`) CONTRADICE la evidencia.**
   Bosquet 2007 (VERIFICADO) manda **mantener intensidad**. Subir a 0.95-1.0 (ya decidido en D-C). El 0.85 debe desaparecer del codigo, no solo del texto.

2. **Reatribuir la cita del "mantener intensidad" en taper.** Hoy el diseno cita Stoggl & Sperlich 2014 dentro de `TAPER_BY_METHODOLOGY`. Ese estudio es de distribucion de intensidad, no de taper. La fuente correcta es **Bosquet 2007 / Mujika & Padilla 2003**. Cambiar la cita.

3. **Migracion `zone_templates_distance`: los `target_pct` son heuristica, no medida, y la cita "Laursen 2002" esta mal atribuida.**
   Laursen 2002 = HIIT, no Ironman-Z3. Quitar esa cita como respaldo del numero; reatribuir a Munoz/Esteve-Lanao 2014 (IM-TID) + Friel (practitioner). Marcar TODOS los porcentajes por zona como plantilla heuristica de ingenieria, no como valores derivados de un estudio. La direccion (larga distancia enfatiza Z3, corta enfatiza Z5-Z8) SI es defendible; los numeros exactos no.

4. **`k = 0.10` del sesgo del limitador: HEURISTICA, no dato.** Joyner & Coyle 2008 (VERIFICADO) avala que el limitante es deporte-especifico, pero NO da ningun %. Todo rationale que use el bonus debe llevar `[heuristica del entrenador]`, nunca `[evidencia solida]`. (El doc ya lo asume; asegurar que el codigo lo emita asi.)

5. **Deload -40/60% citado como Bell 2022: transferencia debil.** Bell 2022 (VERIFICADO existe) es cualitativo, de fuerza, sin magnitud medida. Etiquetar `[heuristica, transferencia de fuerza]`; no presentarlo como dato de resistencia.

6. **`phase_sequence_factor` magnitudes (+15%/-10%...): direccion Filipas OK, numeros NO.** Emitir siempre en rationale: "direccion validada por Filipas 2022; magnitudes estimadas". No citar Filipas como fuente del porcentaje.

7. **Vectores OBJ del mockup (z2dev/umbral/durab/vo2/...) NO deben migrar al motor tal cual.** Son placeholders visuales sin fuente. Si el motor necesita perfiles-objetivo, derivarlos de `methodology_zone_templates` + evidencia, no hardcodear los arrays del HTML.

**Verde (usar tal cual, bien etiquetado):** taper 41-60% (Bosquet), >30% carrera novatos (Nielsen, con matiz), ACWR-no-mecanicista (Impellizzeri), 10%-sin-soporte (Buist), ventaja polarizada condicional SMD 0.24/-0.01 (Silva Oliveira), FTP!=CP (Karsten), CTL/ATL 42/7 (convencion Coggan), +11.7% VO2peak (Stoggl, pero solo como dato de TID, no de taper).

**Regla de oro para el codigo:** todo lo que sea Coggan/Allen/Friel/Couzens o "practica" -> marcador `[heuristica]`. Solo Bosquet, Nielsen, Impellizzeri, Buist, Silva Oliveira, Filipas (direccion), Karsten, Joyner (direccion) pueden llevar `[evidencia]`. Ningun `target_pct` de plantilla ni ninguna magnitud de shift por zona lleva `[evidencia]`.
