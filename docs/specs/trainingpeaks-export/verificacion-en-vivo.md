# Verificación en vivo — pegado/import a TrainingPeaks (20 minutos)

**Para**: el coach, con su propia cuenta de TrainingPeaks. Nadie más puede
correr esto — no tenemos cuenta de TP y no vamos a crear ninguna.
**Por qué**: `formato.md`, `importacion.md` y `plan-completo.md` (los tres
documentos de investigación de esta misma carpeta) están construidos sobre
documentación oficial de TP + inferencia razonada, pero **tres puntos
concretos nunca se han probado contra una cuenta real**. Este guion los prueba,
uno por uno, con una casilla por comprobación para que puedas decirme qué
falló sin escribir un párrafo.

**Fecha**: agosto 2026. **Duración estimada**: ~20 minutos.

---

## 0. Antes de empezar

Tres ficheros de ejemplo ya generados a partir de datos reales, listos en
`docs/specs/trainingpeaks-export/ejemplos/`:

| Fichero | De dónde sale | Qué prueba |
|---|---|---|
| `ejemplo-ciclismo.zwo` | Plan real "Ironman Vitoria 2027", sesión del 2026-09-08 | Import básico de bici — 1 bloque continuo (76' Z1) |
| `ejemplo-carrera.zwo` | Mismo plan, sesión del 2026-09-12 | Import básico de carrera — 1 bloque continuo (76' Z2) |
| `ejemplo-carrera-intervalos.zwo` | Catálogo — bloque #548 (Carrera · Z6 · N3), peldaño 3 | Import de una serie con REPETICIONES (16 bloques XML: 4×(1'45" fuerte + 3' suave + 30" fuerte + 4' suave)) — la prueba que de verdad importa: ¿sobrevive la estructura completa, no solo un bloque suelto? |

Nota honesta sobre los dos primeros: son sesiones simples (un solo bloque
continuo) porque, al escanear TODAS las sesiones de bici/carrera del plan real
que SÍ producen `.zwo` (105 candidatas), ninguna tenía más de 1 bloque — las
series de intervalos de este plan en carrera son casi todas **por distancia**
(`24x800Z3`, etc.), y esas nunca llegan a `.zwo` por diseño (ver §5 de
`formato.md`): degradan a texto porque convertir metros→segundos exigiría
inventar una velocidad. Por eso el tercer fichero (del catálogo, con
repeticiones de verdad) es el que más información nueva te va a dar.

---

## 1. Importar los tres `.zwo` a tu Workout Library (5 min)

1. Entra en TrainingPeaks → **Calendar** → en la barra lateral de la
   izquierda, **Workout Library** → botón **Import**.
2. Selecciona los tres ficheros de `docs/specs/trainingpeaks-export/ejemplos/`
   a la vez (o de uno en uno, como prefieras — el import múltiple también es
   parte de lo que confirma `plan-completo.md` §3.2).
3. Confirma el import.

**Qué esperamos**: los tres aparecen en tu Workout Library sin error. Es la
parte MEJOR confirmada de los tres documentos (fuente oficial explícita:
*"Coaches and athletes can import planned .zwo files into their TrainingPeaks
Workout Library"*) — si esto falla, es la sorpresa más grande de las tres.

- [ ] **1.1** Los tres ficheros se importaron sin error.
- [ ] **1.2** El import de varios ficheros a la vez funcionó (si lo probaste así).

---

## 2. Título y descripción — lo NUNCA confirmado (3 min)

Esto es lo que `formato.md` §3.2 marca explícitamente como **no verificado**:
si `<name>`/`<description>` del `.zwo` aterrizan como **Título**/**Descripción**
del workout ya importado en TP, o si aterrizan en otro sitio / se pierden.

Abre cada uno de los tres workouts importados en tu Workout Library y mira:

| Fichero | `<name>` del `.zwo` (lo que esperamos ver como Título) | `<description>` del `.zwo` (lo que esperamos ver como Descripción) |
|---|---|---|
| `ejemplo-ciclismo.zwo` | `Ciclismo · Activar y recuperar · 76' continuo Z1` | `76' continuo Z1` |
| `ejemplo-carrera.zwo` | `Carrera · Desarrollo · 76' continuo Z2` | `76' continuo Z2` |
| `ejemplo-carrera-intervalos.zwo` | `Carrera · Z6 · N3 · 4x(1'45"+30") — bloque #548 peldaño 3` | `4x(1'45"Z6 r=3'Z1 + 30"Z6)R=4'Z1` |

- [ ] **2.1** El Título del workout importado coincide con `<name>` (o dime
      dónde apareció si no fue ahí).
- [ ] **2.2** La Descripción coincide con `<description>` (o dime dónde
      apareció si no fue ahí).
- [ ] **2.3** La gráfica de intervalos de `ejemplo-carrera-intervalos.zwo`
      muestra los 4 picos (fuerte-suave-fuerte-suave × 4), no un bloque plano.

---

## 3. "Copiar bloques" / "Copiar descripción" — pegado en vivo (5 min)

Esto prueba el botón que más usas: **Biblioteca → un bloque → escalera de
progresión → botones de copiar de un peldaño**. Usamos el mismo peldaño que ya
probamos en el punto 2 para poder comparar el `.zwo` (estructura real) con el
texto pegado (lo que hace HOY la mayoría de tus sesiones, porque natación y
las series por distancia nunca llegan como `.zwo`).

1. Ve a **`/library/blocks/548`** en la app (Carrera · Z6 · N3).
2. En la escalera de progresión, busca la fila **③** (peldaño 3 — notación
   `4x (1'45" @ Z6 + descanso 3' @ Z1 + 30" @ Z6 + descanso 4' @ Z1)`).
3. Pasa el ratón por el primer icono de copiar (portapapeles) de esa fila —
   el tooltip debería decir que copia **"calentamiento + principal + vuelta a
   la calma"** (si el bloque tiene calentamiento/vuelta asociados, que hoy sí
   los tiene). Haz clic.
4. Pega el resultado en un documento cualquiera (o directo en el campo
   Description de un workout de tu Workout Library) y compara con esto, que
   es exactamente lo que debería salir:

   ```
   Calentamiento:
   10' Z1 · 3' Z2 · 2' Z3

   Principal:
   4x (1'45" @ Z6 + descanso 3' @ Z1 + 30" @ Z6 + descanso 4' @ Z1)

   Vuelta a la calma:
   10' Z1
   ```

5. Repite con el segundo icono ("Copiar descripción"). Debería salir:

   ```
   4x(1’45"Z6 r=3’Z1 + 30"Z6)R=4’Z1
   ```

- [ ] **3.1** "Copiar bloques" produjo EXACTAMENTE el texto de arriba (con
      calentamiento y vuelta a la calma incluidos).
- [ ] **3.2** Al pegarlo en TrainingPeaks (Description de un workout, o donde
      tú lo pegues normalmente) se lee limpio: sin caracteres raros, sin
      saltos de línea rotos, sin que TP interprete algo como formato.
- [ ] **3.3** "Copiar descripción" produjo el texto de arriba.

---

## 4. Training Plan + Apply Plan — un plan de UNA semana (6 min)

`plan-completo.md` eligió esta vía como LA oficial para llevar un plan
completo (no solo una sesión) al calendario de un atleta, pero nunca se ha
cronometrado ni probado en vivo. Aquí lo hacemos con un plan mínimo (no las 38
semanas reales) para no perder tiempo.

1. En TrainingPeaks, crea un **Standard Training Plan** nuevo (normalmente
   bajo Workout Library → Training Plans → "+").
2. Añade los tres workouts que ya importaste a los días 1, 2 y 3 de la semana
   1 del plan (arrastrando desde tu Workout Library).
3. Guarda el plan.
4. Usa **Apply Plan** sobre tu propia cuenta (o un atleta de prueba), anclando
   por **fecha de FIN** (no de inicio) — es la opción que encaja con cómo
   construimos nuestros planes (hacia atrás desde la fecha de la carrera).
5. Revisa el calendario: ¿los tres workouts aparecen en las fechas correctas,
   con estructura y descripción intactas?

- [ ] **4.1** Pudiste crear el Training Plan y añadir los 3 workouts sin
      fricción rara.
- [ ] **4.2** "Apply Plan" ancorado por fecha de FIN funcionó como se
      esperaba (los días cayeron donde tocaba, contando hacia atrás).
- [ ] **4.3** Los workouts aplicados al calendario conservan estructura +
      título + descripción (no se perdió nada en el segundo salto
      Library→Plan→Calendar).
- [ ] **4.4** Cronometraste cuánto tardaste en los pasos 1-4 (para decidir si
      compensa un puente automático de terceros — puerta 3 de
      `plan-completo.md` §1): ______ minutos.

---

## 5. Resumen — cópiame esto de vuelta

Lo más rápido para ti: copia la lista de casillas de arriba (1.1 a 4.4),
márcalas ✅/❌, y para cualquier ❌ una frase de qué pasó en su lugar. Con eso
tengo lo que necesito para cerrar (o reabrir) los tres puntos que este repo
lleva marcados como "no verificado" desde julio.
