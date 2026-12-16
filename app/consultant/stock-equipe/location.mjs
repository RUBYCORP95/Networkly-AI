// Only return a department and a recognizable town, never the address field.
export function stockLocation(address) {
  const match = address?.match(/\b(\d{5})\b([^\r\n,]*)/u);
  if (!match) return {};
  const department = match[1].slice(0, 2);
  const city = match[2].trim();
  if (!/^\p{L}[\p{L} ’'-]{0,69}$/u.test(city) ||
      /\b(rue|avenue|av|bd|boulevard|route|chemin|allée|place|impasse|résidence|quai|passage|lotissement|appt|bâtiment)\b/i.test(city)) {
    return { department };
  }
  return { department, city };
}
