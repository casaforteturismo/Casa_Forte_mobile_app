const normalizeSearch = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const matchesCrmSearch = (query: string, ...fields: Array<string | undefined>) => {
  const text = normalizeSearch(fields.join(" "));
  return normalizeSearch(query).trim().split(/\s+/).every((word) => text.includes(word));
};

export const clientPath = (clientId: string) => `/admin/clients/${encodeURIComponent(clientId)}`;

export const clientTripsPath = (clientId: string, editor?: "new" | { tripId: string; section?: "route" }) => {
  const params = new URLSearchParams({ clientId });
  if (editor === "new") params.set("new", "1");
  else if (editor) {
    params.set("edit", editor.tripId);
    if (editor.section) params.set("section", editor.section);
  }
  return `/admin/trips?${params}`;
};
