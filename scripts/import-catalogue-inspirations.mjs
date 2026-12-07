import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const directory = process.argv[2];
const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!directory || !NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Fournir le dossier source et les variables Supabase du projet cible.");
}
const manifest = await readFile(join(directory, "catalogue.json"));
const items = JSON.parse(manifest);
if (!Array.isArray(items) || !items.length || items.some(item => !/^\d{2,3}[MUW]?$/.test(item.ref)) ||
    new Set(items.map(item => item.ref)).size !== items.length) {
  throw new Error("Le manifeste contient des références invalides ou dupliquées.");
}
const photos = await Promise.all(items.map(item => readFile(join(directory, "photos", item.ref + ".jpg"))));
const bucket = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
}).storage.from("catalogue-inspirations");
async function upload(path, bytes, contentType) {
  const { error } = await bucket.upload(path, bytes, { contentType, upsert: true });
  if (error) throw new Error(`${path}: ${error.message}`);
}
for (const [index, item] of items.entries()) {
  await upload("photos/" + item.ref + ".jpg", photos[index], "image/jpeg");
}
await upload("catalogue.json", manifest, "application/json");
console.log(`${items.length} références importées dans le bucket privé.`);
