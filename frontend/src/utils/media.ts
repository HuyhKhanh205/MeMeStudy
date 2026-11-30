import { emojiAssets, type EmojiName } from '../components/emojiAssets';
import { config } from './config';

/**
 * Câu hỏi lưu ảnh / audio dưới dạng chuỗi tham chiếu:
 * - `media:12`   → file giáo viên tải lên, backend phục vụ ở `GET /api/media/12`
 * - `https://…`, `data:…`, `blob:…`, `file:…` → dùng thẳng (data URL ở chế độ mock)
 * - còn lại      → dữ liệu mẫu cũ: tên emoji (ảnh) hoặc tên file .mp3 không có thật (audio giả lập)
 */
export function resolveMediaUri(ref?: string | null): string | null {
  if (!ref) return null;
  if (ref.startsWith('tts:')) return ref; // lời đọc bằng giọng máy — useAudioClip đọc bằng expo-speech
  const m = /^media:(\d+)$/.exec(ref.trim());
  if (m) return `${config.apiUrl.replace(/\/+$/, '')}/media/${m[1]}`;
  if (/^(https?:|data:|blob:|file:)/i.test(ref)) return ref;
  return null;
}

/** "tts:Hello" → "Hello"; không phải lời đọc → null. */
export function speechTextOf(ref?: string | null): string | null {
  return ref && ref.startsWith('tts:') ? ref.slice(4) : null;
}

/** Ảnh mẫu cũ dùng tên emoji có sẵn trong app (vd. "books", "fish"). */
export function emojiNameOf(ref?: string | null): EmojiName | null {
  return ref && ref in emojiAssets ? (ref as EmojiName) : null;
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes) return '';
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}
