import EntityManager from '@/components/admin/EntityManager';
import { base44 } from '@/api/base44Client';

const link = (name, label) => ({ name, label, type: 'text', fullWidth: true, placeholder: 'https://…' });

const FIELDS = [
  { name: 'name', label: 'Nombre', type: 'text', required: true, fullWidth: true, help: 'Si lo cambias, se actualiza también en sus canciones y envíos.' },
  { name: 'bio', label: 'Biografía', type: 'textarea', rows: 8, fullWidth: true, help: 'Los párrafos y saltos de línea se respetan en la web.' },
  { name: 'image_url', label: 'Foto', type: 'image', fullWidth: true },
  link('social_url', 'Web o enlace principal'),
  link('instagram_url', 'Instagram'),
  link('youtube_url', 'YouTube'),
  link('tiktok_url', 'TikTok'),
  link('spotify_url', 'Spotify'),
  { name: 'genre', label: 'Género', type: 'text', placeholder: 'Pop Rock' },
  { name: 'country', label: 'País', type: 'text', placeholder: 'España' },
  { name: 'likes', label: 'Me gusta', type: 'number' },
];

// Las canciones y los envíos enlazan con el artista por su nombre: al renombrarlo
// hay que cambiarlo también allí para que no se queden huérfanos.
async function updateArtist(artist, values) {
  const oldName = artist.name;
  const newName = values.name;
  if (!newName || newName === oldName) {
    await base44.entities.Artist.update(artist.id, values);
    return;
  }
  const { items: same } = await base44.entities.Artist.filter({ name: newName }, { limit: 2 });
  if (same.some((a) => a.id !== artist.id)) throw new Error('Ya existe otro artista con ese nombre.');

  const [byName, byId, subs] = await Promise.all([
    base44.entities.Track.filter({ artist: oldName }, { limit: 500 }),
    base44.entities.Track.filter({ artist_id: artist.id }, { limit: 500 }),
    base44.entities.Submission.filter({ artist_name: oldName }, { limit: 500 }),
  ]);
  await base44.entities.Artist.update(artist.id, values);
  const tracks = new Map([...byName.items, ...byId.items].map((t) => [t.id, t]));
  for (const t of tracks.values()) {
    await base44.entities.Track.update(t.id, { artist: newName, artist_id: artist.id });
  }
  for (const s of subs.items) {
    await base44.entities.Submission.update(s.id, { artist_name: newName });
  }
}

export default function AdminArtists() {
  return (
    <EntityManager
      entity="Artist"
      title="Artistas"
      description="Nombre, biografía, foto y enlaces de cada artista."
      fields={FIELDS}
      primaryField="name"
      secondaryFields={['genre', 'country']}
      thumbnailField="image_url"
      searchField="name"
      sort="name"
      limit={500}
      onUpdate={updateArtist}
      defaults={{ likes: 0 }}
      emptyText="Aún no hay artistas. Añade el primero."
    />
  );
}
