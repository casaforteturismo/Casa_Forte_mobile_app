import cityNames from "../data/placeNames.pt-BR.json";

const normalize = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const countries = new Intl.DisplayNames(["pt-BR"], { type: "region", fallback: "none" });
const translations: Record<string, Record<string, string>> = cityNames;

export const localizeCountry = (code: string, fallback: string) => {
  const country = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || country === "ZZ") return fallback;
  return countries.of(country) ?? fallback;
};

export const localizePlaceName = (name: string, countryCode: string): string => {
  const country = countryCode.toUpperCase();
  const names = translations[country];
  const translatedName = (key: string) => names && Object.prototype.hasOwnProperty.call(names, key) ? names[key] : undefined;
  const normalized = normalize(name);
  const translated = translatedName(normalized);
  if (translated) return translated;
  // Japanese administrative suffixes are absent from the CLDR city names.
  if (country === "JP" && /[都府県市]$/.test(name)) {
    const translated = translatedName(normalize(name.slice(0, -1)));
    if (translated) return translated;
  }
  const prefecture = country === "JP" ? /^(.*?)\s+(?:Prefecture|Metropolis)$/i.exec(name) : null;
  if (prefecture) return localizePlaceName(prefecture[1], country);
  const airport = /^(.*?)\s+(International Airport|Airport)$/i.exec(name);
  if (airport) {
    const city = localizePlaceName(airport[1], country);
    return `${airport[2].toLowerCase() === "international airport" ? "Aeroporto Internacional" : "Aeroporto"} de ${city}`;
  }
  const bay = /^(.*?)\s+Bay$/i.exec(name);
  if (bay) return `Baía de ${localizePlaceName(bay[1], country)}`;
  // Preserve proper names when there is no known Portuguese place name.
  return name;
};
