import {requireConsultant} from "../../../lib/auth/consultant";
import {createServerSupabase} from "../../../lib/supabase/server";
import {sheetsAccessToken} from "../../../lib/google/sheets";
import {createAdminSupabase} from "../../../lib/supabase/admin";
export const runtime="nodejs";
function normalizeCity(value) {
 return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase()
  .replace(/œ/g,"oe").replace(/[^\p{L}\p{N}]+/gu," ").trim();
}
function normalizeSponsor(value) {
 return String(value ?? "").trim().toLowerCase();
}
export async function GET() {
 const supabase = await createServerSupabase();
 const access = await requireConsultant(supabase);
 if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
 const id = process.env.CONSULTANTS_SECTEURS_SHEET_ID;
 if (!id) return Response.json({ error: "Annuaire indisponible." }, { status: 503 });
 try {
  const token = await sheetsAccessToken();
  const range = encodeURIComponent("'Feuil1'!A:F");
  const result = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values/${range}`, {
   headers: { Authorization: `Bearer ${token}` },
   cache: "no-store",
  });
  if (!result.ok) throw Error("Lecture du tableau impossible");
  const { values = [] } = await result.json();
  const owners = [...new Set(values.slice(1).map(row => row[5]).filter(value =>
   /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value ?? "")
  ))];
  const blocked = new Set();
  const admin = createAdminSupabase();
  for (let start = 0; start < owners.length; start += 100) {
   const { data: profiles, error } = await admin.from("profiles").select("directory_reference,deletion_requested_at")
    .in("directory_reference", owners.slice(start, start + 100));
   if (error) throw Error("Vérification des propriétaires impossible");
   const active = new Set(profiles.filter(profile => !profile.deletion_requested_at).map(profile => profile.directory_reference));
   for (const owner of owners.slice(start, start + 100)) if (!active.has(owner)) blocked.add(owner);
  }
  const entries = new Map();
  for (const [postalCode, city, , country, sponsorCode, owner] of values.slice(1)) {
   if (blocked.has(owner)) continue;
   if (!postalCode || !city || !country || !sponsorCode) continue;
   const key = JSON.stringify([normalizeCity(city), normalizeSponsor(sponsorCode)]);
   if (!entries.has(key)) entries.set(key, { postalCode, city, country });
  }
  return Response.json({ sectors: [...entries.values()] }, {
   headers: { "Cache-Control": "private, no-store" },
  });
 } catch {
  return Response.json({ error: "Annuaire momentanément indisponible." }, { status: 503 });
 }
}

export async function POST(request){const supabase=await createServerSupabase();const access=await requireConsultant(supabase);if(!access.ok)return Response.json({error:access.error},{status:access.status});const id=process.env.CONSULTANTS_SECTEURS_SHEET_ID;if(!id)return Response.json({error:"La synchronisation Google Sheets n'est pas encore activée. Aucun secteur n'a été enregistré."},{status:503});let body;try{body=await request.json()}catch{return Response.json({error:"Formulaire invalide"},{status:400})}const values=["postalCode","city","phone","country","sponsorCode"].map(k=>String(body[k]||"").trim());if(values.some(v=>!v||v.length>120)||!/^[-A-Za-z0-9 ]{3,12}$/.test(values[0])||!/^[-A-Za-z0-9]{4,30}$/.test(values[4])||!/^[+()0-9 .-]{6,25}$/.test(values[2]))return Response.json({error:"Vérifie le code postal, le téléphone et le code sponsor."},{status:400});try{const {data:directory,error:directoryError}=await createAdminSupabase().from("profiles").select("directory_reference").eq("id",access.user.id).is("deletion_requested_at",null).single();if(directoryError||!directory?.directory_reference)throw Error("Référence d’annuaire indisponible");const token=await sheetsAccessToken();const readUrl="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(id)+"/values/"+encodeURIComponent("'Feuil1'!A:F")+"";const existing=await fetch(readUrl,{headers:{Authorization:"Bearer "+token},cache:"no-store"});if(!existing.ok){const details=await existing.json().catch(()=>({}));console.error("Secteur Sheets read failed",{status:existing.status,reason:details?.error?.status||"unknown",code:details?.error?.code||null});throw Error("Lecture du tableau impossible")}const rows=(await existing.json()).values||[];const city=normalizeCity(values[1]);const sponsor=normalizeSponsor(values[4]);if(rows.slice(1).some(row=>normalizeCity(row[1])===city&&normalizeSponsor(row[4])===sponsor))return Response.json({error:"Déjà enregistré : ce code sponsor est déjà associé à cette ville."},{status:409});const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(id)+"/values/"+encodeURIComponent("'Feuil1'!A:F")+":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS";const r=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({values:[[...values, directory.directory_reference]]}),cache:"no-store"});if(!r.ok){const details=await r.json().catch(()=>({}));console.error("Secteur Sheets append failed",{status:r.status,reason:details?.error?.status||"unknown",code:details?.error?.code||null});throw Error("Écriture Google Sheets impossible")}return Response.json({ok:true})}catch(e){console.error("Secteur registration:",e.message);return Response.json({error:"Enregistrement indisponible. Réessaie plus tard."},{status:503})}}
