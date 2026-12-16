// Herramientas de IA que el artista puede declarar al enviar una canción.
// «Otra» obliga a escribir el nombre: en SONORIA solo se emite música hecha con IA.
export const AI_TOOLS = ['Suno', 'Udio', 'Mureka', 'Riffusion', 'Otra'];

// ¿El envío trae una herramienta declarada y concreta? «Otra» sin escribir nada no cuenta.
export const hasDeclaredTool = (tool) => {
  const t = String(tool || '').trim();
  return t !== '' && t.toLowerCase() !== 'otra';
};