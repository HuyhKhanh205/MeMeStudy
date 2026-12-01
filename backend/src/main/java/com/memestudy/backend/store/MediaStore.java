package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Collection;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Ảnh / audio của câu hỏi do giáo viên tải lên, lưu thẳng trong MariaDB (bảng question_media).
 *
 * <p>Lưu trong database thay vì ổ đĩa vì khi deploy (Railway / Render) ổ đĩa của container bị xoá mỗi
 * lần khởi động lại. Câu hỏi tham chiếu tới file bằng chuỗi {@code media:<id>} trong cột
 * {@code questions.image_url} / {@code questions.audio_url}; app đổi thành URL {@code /api/media/<id>}.
 */
public final class MediaStore {

    public static final String KIND_IMAGE = "IMAGE";
    public static final String KIND_AUDIO = "AUDIO";

    /**
     * Ảnh tối đa 3 MB, audio tối đa 5 MB (mp3 ~5 phút). File lưu trong một dòng của bảng question_media:
     * TiDB (bản deploy) từ chối dòng lớn hơn 6 MB, nên audio không được vượt mức này.
     */
    public static final int MAX_IMAGE_BYTES = 3 * 1024 * 1024;
    public static final int MAX_AUDIO_BYTES = 5 * 1024 * 1024;

    private static final Pattern MEDIA_REF = Pattern.compile("^media:(\\d{1,9})$");

    private MediaStore() {
    }

    /** Một file media đã lưu. */
    public record Media(int id, String kind, String mimeType, byte[] data) {
    }

    /** Kiểu file nhận diện từ nội dung (không tin đuôi file / mimeType trình duyệt gửi lên). */
    public record Detected(String kind, String mimeType, String extension) {
    }

    /**
     * Nhận diện ảnh / audio theo "chữ ký" ở đầu file. Trả null nếu không phải định dạng được hỗ trợ —
     * nhờ vậy không ai lưu được file HTML/JS giả làm ảnh rồi cho trình duyệt chạy.
     */
    public static Detected detect(byte[] b) {
        if (b == null || b.length < 12) return null;
        if (u(b[0]) == 0xFF && u(b[1]) == 0xD8 && u(b[2]) == 0xFF) return new Detected(KIND_IMAGE, "image/jpeg", "jpg");
        if (u(b[0]) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return new Detected(KIND_IMAGE, "image/png", "png");
        if (b[0] == 'G' && b[1] == 'I' && b[2] == 'F' && b[3] == '8') return new Detected(KIND_IMAGE, "image/gif", "gif");
        if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return new Detected(KIND_IMAGE, "image/webp", "webp");
        if (ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE")) return new Detected(KIND_AUDIO, "audio/wav", "wav");
        if (ascii(b, 0, "ID3")) return new Detected(KIND_AUDIO, "audio/mpeg", "mp3");
        if (ascii(b, 0, "OggS")) return new Detected(KIND_AUDIO, "audio/ogg", "ogg");
        if (u(b[0]) == 0x1A && u(b[1]) == 0x45 && u(b[2]) == 0xDF && u(b[3]) == 0xA3) return new Detected(KIND_AUDIO, "audio/webm", "webm");
        if (ascii(b, 4, "ftyp")) return new Detected(KIND_AUDIO, "audio/mp4", "m4a"); // m4a / mp4 âm thanh
        if (u(b[0]) == 0xFF && (u(b[1]) & 0xF6) == 0xF0) return new Detected(KIND_AUDIO, "audio/aac", "aac"); // ADTS AAC
        if (u(b[0]) == 0xFF && (u(b[1]) & 0xE0) == 0xE0) return new Detected(KIND_AUDIO, "audio/mpeg", "mp3"); // MP3 không có thẻ ID3
        return null;
    }

    public static int maxBytes(String kind) {
        return KIND_AUDIO.equals(kind) ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
    }

    /** {@code media:12} → 12; không đúng dạng → null. */
    public static Integer parseRef(String ref) {
        if (ref == null) return null;
        Matcher m = MEDIA_REF.matcher(ref.trim());
        return m.matches() ? Integer.valueOf(m.group(1)) : null;
    }

    public static String toRef(int id) {
        return "media:" + id;
    }

    public static int save(String kind, String mimeType, String fileName, byte[] data, int uploadedBy) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "INSERT INTO question_media (kind, mime_type, file_name, size_bytes, data, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)",
                     Statement.RETURN_GENERATED_KEYS)) {
            ps.setString(1, kind);
            ps.setString(2, mimeType);
            ps.setString(3, fileName == null ? null : fileName.length() > 255 ? fileName.substring(0, 255) : fileName);
            ps.setInt(4, data.length);
            ps.setBytes(5, data);
            ps.setInt(6, uploadedBy);
            ps.executeUpdate();
            try (ResultSet keys = ps.getGeneratedKeys()) {
                if (keys.next()) return keys.getInt(1);
            }
            throw new SQLException("Không lấy được id của file vừa lưu.");
        }
    }

    public static Media load(int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT id, kind, mime_type, data FROM question_media WHERE id = ?")) {
            ps.setInt(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) return null;
                return new Media(rs.getInt("id"), rs.getString("kind"), rs.getString("mime_type"), rs.getBytes("data"));
            }
        }
    }

    /** Loại file của id (IMAGE / AUDIO), hoặc null nếu không tồn tại. Dùng để kiểm tra lúc tạo đề. */
    public static String kindOf(int id) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT kind FROM question_media WHERE id = ?")) {
            ps.setInt(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString("kind") : null;
            }
        }
    }

    /** Xoá các file (khi xoá đề giáo viên tải lên). Dùng chung connection/transaction của nơi gọi. */
    public static void deleteAll(Connection conn, Collection<Integer> ids) throws SQLException {
        if (ids.isEmpty()) return;
        try (PreparedStatement ps = conn.prepareStatement("DELETE FROM question_media WHERE id = ?")) {
            for (Integer id : ids) {
                ps.setInt(1, id);
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }

    private static int u(byte x) {
        return x & 0xFF;
    }

    private static boolean ascii(byte[] b, int offset, String s) {
        if (b.length < offset + s.length()) return false;
        for (int i = 0; i < s.length(); i++) {
            if (b[offset + i] != (byte) s.charAt(i)) return false;
        }
        return true;
    }
}
