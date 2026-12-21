function displayName(value) {
  const name = value?.trim();
  return name && !name.includes("@") && !/^consultant\s+tesami$/i.test(name) ? name : null;
}

export async function stockContacts(db, requests, userId) {
  const requesters = new Set(requests.filter(row => row.owner_id === userId).map(row => row.requester_id));
  const ids = [...new Set(requests.map(row => row.owner_id === userId ? row.requester_id : row.owner_id))];
  const contacts = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const incoming = batch.filter(id => requesters.has(id));
    const [members, profiles] = await Promise.all([
      db.from("lead_team_memberships").select("user_id,applicant_name").in("user_id", batch),
      incoming.length ? db.from("crm_seller_profiles").select("owner_id,name,phone").in("owner_id", incoming) : { data: [] },
    ]);
    for (const member of members.data ?? []) {
      contacts.set(member.user_id, { name: displayName(member.applicant_name) });
    }
    for (const profile of profiles.data ?? []) {
      const name = contacts.get(profile.owner_id)?.name || displayName(profile.name);
      contacts.set(profile.owner_id, { name, phone: profile.phone?.trim() });
    }
  }
  return contacts;
}
