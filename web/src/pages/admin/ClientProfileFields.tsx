import { useEffect, useId, useRef, useState } from "react";
import { formatDate } from "../../mock";
import {
  clientActivationContract,
  type ClientProfile,
} from "../../services/generated/clientActivation";

const profileFields = clientActivationContract.ClientProfile.properties;
const addressFields = clientActivationContract.ClientAddress.properties;
export const profileFieldClass = "mt-1 block w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm font-semibold text-ink focus:border-burgundy/50 focus:outline-none focus:ring-2 focus:ring-burgundy/10";

const addressInputs = [
  { key: "postalCode", label: "CEP ou código postal", autoComplete: "postal-code" },
  { key: "street", label: "Logradouro", autoComplete: "address-line1" },
  { key: "number", label: "Número", autoComplete: undefined },
  { key: "complement", label: "Complemento", autoComplete: "address-line2" },
  { key: "district", label: "Bairro", autoComplete: "address-level3" },
  { key: "city", label: "Cidade", autoComplete: "address-level2" },
  { key: "region", label: "Estado ou província", autoComplete: "address-level1" },
  { key: "country", label: "País", autoComplete: "country-name" },
] as const;

const formatCpf = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  const base = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9)].filter(Boolean).join(".");
  return digits.length > 9 ? `${base}-${digits.slice(9)}` : base;
};

const localDate = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export function ClientProfileFields({ profile, onChange }: {
  profile: ClientProfile;
  onChange: (profile: ClientProfile) => void;
}) {
  const preferencesId = useId();
  const notesId = useId();
  const [postalCodeStatus, setPostalCodeStatus] = useState("");
  const lastLookedUpPostalCode = useRef("");
  const postalCode = (profile.address?.postalCode ?? "").replace(/\D/g, "");

  useEffect(() => {
    if (postalCode.length !== 8 || lastLookedUpPostalCode.current === postalCode) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setPostalCodeStatus("Buscando endereço…");
      try {
        const response = await fetch(`https://viacep.com.br/ws/${postalCode}/json/`, { signal: controller.signal });
        if (!response.ok) throw new Error("postal lookup failed");
        const result = await response.json() as {
          erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string;
        };
        if (result.erro) {
          setPostalCodeStatus("CEP não encontrado. Você pode preencher o endereço manualmente.");
          return;
        }
        lastLookedUpPostalCode.current = postalCode;
        onChange({
          ...profile,
          address: {
            ...profile.address,
            postalCode,
            street: result.logradouro || profile.address?.street || "",
            district: result.bairro || profile.address?.district || "",
            city: result.localidade || profile.address?.city || "",
            region: result.uf || profile.address?.region || "",
            country: profile.address?.country || "Brasil",
          },
        });
        setPostalCodeStatus("Endereço preenchido pelo CEP.");
      } catch {
        if (!controller.signal.aborted) setPostalCodeStatus("Não foi possível consultar o CEP. Preencha o endereço manualmente.");
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [onChange, postalCode, profile]);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <label>
          <span className="label-row">Telefone / WhatsApp</span>
          <input autoComplete="tel" className={profileFieldClass} maxLength={profileFields.phone.maxLength} onChange={(event) => onChange({ ...profile, phone: event.target.value })} placeholder="(81) 99999-9999" type="tel" value={profile.phone ?? ""} />
        </label>
        <label>
          <span className="label-row">CPF</span>
          <input autoComplete="off" className={profileFieldClass} inputMode="numeric" maxLength={profileFields.cpf.maxLength} onChange={(event) => onChange({ ...profile, cpf: formatCpf(event.target.value) })} placeholder="000.000.000-00" value={formatCpf(profile.cpf ?? "")} />
        </label>
        <label>
          <span className="label-row">Data de nascimento</span>
          <input autoComplete="bday" className={profileFieldClass} max={localDate()} min="0001-01-01" onChange={(event) => onChange({ ...profile, birthDate: event.target.value })} type="date" value={profile.birthDate ?? ""} />
        </label>
      </div>
      <fieldset className="grid min-w-0 grid-cols-1 gap-4 border-t border-line pt-2 sm:grid-cols-3">
        <legend className="pr-3 text-sm font-extrabold text-ink">Endereço</legend>
        {addressInputs.map(({ key, label, autoComplete }) => (
          <label className={key === "street" ? "sm:col-span-2" : undefined} key={key}>
            <span className="label-row">{label}</span>
            <input
              autoComplete={autoComplete}
              className={profileFieldClass}
              maxLength={addressFields[key].maxLength}
              inputMode={key === "postalCode" ? "numeric" : undefined}
              onChange={(event) => {
                if (key === "postalCode") {
                  const value = event.target.value.replace(/\D/g, "").slice(0, 8);
                  if (value !== lastLookedUpPostalCode.current) lastLookedUpPostalCode.current = "";
                  setPostalCodeStatus("");
                  onChange({ ...profile, address: { ...profile.address, postalCode: value } });
                  return;
                }
                onChange({ ...profile, address: { ...profile.address, [key]: event.target.value } });
              }}
              aria-describedby={key === "postalCode" ? "client-postal-code-status" : undefined}
              value={profile.address?.[key] ?? ""}
            />
            {key === "postalCode" && postalCodeStatus ? <span className="mt-1 block text-xs text-muted" id="client-postal-code-status" role="status">{postalCodeStatus}</span> : null}
          </label>
        ))}
      </fieldset>
      <fieldset className="grid min-w-0 gap-4 border-t border-line pt-2 sm:grid-cols-2">
        <legend className="pr-3 text-sm font-extrabold text-ink">Planejamento de viagens</legend>
        <div>
          <label className="label-row" htmlFor={preferencesId}>Preferências de viagem</label>
          <textarea className={profileFieldClass} id={preferencesId} maxLength={profileFields.travelPreferences.maxLength} onChange={(event) => onChange({ ...profile, travelPreferences: event.target.value })} placeholder="Ex.: destinos favoritos, tipo de hospedagem" rows={3} value={profile.travelPreferences ?? ""} />
        </div>
        <div>
          <label className="label-row" htmlFor={notesId}>Observações internas</label>
          <textarea className={profileFieldClass} id={notesId} maxLength={profileFields.notes.maxLength} onChange={(event) => onChange({ ...profile, notes: event.target.value })} rows={3} value={profile.notes ?? ""} />
        </div>
      </fieldset>
    </>
  );
}

export function ClientProfileDetails({ profile }: { profile: ClientProfile }) {
  const address = profile.address;
  const location = [address?.city, address?.region, address?.country].filter(Boolean).join(" · ");
  const street = [address?.street, address?.number, address?.complement, address?.district].filter(Boolean).join(", ");
  const values = [
    { label: "Telefone / WhatsApp", value: profile.phone },
    { label: "CPF", value: profile.cpf ? `•••.•••.•••-${profile.cpf.slice(-2)}` : undefined },
    { label: "Data de nascimento", value: profile.birthDate ? formatDate(profile.birthDate) : undefined },
    { label: "Endereço", value: [street, location, address?.postalCode].filter(Boolean).join("\n") },
    { label: "Preferências de viagem", value: profile.travelPreferences },
    { label: "Observações internas", value: profile.notes },
  ].filter(({ value }) => value);

  return values.length ? (
    <dl className="grid gap-x-6 gap-y-4 border-t border-line px-5 py-4 sm:grid-cols-2 sm:px-6">
      {values.map(({ label, value }) => (
        <div className="min-w-0" key={label}>
          <dt className="label-row">{label}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm font-semibold text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  ) : <p className="border-t border-line px-5 py-4 text-sm text-muted sm:px-6">Adicione dados de contato, endereço e preferências do cliente.</p>;
}
