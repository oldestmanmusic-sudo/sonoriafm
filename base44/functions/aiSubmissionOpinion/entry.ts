// SIN IA: este paso pedía un consejo a la IA sobre cada envío y gastaba créditos de integración.
// Ahora no hace nada (no llama a ninguna integración) para que el aviso por email de los envíos
// siga funcionando si el flujo automático todavía tiene este paso configurado.
export default async function (req: Request): Promise<Response> {
  return Response.json({ opinion: '' });
}