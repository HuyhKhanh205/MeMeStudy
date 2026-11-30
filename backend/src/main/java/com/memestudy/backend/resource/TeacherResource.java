package com.memestudy.backend.resource;

import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.store.TeacherStore;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

/** API cho giao diện giáo viên (chỉ giáo viên / quản trị). */
@Path("/teacher")
@Produces(MediaType.APPLICATION_JSON)
public class TeacherResource {

    /** Màn Tổng quan: số học sinh, số đề, số bài nộp, điểm trung bình, 8 bài nộp gần nhất. */
    @GET
    @Path("/overview")
    public Response overview(@HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = ExamResource.requireTeacher(authHeader);
        if (denied != null) return denied;
        if (!DatabaseManager.isMariaDbAvailable()) {
            return Response.status(Response.Status.SERVICE_UNAVAILABLE)
                    .entity(ApiResponse.error("Chưa kết nối được MariaDB nên chưa có số liệu.")).build();
        }
        try {
            return Response.ok(ApiResponse.ok(TeacherStore.overview(8))).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] teacher overview error: " + e.getMessage());
            return Response.status(Response.Status.INTERNAL_SERVER_ERROR)
                    .entity(ApiResponse.error("Không đọc được số liệu tổng quan.")).build();
        }
    }
}
