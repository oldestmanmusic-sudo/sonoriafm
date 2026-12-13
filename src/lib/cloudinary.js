// Subida de archivos (MP3 y portadas) a Cloudinary directamente desde el navegador.
// No pasa por Base44, así que no gasta créditos de integración.
// El "cloud name" y el preset sin firma son públicos por diseño (como una dirección
// de buzón): el preset solo admite audio e imágenes en la carpeta de la radio.
export const CLOUDINARY_CLOUD = 'uvuepfi7';
export const CLOUDINARY_PRESET = 'Sonoria';

export const MAX_AUDIO_MB = 25;
export const MAX_IMAGE_MB = 8;

export const cloudinaryReady = () => !!CLOUDINARY_CLOUD && !!CLOUDINARY_PRESET;

/**
 * Sube un archivo y devuelve su dirección https permanente.
 * kind: 'audio' | 'image'. onProgress(0..100) opcional.
 */
export function uploadToCloudinary(file, kind = 'image', onProgress) {
  return new Promise((resolve, reject) => {
    if (!cloudinaryReady()) { reject(new Error('La subida de archivos no está configurada.')); return; }
    const type = kind === 'audio' ? 'video' : 'image'; // en Cloudinary el audio va como "video"
    const form = new FormData();
    form.append('file', file);
    form.append('upload_preset', CLOUDINARY_PRESET);
    form.append('folder', kind === 'audio' ? 'sonoria/audio' : 'sonoria/imagenes');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/${type}/upload`);
    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* respuesta no JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && data?.secure_url) resolve(data.secure_url);
      else reject(new Error(data?.error?.message || `Error ${xhr.status} al subir el archivo.`));
    };
    xhr.onerror = () => reject(new Error('No se pudo subir el archivo. Revisa tu conexión e inténtalo de nuevo.'));
    xhr.send(form);
  });
}

export function checkAudioFile(file) {
  if (!file) return 'Elige el archivo MP3 de tu canción.';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['mp3', 'wav'].includes(ext)) return 'La canción debe ser un archivo MP3 o WAV.';
  if (file.size > MAX_AUDIO_MB * 1024 * 1024) return `La canción supera el máximo de ${MAX_AUDIO_MB} MB.`;
  return '';
}

export function checkImageFile(file, label = 'La imagen') {
  if (!file) return '';
  if (!file.type.startsWith('image/')) return `${label} debe ser un archivo de imagen.`;
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) return `${label} supera el máximo de ${MAX_IMAGE_MB} MB.`;
  return '';
}
