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
