// Source files and license details are documented in docs/trip-locations.md.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const source = resolve(process.argv[2] ?? resolve(root, ".tmp/crm-web/locale-source"));
const json = async (name) => JSON.parse(await readFile(resolve(source, name), "utf8"));
const normalize = (name) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const flatten = (node, prefix = "", result = {}) => {
  for (const [key, child] of Object.entries(node)) {
    if (!child || typeof child !== "object") continue;
    const path = prefix ? `${prefix}/${key}` : key;
    if (typeof child.exemplarCity === "string") result[path] = child.exemplarCity;
    else flatten(child, path, result);
  }
  return result;
};
const labels = {};
for (const language of ["en", "pt", "ja"]) labels[language] = flatten((await json(`${language}.json`)).main[language].dates.timeZoneNames.zone);
const countries = new Map();
for (const line of (await readFile(resolve(source, "zone.tab"), "utf8")).split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [country, , zone] = line.split("\t");
  countries.set(zone, country.split(","));
}
const aliases = new Map();
for (const line of (await readFile(resolve(source, "backward"), "utf8")).split("\n")) {
  const [type, target, alias] = line.trim().split(/\s+/);
  if (type === "Link") aliases.set(alias, target);
}
const result = {};
for (const [zone, translation] of Object.entries(labels.pt)) {
  let canonical = zone;
  const seen = new Set();
  while (aliases.has(canonical) && !seen.has(canonical)) {
    seen.add(canonical);
    canonical = aliases.get(canonical);
  }
  const territories = countries.get(zone) ?? countries.get(canonical) ?? [];
  const sourceNames = [zone.split("/").at(-1).replaceAll("_", " "), labels.en[zone], labels.ja[zone], translation].filter(Boolean);
  for (const country of territories) {
    for (const name of sourceNames) {
      const key = normalize(name);
      if (name === translation) continue;
      (result[country] ??= {})[key] = translation;
    }
  }
}
const subdivisions = {};
const unescapeXml = (text) => text.replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
for (const language of ["en", "pt"]) {
  subdivisions[language] = Object.fromEntries(
    [...(await readFile(resolve(source, `subdivisions-${language}.xml`), "utf8")).matchAll(/<subdivision\s+type="([a-z0-9]+)"[^>]*>([^<]+)<\/subdivision>/g)]
      .map((match) => [match[1], unescapeXml(match[2])]),
  );
}
for (const [code, translation] of Object.entries(subdivisions.pt)) {
  const name = subdivisions.en[code];
  if (!name || name === translation || translation === "↑↑↑") continue;
  const country = code.slice(0, 2).toUpperCase();
  const names = result[country] ??= {};
  names[normalize(name)] ??= translation;
}
const sorted = Object.fromEntries(Object.entries(result).sort().map(([country, names]) => [country, Object.fromEntries(Object.entries(names).sort())]));
const target = resolve(root, "web/src/data/placeNames.pt-BR.json");
await mkdir(dirname(target), { recursive: true });
await writeFile(target, JSON.stringify(sorted, null, 2) + "\n");
await writeFile(resolve(root, "docs/UNICODE-LICENSE.txt"), await readFile(resolve(source, "LICENSE")));
console.log(`Generated names for ${Object.keys(sorted).length} countries from Unicode CLDR.`);
