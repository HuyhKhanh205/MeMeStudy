package com.memestudy.backend.filter;

import com.memestudy.backend.config.AppConfig;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.container.ContainerRequestFilter;
import jakarta.ws.rs.container.ContainerResponseContext;
import jakarta.ws.rs.container.ContainerResponseFilter;
import jakarta.ws.rs.container.PreMatching;
import jakarta.ws.rs.core.MultivaluedMap;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.ext.Provider;
import java.io.IOException;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * CORS cho bản web của app (app điện thoại không cần CORS) + trả lời preflight OPTIONS.
 *
 * <ul>
 *   <li>Không đặt {@code CORS_ORIGINS}: cho phép mọi origin ({@code *}) — tiện khi chạy ở máy.</li>
 *   <li>{@code CORS_ORIGINS=https://memestudy.expo.app,https://...}: chỉ các origin trong danh sách
 *       mới gọi được API từ trình duyệt (dùng khi deploy).</li>
 * </ul>
 * App xác thực bằng header {@code Authorization: Bearer}, không dùng cookie, nên không bật
 * {@code Allow-Credentials} (trình duyệt cũng không chấp nhận cặp {@code *} + credentials).
 */
@Provider
@PreMatching
public class CorsFilter implements ContainerRequestFilter, ContainerResponseFilter {

    private static final Set<String> ALLOWED_ORIGINS = parseOrigins(AppConfig.env("CORS_ORIGINS"));

    static Set<String> parseOrigins(String raw) {
        if (raw == null) {
            return Set.of();
        }
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .map(o -> o.endsWith("/") ? o.substring(0, o.length() - 1) : o)
                .filter(o -> !o.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    }

    @Override
    public void filter(ContainerRequestContext requestContext) throws IOException {
        if ("OPTIONS".equalsIgnoreCase(requestContext.getMethod())) {
            requestContext.abortWith(Response.ok().build());
        }
    }

    @Override
    public void filter(ContainerRequestContext requestContext, ContainerResponseContext responseContext) throws IOException {
        MultivaluedMap<String, Object> headers = responseContext.getHeaders();
        if (ALLOWED_ORIGINS.isEmpty()) {
            headers.putSingle("Access-Control-Allow-Origin", "*");
        } else {
            String origin = requestContext.getHeaderString("Origin");
            if (origin != null && ALLOWED_ORIGINS.contains(origin)) {
                headers.putSingle("Access-Control-Allow-Origin", origin);
            }
            headers.add("Vary", "Origin");
        }
        headers.putSingle("Access-Control-Allow-Headers", "origin, content-type, accept, authorization");
        headers.putSingle("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, HEAD");
        headers.putSingle("Access-Control-Max-Age", "600");
    }
}
