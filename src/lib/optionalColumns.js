// Lets a save go through when the app is newer than the database. The frontend deploys on
// push, but a new column only exists once its migration has been run by hand, and in
// between Supabase rejects the WHOLE write over one unknown column. Listed columns are
// dropped and the rest is saved. Columns found missing are remembered until reload, so
// only the first write pays for the extra round trip.
const missing = new Set();

const isMissingColumn = (error, column) =>
  !!error && (error.code === "PGRST204" || error.code === "42703") && (error.message || "").includes(column);

const without = (payload, columns) => {
  const strip = (row) => Object.fromEntries(Object.entries(row).filter(([key]) => !columns.includes(key)));
  return Array.isArray(payload) ? payload.map(strip) : strip(payload);
};

export async function saveWithOptionalColumn(table, column, payload, save) {
  const key = `${table}.${column}`;
  if (!missing.has(key)) {
    const result = await save(payload);
    if (!isMissingColumn(result.error, column)) return result;
    missing.add(key);
    console.warn(`${key} doesn't exist yet. Run its migration in supabase/ to turn this on.`);
  }
  const rest = without(payload, [column]);
  const nothingLeft = !Array.isArray(rest) && Object.keys(rest).length === 0;
  return nothingLeft ? { data: null, error: null, skipped: true } : { ...(await save(rest)), skipped: true };
}
