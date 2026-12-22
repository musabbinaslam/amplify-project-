import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/**
 * The website keeps the profile photo as a JPEG data URL on the user document
 * (`avatarUrl`), so it has to stay small: the whole document is limited to 1 MB.
 */
const MAX_DATA_URL_CHARS = 600_000;
const WEB_MAX_PX = 512; // same output size as the website's editor

/** Browser only: scale down to 512 px like the website does. */
function shrinkInBrowser(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      const scale = Math.min(1, WEB_MAX_PX / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Could not read that image.'));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = uri;
  });
}

/** Lets the user pick and crop a square photo. Resolves to a data URL, or null when cancelled. */
export async function pickProfilePhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.3, base64: true });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  let dataUrl: string;
  if (Platform.OS === 'web') {
    dataUrl = await shrinkInBrowser(asset.uri);
  } else {
    if (!asset.base64) throw new Error('Could not read that photo. Try another one.');
    dataUrl = `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}`;
  }
  if (dataUrl.length > MAX_DATA_URL_CHARS) throw new Error('That photo is too large. Crop it tighter or choose a smaller one.');
  return dataUrl;
}
