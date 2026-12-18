// Browser versions of the device file helpers.
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";

export interface PickedText {
  name: string;
  text: string;
  uri: string;
  mimeType: string;
}

export async function pickTextFile(): Promise<PickedText | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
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
    dataUri: asset.base64
      ? `data:${mimeType};base64,${asset.base64}`
      : asset.uri.startsWith("data:")
        ? asset.uri
        : null,
    fileSize: asset.fileSize ?? null,
  };
}

export async function saveAndShare(
  name: string,
  content: string | Uint8Array,
  mimeType: string,
): Promise<void> {
  const blob = new Blob([content as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
