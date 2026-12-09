package com.springboot.fasearch.modules.sourcing.service;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Set;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.product.service.interfaces.ImageData;
import com.springboot.fasearch.modules.sourcing.dto.CropRectDto;

import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
public class SourcingImageService {

    public static final String IMAGE_URL_PREFIX = "/api/v1/sourcing/images/";
    private static final Set<String> ALLOWED_TYPES = Set.of("image/png", "image/jpeg", "image/jpg");
    private static final long MAX_SIZE = 5 * 1024 * 1024;
    private static final long MAX_PIXELS = 25_000_000L;

    private final String uploadDir;

    public SourcingImageService(@Value("${sourcing.image.upload-dir:uploads/sourcing}") String uploadDir) {
        this.uploadDir = uploadDir;
    }

    public String uploadImage(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng chọn file ảnh.");
        }
        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_TYPES.contains(contentType.toLowerCase())) {
            throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Chỉ chấp nhận ảnh PNG, JPG, JPEG.");
        }
        if (file.getSize() > MAX_SIZE) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Dung lượng file ảnh vượt quá 5MB.");
        }
        String originalName = file.getOriginalFilename();
        if (originalName == null || originalName.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tên file ảnh không hợp lệ.");
        }
        int dotIndex = originalName.lastIndexOf('.');
        if (dotIndex < 0 || dotIndex == originalName.length() - 1) {
            throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Phần mở rộng file không hợp lệ.");
        }
        String ext = originalName.substring(dotIndex).toLowerCase();
        if (!ext.matches("\\.(png|jpg|jpeg)")) {
            throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Phần mở rộng file không hợp lệ.");
        }
        String normalizedMime = contentType.toLowerCase();
        if ("image/jpg".equals(normalizedMime)) {
            normalizedMime = "image/jpeg";
        }
        boolean mimeExtMatch = ("image/png".equals(normalizedMime) && ".png".equals(ext))
                || ("image/jpeg".equals(normalizedMime) && (".jpg".equals(ext) || ".jpeg".equals(ext)));
        if (!mimeExtMatch) {
            throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Loại MIME và phần mở rộng file không khớp.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
            BufferedImage image = readWithPixelLimit(bytes);
            if (image == null || image.getWidth() < 1 || image.getHeight() < 1) {
                throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "File ảnh không hợp lệ hoặc bị hỏng.");
            }
        } catch (AppException e) {
            throw e;
        } catch (IOException e) {
            throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Không thể đọc file ảnh.");
        }

        String fileName = UUID.randomUUID() + ext;
        writeBytes(fileName, bytes);
        return IMAGE_URL_PREFIX + fileName;
    }

    public ImageData serveImage(String fileName) {
        String safeName = extractSafeFileName(fileName);
        String lower = safeName.toLowerCase();
        try {
            Path root = Paths.get(uploadDir).toAbsolutePath().normalize();
            Path target = root.resolve(safeName).normalize();
            if (!target.startsWith(root) || !Files.exists(target)) {
                throw new AppException(ErrorCode.RESOURCE_NOT_FOUND, "Ảnh không tồn tại.");
            }
            byte[] bytes = Files.readAllBytes(target);
            String mediaType = lower.endsWith(".png") ? "image/png"
                    : lower.endsWith(".webp") ? "image/webp" : "image/jpeg";
            return new ImageData(mediaType, bytes);
        } catch (AppException e) {
            throw e;
        } catch (IOException e) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể đọc file ảnh.");
        }
    }

    public String validateOwnedOrStoredImageUrl(String imageUrl) {
        if (imageUrl == null || imageUrl.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đường dẫn ảnh không hợp lệ.");
        }
        String trimmed = imageUrl.trim();
        if (!trimmed.startsWith(IMAGE_URL_PREFIX)) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Đường dẫn ảnh phải là ảnh đã tải lên hệ thống.");
        }
        extractSafeFileName(trimmed.substring(IMAGE_URL_PREFIX.length()));
        return trimmed;
    }

    public byte[] readStoredBytes(String imageUrl) {
        String trimmed = validateOwnedOrStoredImageUrl(imageUrl);
        return serveImage(trimmed.substring(IMAGE_URL_PREFIX.length())).bytes();
    }

    public record CroppedResult(String croppedImageUrl, byte[] croppedBytes, String fileName, String contentType) {}

    public CroppedResult createCroppedCopy(String imageUrl, CropRectDto crop) {
        byte[] sourceBytes = readStoredBytes(imageUrl);
        if (crop == null) {
            String name = imageUrl.substring(IMAGE_URL_PREFIX.length());
            String contentType = name.toLowerCase().endsWith(".png") ? "image/png"
                    : name.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
            return new CroppedResult(null, sourceBytes, name, contentType);
        }
        try {
            BufferedImage source = readWithPixelLimit(sourceBytes);
            if (source == null) {
                throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Không thể đọc ảnh gốc để cắt.");
            }
            int w = source.getWidth();
            int h = source.getHeight();
            int x = Math.max(0, Math.min(w - 1, (int) Math.round(crop.x() * w)));
            int y = Math.max(0, Math.min(h - 1, (int) Math.round(crop.y() * h)));
            int cw = Math.max(1, Math.min(w - x, (int) Math.round(crop.width() * w)));
            int ch = Math.max(1, Math.min(h - y, (int) Math.round(crop.height() * h)));
            BufferedImage sub = source.getSubimage(x, y, cw, ch);
            BufferedImage rgb = new BufferedImage(sub.getWidth(), sub.getHeight(), BufferedImage.TYPE_INT_RGB);
            rgb.getGraphics().drawImage(sub, 0, 0, null);
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            ImageIO.write(rgb, "jpg", baos);
            byte[] croppedBytes = baos.toByteArray();
            String croppedFileName = "crop-" + UUID.randomUUID() + ".jpg";
            writeBytes(croppedFileName, croppedBytes);
            return new CroppedResult(IMAGE_URL_PREFIX + croppedFileName, croppedBytes, croppedFileName, "image/jpeg");
        } catch (AppException e) {
            throw e;
        } catch (Exception e) {
            log.warn("Failed to crop sourcing image {}: {}", imageUrl, e.getMessage());
            String name = imageUrl.substring(IMAGE_URL_PREFIX.length());
            return new CroppedResult(null, sourceBytes, name, "image/jpeg");
        }
    }

    /** Read the header first and refuse anything above 25 megapixels before it is decoded into the heap. */
    static BufferedImage readWithPixelLimit(byte[] bytes) throws IOException {
        try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) {
                return null;
            }
            var reader = readers.next();
            try {
                reader.setInput(stream, true, true);
                if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS) {
                    throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Ảnh quá lớn (tối đa 25 megapixel).");
                }
                return reader.read(0);
            } finally {
                reader.dispose();
            }
        }
    }

    private void writeBytes(String safeFileName, byte[] bytes) {
        try {
            Path root = Paths.get(uploadDir).toAbsolutePath().normalize();
            Files.createDirectories(root);
            Path target = root.resolve(safeFileName).normalize();
            if (!target.startsWith(root)) {
                throw new AppException(ErrorCode.INVALID_REQUEST, "Đường dẫn file không hợp lệ.");
            }
            Files.write(target, bytes);
        } catch (AppException e) {
            throw e;
        } catch (IOException e) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không thể lưu file ảnh.");
        }
    }

    private static String extractSafeFileName(String fileName) {
        if (fileName == null || fileName.isBlank() || fileName.contains("..")
                || fileName.contains("/") || fileName.contains("\\")) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Tên file ảnh không hợp lệ.");
        }
        String lower = fileName.toLowerCase();
        if (!lower.endsWith(".png") && !lower.endsWith(".jpg") && !lower.endsWith(".jpeg") && !lower.endsWith(".webp")) {
            throw new AppException(ErrorCode.INVALID_IMAGE_FILE, "Phần mở rộng file không hợp lệ.");
        }
        return fileName;
    }
}
