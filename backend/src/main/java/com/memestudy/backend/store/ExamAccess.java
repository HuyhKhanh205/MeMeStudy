package com.memestudy.backend.store;

import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.UserDto;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.Map;

/**
 * Ai được quản lý (sửa câu, cài đặt, giao lớp, xoá, cho làm lại, nhận xét) một đề:
 * <ul>
 *   <li>quản trị viên: mọi đề;</li>
 *   <li>giáo viên: chỉ đề mình tạo (người tạo lưu ở {@code teacher_assignments.teacher_id});</li>
 *   <li>bài của vòng thi ({@code exam_order > 0}): chỉ quản trị viên.</li>
 * </ul>
 * Mọi giáo viên vẫn XEM được chi tiết mọi đề và nhân bản được (bản sao thuộc người nhân bản).
 */
public final class ExamAccess {

    private ExamAccess() {
    }

    /** Người tạo một đề. */
    public record Owner(int id, String name) {
    }

    public static boolean isAdmin(UserDto u) {
        return u != null && "ADMIN".equalsIgnoreCase(u.getRole());
    }

    /** examId → người tạo, cho mọi đề giáo viên (bài của vòng không có người tạo). */
    public static Map<Integer, Owner> owners() {
        Map<Integer, Owner> out = new HashMap<>();
        if (!DatabaseManager.isMariaDbAvailable()) return out;
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement(
                     "SELECT ta.exam_id, ta.teacher_id, u.full_name FROM teacher_assignments ta "
                             + "JOIN exams e ON e.id = ta.exam_id AND e.exam_order = 0 "
                             + "LEFT JOIN users u ON u.id = ta.teacher_id ORDER BY ta.id");
             ResultSet rs = ps.executeQuery()) {
            while (rs.next()) out.putIfAbsent(rs.getInt(1), new Owner(rs.getInt(2), rs.getString(3)));
        } catch (Exception e) {
            System.err.println("[MariaDB] exam owners error: " + e.getMessage());
        }
        return out;
    }

    /** true nếu là bài của vòng thi (exam_order > 0); null nếu không có đề. */
    static Boolean isRoundExam(int examId) throws SQLException {
        try (Connection conn = DatabaseManager.getConnection();
             PreparedStatement ps = conn.prepareStatement("SELECT exam_order FROM exams WHERE id = ?")) {
            ps.setInt(1, examId);
            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getInt(1) > 0 : null;
            }
        }
    }

    /** Người dùng này có được quản lý đề không (đề không tồn tại → true, để endpoint tự trả 404). */
    public static boolean canManage(UserDto u, int examId) {
        if (u == null) return false;
        if (isAdmin(u)) return true;
        if (!DatabaseManager.isMariaDbAvailable()) return true;
        try {
            Boolean round = isRoundExam(examId);
            if (round == null) return true;
            if (round) return false;
            Owner o = owners().get(examId);
            return o != null && o.id() == u.getId();
        } catch (Exception e) {
            System.err.println("[MariaDB] exam access error: " + e.getMessage());
            return false;
        }
    }

    /** Thêm ownerId / ownerName / canManage vào thông tin đề trả cho giáo viên. */
    public static void annotate(Map<String, Object> exam, UserDto viewer, Map<Integer, Owner> owners) {
        int id = (Integer) exam.get("id");
        boolean teacherExam = "TEACHER".equals(exam.get("source"));
        Owner o = owners.get(id);
        exam.put("ownerId", o == null ? null : o.id());
        exam.put("ownerName", o == null ? null : o.name());
        exam.put("canManage", isAdmin(viewer) || (teacherExam && o != null && viewer != null && o.id() == viewer.getId()));
    }
}
