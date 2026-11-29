/**
 * ORIGINAL; `entrenos-atleta/components/preparacion-carrera/dibujo-del-producto.tsx`
 * es su ESPEJO idéntico (`npm run espejo:check` del atleta). Un cambio aquí se
 * copia allí en el mismo paso.
 *
 * EL DIBUJO DE UN PRODUCTO DE NUTRICIÓN (decisión del dueño, 29-nov): NUESTRO,
 * no la foto de la marca (sus derechos). Uno por tipo (gel: el sobre; bebida:
 * la botella; barrita: el envoltorio; gominolas: tres cubos) en el color del
 * sabor (`colorDeLaVariante`, la tabla de `lib/preparacion-carrera/productos-variantes.ts`)
 * y, si cabe (desde 40 px), la marca en TEXTO en una banda. SVG en línea,
 * pequeño, el mismo en las dos apps: los selectores (`productos-elegidos.tsx`
 * del entrenador, `elegir-productos.tsx` de Nexo), la tabla de productos del
 * entrenador y la tabla «Tus tomas» del A4.
 *
 * Decorativo por defecto (`aria-hidden`): el nombre va siempre en texto al
 * lado. Con `titulo`, es una imagen con nombre. Sin estado ni efectos: vale
 * en el servidor y en el cliente, y en la impresión.
 */
import type { TipoDeProducto } from "@/lib/preparacion-carrera/productos";

const CONTORNO = "rgba(0,0,0,0.45)";
const BANDA = "rgba(255,255,255,0.92)";
const TINTA = "#1f2328";

/** La banda de la marca (x, y, ancho, alto) de cada dibujo, en el lienzo de 48 × 48. */
const BANDA_DEL_TIPO: Record<TipoDeProducto, readonly [number, number, number, number]> = {
  gel: [11, 24, 26, 10],
  bebida: [13, 25, 22, 10],
  barrita: [13, 19, 22, 10],
  gominola: [6, 36, 36, 9],
};

function Forma({ tipo, color }: { tipo: TipoDeProducto; color: string }) {
  const comun = { fill: color, stroke: CONTORNO, strokeWidth: 1.2, strokeLinejoin: "round" as const };
  switch (tipo) {
    case "gel":
      return (
        <>
          <rect x={19} y={4} width={10} height={9.5} rx={1.5} {...comun} />
          <path d="M26 7.5h3" stroke={CONTORNO} strokeWidth={1.2} strokeLinecap="round" />
          <path d="M14 12h20a3 3 0 0 1 3 3v26a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V15a3 3 0 0 1 3-3z" {...comun} />
          <path d="M13 40.5h22" stroke={CONTORNO} strokeWidth={0.8} strokeDasharray="1.5 1.5" />
        </>
      );
    case "bebida":
      return (
        <>
          <path d="M20 8h8v4q7 2 7 8v22a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V20q0-6 7-8z" {...comun} />
          <rect x={19} y={3} width={10} height={5.5} rx={1.2} fill="#3b3f45" stroke={CONTORNO} strokeWidth={1.2} />
        </>
      );
    case "barrita":
      return (
        <>
          <path d="M3 16h5v16H3l2-2.7-2-2.6 2-2.7-2-2.7 2-2.6z" {...comun} fillOpacity={0.8} />
          <path d="M45 16h-5v16h5l-2-2.7 2-2.6-2-2.7 2-2.7-2-2.6z" {...comun} fillOpacity={0.8} />
          <rect x={8} y={15} width={32} height={18} rx={2} {...comun} />
        </>
      );
    case "gominola":
      return (
        <>
          <rect x={16.5} y={4} width={15} height={15} rx={4} {...comun} />
          <rect x={6} y={18} width={15} height={15} rx={4} {...comun} />
          <rect x={27} y={18} width={15} height={15} rx={4} {...comun} />
        </>
      );
  }
}

export function DibujoDelProducto({
  tipo,
  color,
  marca = null,
  tamano = 32,
  titulo,
  className,
}: {
  tipo: TipoDeProducto;
  /** `#rrggbb`: el de la variante (`colorDeLaVariante`). */
  color: string;
  /** La marca, en texto en la banda: solo desde 40 px (más pequeño no se lee). */
  marca?: string | null;
  /** El lado, en px. */
  tamano?: number;
  /** Con título, es una imagen con nombre; sin él, decorativo. */
  titulo?: string;
  className?: string;
}) {
  const [bx, by, bw, bh] = BANDA_DEL_TIPO[tipo];
  const texto = marca && tamano >= 40 ? marca.trim().slice(0, 12).trim() : null;
  return (
    <svg
      viewBox="0 0 48 48"
      width={tamano}
      height={tamano}
      className={className}
      data-dibujo={tipo}
      {...(titulo ? { role: "img", "aria-label": titulo } : { "aria-hidden": true })}
      focusable="false"
      style={{ flexShrink: 0, verticalAlign: "middle" }}
    >
      <Forma tipo={tipo} color={color} />
      {texto ? (
        <>
          <rect x={bx} y={by} width={bw} height={bh} rx={1.5} fill={BANDA} />
          <text
            x={bx + bw / 2}
            y={by + bh / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={texto.length > 6 ? 5.2 : 6.4}
            fontWeight={700}
            fill={TINTA}
            {...(texto.length > 7 ? { textLength: bw - 2, lengthAdjust: "spacingAndGlyphs" } : {})}
          >
            {texto}
          </text>
        </>
      ) : null}
    </svg>
  );
}
