import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

/** A file chosen on the device, ready to go into a multipart upload. */
export type PickedFile = {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
  /** Browser File object (web only). */
  file?: File;
};

/** Limits shared by the support chat and the support email form (backend supportChatMedia.js / supportUpload.js). */
export const UPLOAD_LIMITS = { maxFiles: 5, maxFileBytes: 10 * 1024 * 1024, maxTotalBytes: 20 * 1024 * 1024 } as const;

/** Document types the support endpoints accept besides images. */
export const SUPPORT_DOC_TYPES = [
  'application/pdf',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/json',
  'text/plain',
  'text/csv',
];

export async function pickImages(multiple = false): Promise<PickedFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: multiple, selectionLimit: multiple ? UPLOAD_LIMITS.maxFiles : 1 });
  if (result.canceled) return [];
  return result.assets.map((asset, i) => ({
    uri: asset.uri,
    name: asset.fileName || `photo-${Date.now()}-${i + 1}.jpg`,
    mimeType: asset.mimeType || 'image/jpeg',
    size: asset.fileSize,
    file: asset.file,
  }));
}

export async function pickDocuments(types: string[] = SUPPORT_DOC_TYPES, multiple = false): Promise<PickedFile[]> {
  const result = await DocumentPicker.getDocumentAsync({ type: types, multiple, copyToCacheDirectory: true });
  if (result.canceled) return [];
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.name || `file-${Date.now()}`,
    mimeType: asset.mimeType || 'application/octet-stream',
    size: asset.size,
    file: asset.file,
  }));
}

/** Adds a picked file to a form. React Native sends `{uri,name,type}` parts; browsers need a Blob. */
export async function appendFile(form: FormData, field: string, picked: PickedFile) {
  if (Platform.OS === 'web') {
    const blob = picked.file ?? (await (await fetch(picked.uri)).blob());
    form.append(field, blob, picked.name);
    return;
  }
  form.append(field, { uri: picked.uri, name: picked.name, type: picked.mimeType } as unknown as Blob);
}

/** Null when the selection is fine, otherwise a sentence to show the user. */
export function checkFiles(files: PickedFile[]): string | null {
  if (files.length > UPLOAD_LIMITS.maxFiles) return `You can attach up to ${UPLOAD_LIMITS.maxFiles} files.`;
  let total = 0;
  for (const f of files) {
    if ((f.size ?? 0) > UPLOAD_LIMITS.maxFileBytes) return `${f.name} is too large. Each file can be up to 10 MB.`;
    total += f.size ?? 0;
  }
  return total > UPLOAD_LIMITS.maxTotalBytes ? 'These files are over 20 MB together. Remove one and try again.' : null;
}

export function fileSize(bytes: number | null | undefined) {
  const n = Number(bytes ?? 0);
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
