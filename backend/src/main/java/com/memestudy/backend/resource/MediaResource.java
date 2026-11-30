package com.memestudy.backend.resource;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.memestudy.backend.db.DatabaseManager;
import com.memestudy.backend.model.ApiResponse;
import com.memestudy.backend.security.JwtUtil;
import com.memestudy.backend.store.MediaStore;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.HeaderParam;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Ảnh / audio cho câu hỏi.
 * <ul>
 *   <li>{@code POST /media} (giáo viên / quản trị): {@code { fileName, mimeType, dataBase64 }} → {@code { url: "media:12", kind, mimeType, size }}.</li>
 *   <li>{@code GET /media/{id}}: trả file. Không cần token vì thẻ ảnh / trình phát audio không gửi được header
 *       Authorization; nội dung chỉ là hình / đoạn nghe của đề. Hỗ trợ header Range để audio tua được
 *       (trình phát trên iOS và trình duyệt cần).</li>
 * </ul>
 */
@Path("/media")
public class MediaResource {

    private static final Pattern RANGE = Pattern.compile("^bytes=(\\d*)-(\\d*)$");

    @POST
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response upload(UploadRequest body, @HeaderParam(HttpHeaders.AUTHORIZATION) String authHeader) {
        Response denied = ExamResource.requireTeacher(authHeader);
        if (denied != null) return denied;
        if (!DatabaseManager.isMariaDbAvailable()) {
            return error(Response.Status.SERVICE_UNAVAILABLE, "Chưa kết nối được MariaDB nên chưa lưu được file.");
        }
        if (body == null || body.getDataBase64() == null || body.getDataBase64().isBlank()) {
            return error(Response.Status.BAD_REQUEST, "Chưa có file.");
        }
        String b64 = body.getDataBase64().trim();
        int comma = b64.indexOf(',');
        if (b64.startsWith("data:") && comma > 0) {
            b64 = b64.substring(comma + 1);
        }
        if ((long) b64.length() * 3 / 4 > MediaStore.MAX_AUDIO_BYTES + 4) {
            return error(Response.Status.REQUEST_ENTITY_TOO_LARGE, "File quá lớn (ảnh tối đa 3 MB, audio tối đa 10 MB).");
        }
        byte[] data;
        try {
            data = Base64.getMimeDecoder().decode(b64);
        } catch (IllegalArgumentException e) {
            return error(Response.Status.BAD_REQUEST, "Dữ liệu file không hợp lệ.");
        }

        MediaStore.Detected detected = MediaStore.detect(data);
        if (detected == null) {
            return error(Response.Status.UNSUPPORTED_MEDIA_TYPE,
                    "Chỉ nhận ảnh JPG/PNG/GIF/WEBP hoặc audio MP3/M4A/AAC/WAV/OGG.");
        }
        if (data.length > MediaStore.maxBytes(detected.kind())) {
            return error(Response.Status.REQUEST_ENTITY_TOO_LARGE, MediaStore.KIND_AUDIO.equals(detected.kind())
                    ? "Audio quá lớn (tối đa 10 MB)."
                    : "Ảnh quá lớn (tối đa 3 MB).");
        }

        int userId = JwtUtil.requireUserId(authHeader);
        try {
            int id = MediaStore.save(detected.kind(), detected.mimeType(), body.getFileName(), data, userId);
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("id", id);
            result.put("url", MediaStore.toRef(id));
            result.put("kind", detected.kind());
            result.put("mimeType", detected.mimeType());
            result.put("size", data.length);
            return Response.status(Response.Status.CREATED).entity(ApiResponse.ok(result)).build();
        } catch (Exception e) {
            System.err.println("[MariaDB] save media error: " + e.getMessage());
            return error(Response.Status.INTERNAL_SERVER_ERROR, "Không lưu được file. Thử lại nhé.");
        }
    }

    @GET
    @Path("/{id}")
    public Response download(@PathParam("id") int id, @HeaderParam("Range") String range) {
        MediaStore.Media media;
        try {
            media = DatabaseManager.isMariaDbAvailable() ? MediaStore.load(id) : null;
        } catch (Exception e) {
            System.err.println("[MariaDB] load media error: " + e.getMessage());
            return Response.status(Response.Status.SERVICE_UNAVAILABLE).build();
        }
        if (media == null) {
            return Response.status(Response.Status.NOT_FOUND).type(MediaType.APPLICATION_JSON)
                    .entity(ApiResponse.error("Không tìm thấy file.")).build();
        }
        byte[] data = media.data();
        int total = data.length;

        int start = 0;
        int end = total - 1;
        boolean partial = false;
        Matcher m = range == null ? null : RANGE.matcher(range.trim());
        if (m != null && m.matches() && total > 0) {
            String s = m.group(1);
            String e = m.group(2);
            if (s.isEmpty() && !e.isEmpty()) { // "bytes=-500" = 500 byte cuối
                start = Math.max(0, total - (int) Math.min(Long.parseLong(e), total));
            } else if (!s.isEmpty()) {
                long sl = Long.parseLong(s);
                if (sl >= total) {
                    return Response.status(416).header("Content-Range", "bytes */" + total).build();
                }
                start = (int) sl;
                if (!e.isEmpty()) end = (int) Math.min(Long.parseLong(e), total - 1L);
            }
            partial = end >= start;
        }

        byte[] body = partial && (start > 0 || end < total - 1) ? Arrays.copyOfRange(data, start, end + 1) : data;
        Response.ResponseBuilder rb = Response.status(partial ? 206 : 200)
                .entity(body)
                .type(media.mimeType())
                .header("Accept-Ranges", "bytes")
                // File không bao giờ đổi nội dung theo id → cho cache lâu dài
                .header("Cache-Control", "public, max-age=31536000, immutable")
                .header("X-Content-Type-Options", "nosniff");
        if (partial) {
            rb.header("Content-Range", "bytes " + start + "-" + end + "/" + total);
        }
        return rb.build();
    }

    private static Response error(Response.Status status, String message) {
        return Response.status(status).type(MediaType.APPLICATION_JSON).entity(ApiResponse.error(message)).build();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class UploadRequest {
        private String fileName;
        private String mimeType;
        private String dataBase64;

        public String getFileName() { return fileName; }
        public void setFileName(String fileName) { this.fileName = fileName; }
        public String getMimeType() { return mimeType; }
        public void setMimeType(String mimeType) { this.mimeType = mimeType; }
        public String getDataBase64() { return dataBase64; }
        public void setDataBase64(String dataBase64) { this.dataBase64 = dataBase64; }
    }
}
