import postgres from 'postgres';

const sql = postgres(Deno.env.get('DATABASE_URL') ?? (() => { throw new Error('Define DATABASE_URL'); })());

const count = await sql`SELECT COUNT(*) FROM tracks`;
console.log('Tracks in DB:', count);

const tracks = await sql`SELECT id, title, artist_id, audio_url FROM tracks LIMIT 5`;
console.log('Sample tracks:', tracks);

await sql.end();