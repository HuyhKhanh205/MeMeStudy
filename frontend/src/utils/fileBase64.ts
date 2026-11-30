import type { DocumentPickerAsset } from 'expo-document-picker';
import { File as FsFile } from 'expo-file-system';
import { Platform } from 'react-native';

/** Bỏ tiền tố "data:<mime>;base64," nếu có. */
export function stripDataUrl(base64: string): string {
  return base64.replace(/^data:[^,]*,/, '');
}

/** Kích thước thật (byte) của dữ liệu base64. */
export function base64Bytes(base64: string): number {
  const clean = stripDataUrl(base64);
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

/**
 * Đọc file đã chọn bằng expo-document-picker thành base64:
 * web dùng dữ liệu FileReader do DocumentPicker trả về (`base64: true`), điện thoại đọc bằng expo-file-system.
 */
export async function readPickedFileBase64(asset: DocumentPickerAsset): Promise<string> {
  if (Platform.OS === 'web') {
    if (!asset.base64) throw new Error('Trình duyệt không đọc được file này.');
    return stripDataUrl(asset.base64);
  }
  return new FsFile(asset.uri).base64();
}
