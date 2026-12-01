package com.memestudy.backend.resource;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.UserDto;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.ClassStore;
import com.memestudy.backend.store.InMemoryStore;
import com.memestudy.backend.store.ProgressStore;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Map;

/**
 * Tiến độ học sinh.
 *
 * <pre>
 * GET  /progress                         → { xp, level, levelXp, nextLevelXp, streakDays }
 * GET  /progress/leaderboard?scope=class|all&period=week|all[&classId=] → bảng xếp hạng XP
 * GET  /progress/mistakes                         → sổ tay lỗi sai (câu đến hạn ôn + số câu theo hộp)
 * POST /progress/mistakes/{questionId}/review { choiceId } → chấm câu ôn, cập nhật hộp Leitner
 * </pre>
 */
@Path("/progress")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class ProgressResource {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ReviewRequest {
        private Integer choiceId;
        private String answerText;
        public Integer getChoiceId() { return choiceId; }
        public void setChoiceId(Integer choiceId) { this.choiceId = choiceId; }
        public String getAnswerText() { return answerText; }
        public void setAnswerText(String answerText) { this.answerText = answerText; }
    }

    private static Response error(Response.Status status, String message) {
        return Response.status(status).entity(ApiResponse.error(message)).build();
    }

    private static Response noDb() {
        return DatabaseManager.isMariaDbAvailable() ? null
                : error(Response.Status.SERVICE_UNAVAILABLE, "Chưa kết nối được MariaDB.");
    }

    @GET
    public Response progress(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        return Response.ok(ApiResponse.ok(ProgressStore.summary(userId))).build();
    }

    @GET
    @Path("/leaderboard")
    public Response leaderboard(@QueryParam("scope") String scope, @QueryParam("period") String period,
                                @QueryParam("classId") Integer classId,
                                @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        Response db = noDb();
        if (db != null) return db;
        try {
            if (classId != null) {
                // Xem bảng của một lớp cụ thể: chỉ giáo viên quản lý lớp đó
                UserDto me = InMemoryStore.findUserById(userId);
                if (ExamResource.requireTeacher(authHeader) != null || !ClassStore.canManage(me, classId)) {
                    return error(Response.Status.FORBIDDEN, "Không xem được bảng xếp hạng lớp này.");
                }
            }
            return Response.ok(ApiResponse.ok(
                    ProgressStore.leaderboard(userId, scope, "week".equalsIgnoreCase(period), classId))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] leaderboard error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không đọc được bảng xếp hạng.");
        }
    }

    @GET
    @Path("/mistakes")
    public Response mistakes(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        Response db = noDb();
        if (db != null) return db;
        try {
            return Response.ok(ApiResponse.ok(ProgressStore.mistakes(userId))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] mistakes error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không đọc được sổ tay lỗi sai.");
        }
    }

    @POST
    @Path("/mistakes/{questionId:\\d+}/review")
    public Response review(@PathParam("questionId") int questionId, ReviewRequest body,
                           @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        int userId = JwtUtil.requireUserId(authHeader);
        Response db = noDb();
        if (db != null) return db;
        try {
            Map<String, Object> r = ProgressStore.review(userId, questionId,
                    body == null ? null : body.getChoiceId(), body == null ? null : body.getAnswerText());
            if (r == null) return error(Response.Status.NOT_FOUND, "Câu này không có trong sổ tay lỗi sai.");
            return Response.ok(ApiResponse.ok(r)).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] mistake review error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không lưu được kết quả ôn.");
        }
    }
}
