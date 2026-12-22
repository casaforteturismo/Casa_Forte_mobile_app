import type { Client, TravelDocument, Trip } from "../types";
import { formatFileSize, getDocumentLabel } from "../mock";
import { getPublishedAgency } from "../data/AgencyContext";


const normalizeFileName = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

const getPdfFileName = (value: string) => {
  const normalized = normalizeFileName(value || "documento.pdf");
  return normalized.toLowerCase().endsWith(".pdf")
    ? normalized
    : `${normalized.replace(/\.[^.]+$/, "")}.pdf`;
};

const escapePdfText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

const buildDemoPdf = (lines: string[]) => {
  const stream = [
    "BT",
    "/F1 12 Tf",
    "14 TL",
    "72 760 Td",
    ...lines.map((line, index) =>
      index === 0 ? `(${escapePdfText(line)}) Tj` : `T* (${escapePdfText(line)}) Tj`
    ),
    "ET",
  ].join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xrefOffset = pdf.length;

  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${offset.toString().padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
};

const blobFromDataUrl = (dataUrl: string, fallbackType = "application/pdf") => {
  const [header, data] = dataUrl.split(",");
  const mimeType = header.match(/^data:([^;]+);base64$/)?.[1] ?? fallbackType;
  const binary = window.atob(data);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type: mimeType });
};

const openExternalUrl = (url: string) => {
  window.open(url, "_blank", "noopener,noreferrer");
};

export const openConsultantWhatsApp = (message: string) => {
  const consultantPhone = getPublishedAgency().whatsappNumber;
  if (!consultantPhone) { window.alert("O WhatsApp da agência ainda não está disponível. Use os demais canais de atendimento."); return; }
  const url = `https://wa.me/${consultantPhone}?text=${encodeURIComponent(message)}`;
  openExternalUrl(url);
};

export const openConsultantEmail = (subject: string, body: string) => {
  const consultantEmail = getPublishedAgency().supportEmail;
  if (!consultantEmail) { window.alert("O e-mail de atendimento ainda não está disponível."); return; }
  window.location.href = `mailto:${consultantEmail}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
};

export const openClientContact = (client: Client) => {
  window.location.href = `mailto:${client.email}?subject=${encodeURIComponent(
    "Contato Casa Forte Turismo"
  )}&body=${encodeURIComponent(`Olá, ${client.name}.`)}`;
};

export const downloadTravelDocument = (doc: TravelDocument, trip?: Trip) => {
  const blob = doc.fileDataUrl
    ? blobFromDataUrl(doc.fileDataUrl, doc.mimeType ?? "application/pdf")
    : buildDemoPdf([
        "Casa Forte Turismo",
        "",
        `Documento: ${getDocumentLabel(doc.documentType)}`,
        `Arquivo original: ${doc.fileName}`,
        `Viagem: ${trip?.destination ?? doc.tripId}`,
        `Tamanho informado: ${formatFileSize(doc.sizeBytes)}`,
        `Status: ${doc.status}`,
        "",
        "PDF demonstrativo gerado pelo portal.",
      ]);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = getPdfFileName(doc.fileName);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};
