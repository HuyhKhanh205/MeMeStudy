package com.memestudy.backend.resource;

import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.model.AttemptDto;
import com.memestudy.backend.model.RoundDto;
import com.memestudy.backend.model.UserDto;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.InMemoryStore;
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
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * REST Resource quản lý danh sách Vòng thi (/rounds) và bắt đầu lượt thi (/rounds/{id}/attempts)
 * Kết nối dữ liệu thật từ MariaDB.
 */
@Path("/rounds")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class RoundResource {

    @GET
    public Response listRounds() {
        return Response.ok(ApiResponse.ok(InMemoryStore.getRounds())).build();
    }

    @GET
    @Path("/{id}")
    public Response getRound(@PathParam("id") int id) {
        RoundDto round = InMemoryStore.findRoundById(id);
        if (round == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(ApiResponse.error("Không tìm thấy vòng thi."))
                    .build();
        }
        return Response.ok(ApiResponse.ok(round)).build();
    }

    @POST
    @Path("/{roundId}/attempts")
    public Response startAttempt(
            @PathParam("roundId") int roundId,
            @QueryParam("examId") Integer examId,
            @QueryParam("mode") String mode,
            @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader
    ) {
        UserDto user = InMemoryStore.findUserById(JwtUtil.requireUserId(authHeader));
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(ApiResponse.error("Tài khoản không còn tồn tại, vui lòng đăng nhập lại."))
                    .build();
        }

        RoundDto round = InMemoryStore.findRoundById(roundId);
        if (round == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(ApiResponse.error("Không tìm thấy vòng thi."))
                    .build();
        }
        // Kiểm tra theo tiến độ RIÊNG của học sinh (giống app), không theo cột status chung của bảng rounds.
        // Trước đây dùng trạng thái chung nên có bài app cho làm nhưng tới lúc nộp lại bị báo "chưa mở".
        String attemptMode = "practice".equalsIgnoreCase(mode) ? "practice" : "exam";
        // Lượt bỏ dở đã quá giờ → tự nộp trước (được tính là một lần làm), rồi mới xét có được làm tiếp không
        com.memestudy.backend.store.AttemptGrading.finalizeExpired(user.getId());
        // Luôn xét điều kiện, kể cả khi vào lại lượt làm dở: giáo viên đã đóng đề / tắt ôn tập / khoá vòng thì không vào
        // lại được nữa — lượt dở vẫn tự nộp với bản nháp khi hết giờ (bài đã làm không mất)
        String denied = InMemoryStore.checkCanStartExam(user.getId(), round, examId, attemptMode);
        if (denied != null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(ApiResponse.error(denied))
                    .build();
        }

        AttemptDto attempt = InMemoryStore.createAttempt(user.getId(), round, examId, attemptMode);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("id", attempt.getId());
        payload.put("roundId", attempt.getRoundId());
        payload.put("examId", attempt.getExamId());
        payload.put("examOrder", attempt.getExamOrder());
        payload.put("roundTitle", attempt.getRoundTitle());
        payload.put("examTitle", attempt.getExamTitle());
        payload.put("status", attempt.getStatus());
        payload.put("mode", attemptMode);
        payload.put("startedAt", attempt.getStartedAt());
        payload.put("expiresAt", attempt.getExpiresAt());
        payload.put("questions", attempt.getQuestions());
        // Tiếp tục lượt làm dở: gửi kèm đáp án đã lưu nháp + số lần đã rời bài
        payload.put("resumed", attempt.isResumed());
        if (attempt.isResumed()) {
            try {
                com.memestudy.backend.store.ActiveAttemptStore.Draft d =
                        com.memestudy.backend.store.ActiveAttemptStore.draft(attempt.getId());
                payload.put("draft", d.answers());
                payload.put("leaveCount", d.leaveCount());
            } catch (Exception e) {
                payload.put("draft", java.util.List.of());
                payload.put("leaveCount", 0);
            }
        }

        return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(payload)).build();
    }
}
