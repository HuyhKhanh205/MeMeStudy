package com.memestudy.backend.web;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.File;
import java.io.IOException;

/**
 * Phục vụ bản web của app (thư mục {@code expo export --platform web}) cùng địa chỉ với API.
 * <ul>
 *   <li>{@code /api/...} → không đụng tới (Jersey xử lý);</li>
 *   <li>file có thật (js, ảnh, font...) → trả file; file trong {@code /_expo/static/} có mã băm trong tên nên cho cache lâu;</li>
 *   <li>đường dẫn khác (vd {@code /Tabs} khi bấm tải lại trang) → trả {@code index.html} để app tự điều hướng.</li>
 * </ul>
 */
public class SpaFallbackFilter implements Filter {

    private final File webRoot;

    public SpaFallbackFilter(File webRoot) {
        this.webRoot = webRoot;
    }

    @Override
    public void doFilter(ServletRequest req, ServletResponse res, FilterChain chain)
            throws IOException, ServletException {
        HttpServletRequest request = (HttpServletRequest) req;
        HttpServletResponse response = (HttpServletResponse) res;
        String path = request.getRequestURI().substring(request.getContextPath().length());
        String method = request.getMethod();
        if (path.startsWith("/api/") || path.equals("/api")
                || !("GET".equals(method) || "HEAD".equals(method))) {
            chain.doFilter(req, res);
            return;
        }
        if (path.startsWith("/_expo/static/")) {
            response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            chain.doFilter(req, res);
            return;
        }
        File target = new File(webRoot, path);
        boolean isFile = !path.contains("..") && target.isFile();
        if (isFile && !path.endsWith(".html")) {
            chain.doFilter(req, res);
            return;
        }
        // Trang chính: luôn lấy bản mới nhất để thấy ngay bản build vừa cập nhật
        response.setHeader("Cache-Control", "no-cache");
        if (isFile) {
            chain.doFilter(req, res);
        } else {
            request.getRequestDispatcher("/index.html").forward(req, res);
        }
    }
}
