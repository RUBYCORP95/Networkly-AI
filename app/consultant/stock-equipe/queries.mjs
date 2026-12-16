export async function loadRows(query) {
  const rows = [];
  const limit = 500;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await query().range(offset, offset + limit - 1);
    if (error) return null;
    rows.push(...data);
    if (data.length < limit) return rows;
  }
}

function consultantName(value) {
  const name = value?.trim();
  return name && !name.includes("@") && !/^consultant\s+tesami$/i.test(name) ? name : null;
}

export async function resolveStockOwners(db, rows) {
  const missing = [...new Set(rows.filter(row => !consultantName(row.owner_name)).map(row => row.owner_id))];
  const names = new Map();
  for (let i = 0; i < missing.length; i += 100) {
    const { data, error } = await db.from("crm_seller_profiles").select("owner_id,name")
      .in("owner_id", missing.slice(i, i + 100));
    if (error) return null;
    for (const profile of data) names.set(profile.owner_id, consultantName(profile.name));
  }
  return rows.map(row => ({
    ...row,
    owner_name: consultantName(row.owner_name) || names.get(row.owner_id) || "Nom non renseigné",
  }));
}
