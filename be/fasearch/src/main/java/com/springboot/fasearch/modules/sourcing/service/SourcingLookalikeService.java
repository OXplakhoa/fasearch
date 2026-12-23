package com.springboot.fasearch.modules.sourcing.service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.springboot.fasearch.modules.product.entity.Product;
import com.springboot.fasearch.modules.product.repository.ProductRepository;
import com.springboot.fasearch.modules.search.client.FashionAiClient;
import com.springboot.fasearch.modules.search.dto.ai.AiApiResponse;
import com.springboot.fasearch.modules.search.dto.ai.AiSearchData;
import com.springboot.fasearch.modules.search.dto.ai.AiSearchResultItem;
import com.springboot.fasearch.modules.sourcing.entity.SourcingLookalike;
import com.springboot.fasearch.modules.sourcing.entity.SourcingRequest;
import com.springboot.fasearch.modules.sourcing.repository.SourcingLookalikeRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Service
@RequiredArgsConstructor
public class SourcingLookalikeService {

    private static final int MAX_LOOKALIKES = 6;
    private static final int AI_FETCH_LIMIT = 18;

    private final FashionAiClient fashionAiClient;
    private final ProductRepository productRepository;
    private final SourcingLookalikeRepository lookalikeRepository;

    public List<SourcingLookalike> populateLookalikes(
            SourcingRequest request, byte[] imageBytes, String fileName, String contentType) {
        if (request == null || imageBytes == null || imageBytes.length == 0) {
            return List.of();
        }
        AiApiResponse<AiSearchData> aiResponse;
        try {
            aiResponse = fashionAiClient.searchByImage(
                    new InMemoryMultipartFile(fileName, contentType, imageBytes), AI_FETCH_LIMIT);
        } catch (RuntimeException e) {
            log.warn("Sourcing lookalike AI search failed for request {}: {}", request.getRequestCode(), e.getMessage());
            return List.of();
        }
        if (aiResponse == null || aiResponse.getData() == null || aiResponse.getData().getResults() == null) {
            return List.of();
        }

        Map<Long, Double> bestScores = new LinkedHashMap<>();
        for (AiSearchResultItem hit : aiResponse.getData().getResults()) {
            Long productId = parseProductId(hit.getProductId());
            if (productId == null) {
                continue;
            }
            bestScores.merge(productId, hit.getScore(), Math::max);
        }
        if (bestScores.isEmpty()) {
            return List.of();
        }

        Map<Long, Product> liveProducts = new LinkedHashMap<>();
        for (Product product : productRepository.findLiveInStockByIdIn(bestScores.keySet())) {
            liveProducts.put(product.getId(), product);
        }
        if (liveProducts.isEmpty()) {
            return List.of();
        }

        List<Map.Entry<Long, Double>> ranked = bestScores.entrySet().stream()
                .filter(entry -> liveProducts.containsKey(entry.getKey()))
                .sorted((a, b) -> Double.compare(b.getValue(), a.getValue()))
                .limit(MAX_LOOKALIKES)
                .toList();

        List<SourcingLookalike> saved = new ArrayList<>();
        int rank = 0;
        for (Map.Entry<Long, Double> entry : ranked) {
            saved.add(lookalikeRepository.save(SourcingLookalike.builder()
                    .request(request)
                    .product(liveProducts.get(entry.getKey()))
                    .score(entry.getValue())
                    .rankOrder(rank++)
                    .build()));
        }
        return saved;
    }

    private static Long parseProductId(String raw) {
        if (raw == null || raw.isBlank() || "null".equalsIgnoreCase(raw)) {
            return null;
        }
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static final class InMemoryMultipartFile implements MultipartFile {
        private final String fileName;
        private final String contentType;
        private final byte[] bytes;

        private InMemoryMultipartFile(String fileName, String contentType, byte[] bytes) {
            this.fileName = fileName != null && !fileName.isBlank() ? fileName : "sourcing.jpg";
            this.contentType = contentType != null ? contentType : "image/jpeg";
            this.bytes = bytes;
        }

        @Override
        public String getName() {
            return "file";
        }

        @Override
        public String getOriginalFilename() {
            return fileName;
        }

        @Override
        public String getContentType() {
            return contentType;
        }

        @Override
        public boolean isEmpty() {
            return bytes.length == 0;
        }

        @Override
        public long getSize() {
            return bytes.length;
        }

        @Override
        public byte[] getBytes() {
            return bytes;
        }

        @Override
        public InputStream getInputStream() throws IOException {
            return new ByteArrayInputStream(bytes);
        }

        @Override
        public void transferTo(java.io.File dest) throws IOException {
            java.nio.file.Files.write(dest.toPath(), bytes);
        }
    }
}
