import type { TripCoordinates } from "../../types";
import { getMapsDirectionsUrl } from "../../utils/tripMaps";

export type CoordinatesDraft = { latitude: string; longitude: string };

export type WithCoordinateDraft<T extends TripCoordinates> = Omit<T, keyof TripCoordinates> & CoordinatesDraft;

export const withCoordinateDraft = <T extends TripCoordinates>(item: T): WithCoordinateDraft<T> => ({
  ...item,
  latitude: item.latitude?.toString() ?? "",
  longitude: item.longitude?.toString() ?? "",
});

const decimal = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
type ParsedCoordinates = { latitude: number | undefined; longitude: number | undefined };

export const readCoordinateDraft = ({ latitude, longitude }: CoordinatesDraft, label: string, allowMissing: boolean): ParsedCoordinates => {
  const lat = latitude.trim();
  const lng = longitude.trim();
  if (allowMissing && !lat && !lng) return { latitude: undefined, longitude: undefined };
  if (!lat || !lng) throw new Error(`Informe a latitude e a longitude ${label}.`);

  const coordinates = { latitude: Number(lat.replace(",", ".")), longitude: Number(lng.replace(",", ".")) };
  if (!decimal.test(lat) || !decimal.test(lng) || !getMapsDirectionsUrl(coordinates)) {
    throw new Error(`Confira as coordenadas ${label}. A latitude vai de -90 a 90 e a longitude de -180 a 180.`);
  }
  return coordinates;
};

export function TripCoordinatesFields({ value, onChange, readOnly, className, labelSuffix = "" }: {
  value: CoordinatesDraft;
  onChange: (change: Partial<CoordinatesDraft>) => void;
  readOnly?: boolean;
  className?: string;
  labelSuffix?: string;
}) {
  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${className ?? ""}`}>
      {([
        { key: "latitude", label: "Latitude", placeholder: "-8,0476" },
        { key: "longitude", label: "Longitude", placeholder: "-34,8770" },
      ] as const).map(({ key, label, placeholder }) => (
        <label key={key}>
          <span className="label-row">{label}{labelSuffix}</span>
          <input
            className="mt-1 w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-sm font-semibold text-ink focus:border-burgundy/50 focus:outline-none focus:ring-2 focus:ring-burgundy/10"
            maxLength={24}
            onChange={(event) => onChange({ [key]: event.target.value })}
            placeholder={placeholder}
            readOnly={readOnly}
            value={value[key]}
          />
        </label>
      ))}
    </div>
  );
}
