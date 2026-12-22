export type DestinationImageKey = "buenos-aires" | "cancun" | "gramado" | "lisbon" | "orlando" | "paris" | "rio-de-janeiro" | "rome" | "santiago";
const rules: Array<{ key: DestinationImageKey; terms: string[] }> = [
  { key: "lisbon", terms: ["lisboa", "lisbon", "portugal"] },
  { key: "rio-de-janeiro", terms: ["rio de janeiro", "rio -"] },
  { key: "gramado", terms: ["gramado", "serra gaucha"] },
  { key: "buenos-aires", terms: ["buenos aires", "argentina"] },
  { key: "rome", terms: ["roma", "rome", "italia", "italy"] },
  { key: "santiago", terms: ["santiago", "chile"] },
  { key: "paris", terms: ["paris", "franca", "france"] },
  { key: "cancun", terms: ["cancun", "mexico", "caribe"] },
  { key: "orlando", terms: ["orlando", "estados unidos", "florida", "usa"] },
];
export function inferDestinationImageKey(trip: { destination?: string; title?: string }): DestinationImageKey | null {
  const text = `${trip.destination ?? ""} ${trip.title ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return rules.find((rule) => rule.terms.some((term) => text.includes(term)))?.key ?? null;
}
