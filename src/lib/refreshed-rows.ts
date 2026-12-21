// A list request started before a save can finish after the PUT response.
export function refreshedRows<T extends { id: string; updated_at: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map(row => [row.id, row]));
  return incoming.map(row => {
    const local = byId.get(row.id);
    return local && Date.parse(local.updated_at) > Date.parse(row.updated_at) ? local : row;
  });
}
