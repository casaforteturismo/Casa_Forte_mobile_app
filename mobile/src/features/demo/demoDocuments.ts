import * as FileSystem from "expo-file-system/legacy";
import { createDemoPdf } from "./demoApi";

export async function createDemoDocumentFile(documentId: string, fileName: string): Promise<string> {
  if (!FileSystem.documentDirectory) throw new Error("Armazenamento de teste indisponível.");
  const folder = `${FileSystem.documentDirectory}casa-forte-offline/`;
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const uri = `${folder}${documentId.replace(/[^a-zA-Z0-9-]/g, "")}.pdf`;
  await FileSystem.writeAsStringAsync(uri, createDemoPdf(fileName));
  return uri;
}
