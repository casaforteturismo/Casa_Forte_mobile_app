import { z } from "zod";
import { clientActivationContract, type ClientProfile, type ClientProfileState } from "../contracts/clientActivation.js";
import { HttpError } from "../shared/http.js";

const limits = clientActivationContract.ClientProfile.properties;
const addressLimits = clientActivationContract.ClientAddress.properties;

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} deve ter até ${max} caracteres.`)
    .transform((value) => value || undefined).optional();

const hasCpfCheckDigits = (value: string) => {
  if (/^(\d)\1{10}$/.test(value)) return false;
  const digits = [...value].map(Number);
  const checkDigit = (length: number) => {
    const sum = digits.slice(0, length).reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    return (sum * 10 % 11) % 10;
  };
  return checkDigit(9) === digits[9] && checkDigit(10) === digits[10];
};

const addressSchema = z.strictObject({
  postalCode: optionalText(addressLimits.postalCode.maxLength, "Código postal"),
  street: optionalText(addressLimits.street.maxLength, "Logradouro"),
  number: optionalText(addressLimits.number.maxLength, "Número"),
  complement: optionalText(addressLimits.complement.maxLength, "Complemento"),
  district: optionalText(addressLimits.district.maxLength, "Bairro"),
  city: optionalText(addressLimits.city.maxLength, "Cidade"),
  region: optionalText(addressLimits.region.maxLength, "Estado ou província"),
  country: optionalText(addressLimits.country.maxLength, "País")
}).transform((address) => Object.values(address).some(Boolean) ? address : undefined);

const profileSchema = z.strictObject({
  phone: optionalText(limits.phone.maxLength, "Telefone").refine((value) => {
    if (!value) return true;
    const length = value.replace(/\D/g, "").length;
    return /^\+?[\d() .-]+$/.test(value) && length >= 8 && length <= 15;
  }, "Informe um telefone válido, com DDD quando aplicável."),
  cpf: optionalText(limits.cpf.maxLength, "CPF")
    .refine((value) => !value || /^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(value), "Informe um CPF válido.")
    .transform((value) => value?.replace(/\D/g, ""))
    .refine((value) => !value || hasCpfCheckDigits(value), "Informe um CPF válido."),
  birthDate: optionalText(limits.birthDate.maxLength, "Data de nascimento")
    .refine((value) => !value || (z.iso.date().safeParse(value).success &&
      value >= "0001-01-01" && value <= new Date().toISOString().slice(0, 10)), "Informe uma data de nascimento válida."),
  address: addressSchema.optional(),
  travelPreferences: optionalText(limits.travelPreferences.maxLength, "Preferências de viagem"),
  notes: optionalText(limits.notes.maxLength, "Observações internas")
});

const invalidProfile = (error: z.ZodError) => {
  const issue = error.issues[0];
  return new HttpError(400, issue?.code === "custom" || issue?.code === "too_big"
    ? issue.message
    : "Revise os dados da ficha do cliente.");
};

export const parseClientProfile = (input: unknown): ClientProfile => {
  const result = profileSchema.safeParse(input);
  if (!result.success) throw invalidProfile(result.error);
  return result.data;
};

const versionedProfileSchema = z.strictObject({
  profile: profileSchema,
  version: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1)
});

export const parseClientProfileUpdate = (input: unknown): ClientProfileState => {
  const result = versionedProfileSchema.safeParse(input);
  if (!result.success) throw invalidProfile(result.error);
  return result.data;
};

export const hasClientProfile = (profile?: ClientProfile): profile is ClientProfile =>
  profile !== undefined && Object.values(profile).some(Boolean);

export const profileConflict = () => new HttpError(409, "A ficha foi alterada por outra operação. Atualize os dados e tente novamente.");
