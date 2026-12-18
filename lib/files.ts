// Device file helpers: pick a text file, pick an image, and save + share generated files.
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";

export interface PickedText {
  name: string;
  text: string;
  uri: string;
  mimeType: string;
}

/** Lets the person choose a text file (TMDL, CSV, JSON) and returns its contents. */
export async function pickTextFile(): Promise<PickedText | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const response = await fetch(asset.uri);
  return {
    name: asset.name,
    text: await response.text(),
    uri: asset.uri,
    mimeType: asset.mimeType ?? "text/plain",
  };
}

export interface PickedImage {
  uri: string;
  name: string;
  mimeType: string;
  dataUri: string | null;
  fileSize: number | null;
}

/** Opens the photo library; no permission prompt is needed for the system picker. */
export async function pickImage(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 0.8,
    base64: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const mimeType = asset.mimeType ?? "image/jpeg";
  return {
    uri: asset.uri,
    name: asset.fileName ?? `photo.${mimeType.split("/")[1] ?? "jpg"}`,
    mimeType,
    dataUri: asset.base64 ? `data:${mimeType};base64,${asset.base64}` : null,
    fileSize: asset.fileSize ?? null,
  };
}

/** Writes a generated file to the cache and opens the share sheet for it. */
export async function saveAndShare(
  name: string,
  content: string | Uint8Array,
  mimeType: string,
): Promise<void> {
  const file = new File(Paths.cache, name.replace(/[^\w.\-]+/g, "_"));
  if (file.exists) file.delete();
  file.create();
  file.write(content);
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("Sharing is not available on this device.");
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
