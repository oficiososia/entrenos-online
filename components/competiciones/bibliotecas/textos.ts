/**
 * Las palabras de la pantalla `/competiciones/hidratos` (PLAN-INTEGRACION-PABLO §4 A5), en UN
 * sitio para la lista y el editor: estados, fallos de la base y la fecha corta. Vocabulario de
 * VALIDACION-BIBLIOTECAS CB9: «ideas de hidratos», «biblioteca», «ejemplos»; nunca «menú»,
 * «dieta» ni «plan nutricional» (lo comprueban los tests de la pantalla).
 */
import type { EstadoDeBiblioteca, FalloDeBiblioteca } from "@/lib/preparacion-carrera/bibliotecas/queries";

export const ESTADO_DE_LA_BIBLIOTECA: Record<EstadoDeBiblioteca, string> = { borrador: "Borrador", aprobada: "Aprobada", retirada: "Retirada" };

export const TEXTO_DEL_FALLO: Record<FalloDeBiblioteca, string> = {
  sin_activar: "Las ideas de hidratos están sin activar en la base.",
  no_encontrada: "Esa biblioteca ya no está.",
  no_es_tuya: "Esa biblioteca no es tuya.",
  no_aprobada: "Solo una aprobada puede ir por defecto.",
  firma_no_activa: "La firma no está activada.",
  no_valida: "Hay algo que no vale: corrige lo marcado.",
  demasiadas: "Has llegado al tope de bibliotecas.",
  error: "No se pudo guardar. Inténtalo de nuevo.",
};

/** «2026-12-03…» → «03-12-2026». */
export const fechaCorta = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split("-").reverse().join("-") : "—");
