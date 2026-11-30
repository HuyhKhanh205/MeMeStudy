import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/** BOM UTF-8: thiếu nó Excel đọc sai tiếng Việt. */
const BOM = String.fromCharCode(0xfeff);
/** Dấu thanh / dấu mũ sau khi tách bằng normalize('NFD') (U+0300 – U+036F). */
const COMBINING_MARKS = new RegExp('[\\u0300-\\u036f]', 'g');

/** Một ô CSV: bọc ngoặc kép nếu có dấu phẩy / ngoặc kép / xuống dòng. */
function cell(value: unknown): string {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Dựng nội dung CSV (có BOM để Excel mở đúng tiếng Việt). */
export function buildCsv(rows: unknown[][]): string {
  return BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Tên file an toàn: bỏ dấu tiếng Việt, ký tự lạ. */
export function safeFileName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(COMBINING_MARKS, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^A-Za-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'bang-diem'
  );
}

/**
 * Lưu / chia sẻ file CSV:
 * - web: tải file xuống trình duyệt;
 * - điện thoại: ghi vào bộ nhớ tạm rồi mở bảng chia sẻ (gửi Zalo, email, lưu Drive, mở bằng Excel...).
 */
export async function shareCsv(fileName: string, csv: string): Promise<void> {
  const name = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  if (Platform.OS === 'web') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(csv);
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Thiết bị không hỗ trợ chia sẻ file.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    dialogTitle: 'Xuất bảng điểm',
    UTI: 'public.comma-separated-values-text',
  });
}
