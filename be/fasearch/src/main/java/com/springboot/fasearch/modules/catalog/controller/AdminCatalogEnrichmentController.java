package com.springboot.fasearch.modules.catalog.controller;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.springboot.fasearch.exception.AppException;
import com.springboot.fasearch.exception.ErrorCode;
import com.springboot.fasearch.modules.auth.entity.Account;
import com.springboot.fasearch.modules.auth.repository.AccountRepository;
import com.springboot.fasearch.modules.catalog.dto.request.ProductAttributesUpdateReq;
import com.springboot.fasearch.modules.catalog.dto.request.TranslationUpdateReq;
import com.springboot.fasearch.modules.catalog.dto.response.AdminProductAttributesRes;
import com.springboot.fasearch.modules.catalog.dto.response.AdminProductTranslationRes;
import com.springboot.fasearch.modules.catalog.dto.response.BatchEnqueueRes;
import com.springboot.fasearch.modules.catalog.dto.response.CatalogAiJobRes;
import com.springboot.fasearch.modules.catalog.dto.response.JsonlImportRes;
import com.springboot.fasearch.modules.catalog.dto.response.TaxonomyRes;
import com.springboot.fasearch.modules.catalog.service.CatalogAiOutboxService;
import com.springboot.fasearch.modules.catalog.service.CatalogTaxonomyService;
import com.springboot.fasearch.modules.catalog.service.ProductAttributeService;
import com.springboot.fasearch.modules.catalog.service.ProductTranslationService;
import com.springboot.fasearch.security.SecurityUtils;
import com.springboot.fasearch.shared.ApiResponse;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/admin/catalog")
@SecurityRequirement(name = "BearerAuth")
@RequiredArgsConstructor
public class AdminCatalogEnrichmentController {

    private final CatalogTaxonomyService taxonomyService;
    private final ProductAttributeService attributeService;
    private final ProductTranslationService translationService;
    private final CatalogAiOutboxService outboxService;
    private final AccountRepository accountRepository;

    private Long currentActorId() {
        return SecurityUtils.getCurrentUsername()
                .flatMap(accountRepository::findByUsername)
                .map(Account::getId)
                .orElse(null);
    }

    @GetMapping("/taxonomy")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_VIEW')")
    public ApiResponse<TaxonomyRes> getTaxonomy() {
        return ApiResponse.success(200, "Lấy bộ từ điển thuộc tính thành công", taxonomyService.getTaxonomy());
    }

    @GetMapping("/products/{productId}/attributes")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_VIEW')")
    public ApiResponse<AdminProductAttributesRes> getProductAttributes(
            @PathVariable Long productId,
            @RequestParam(defaultValue = "vi") String lang) {
        return ApiResponse.success(200, "Lấy thuộc tính sản phẩm thành công",
                attributeService.getAdminAttributes(productId, lang));
    }

    @PutMapping("/products/{productId}/attributes")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_CATALOG_ENRICH_REVIEW
    public ApiResponse<AdminProductAttributesRes> saveManualAttributes(
            @PathVariable Long productId,
            @Valid @RequestBody ProductAttributesUpdateReq req) {
        Long actorId = currentActorId();
        return ApiResponse.success(200, "Lưu thuộc tính sản phẩm thành công",
                attributeService.saveManualAttributes(productId, req, actorId));
    }

    @PostMapping("/products/{productId}/attributes/{attributeCode}/accept")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_CATALOG_ENRICH_REVIEW
    public ApiResponse<AdminProductAttributesRes> acceptAttribute(
            @PathVariable Long productId,
            @PathVariable String attributeCode) {
        Long actorId = currentActorId();
        return ApiResponse.success(200, "Đã duyệt thuộc tính AI",
                attributeService.acceptAttribute(productId, attributeCode, actorId));
    }

    @PostMapping("/products/{productId}/attributes/accept-all")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_CATALOG_ENRICH_REVIEW
    public ApiResponse<AdminProductAttributesRes> acceptAllAttributes(@PathVariable Long productId) {
        Long actorId = currentActorId();
        return ApiResponse.success(200, "Đã duyệt tất cả thuộc tính AI",
                attributeService.acceptAll(productId, actorId));
    }

    @PostMapping("/products/{productId}/enrichment/enqueue")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_CATALOG_ENRICH_REVIEW
    public ApiResponse<BatchEnqueueRes> enqueueEnrichment(@PathVariable Long productId) {
        return ApiResponse.success(200, "Đã xếp hàng làm giàu thuộc tính AI",
                outboxService.enqueueEnrichment(productId));
    }

    @PostMapping(value = "/enrichment/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_CATALOG_ENRICH_REVIEW
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<JsonlImportRes> importJsonlFile(@RequestParam("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Vui lòng chọn tệp JSONL hợp lệ.");
        }
        try {
            return ApiResponse.success(200, "Nhập dữ liệu thuộc tính JSONL hoàn tất",
                    attributeService.importJsonl(file.getInputStream()));
        } catch (IOException e) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Không đọc được tệp JSONL.");
        }
    }

    @PostMapping(value = "/enrichment/import/raw", consumes = { "application/x-ndjson", "text/plain", "application/json" })
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_CATALOG_ENRICH_REVIEW
    @ResponseStatus(HttpStatus.OK)
    public ApiResponse<JsonlImportRes> importJsonlRaw(@RequestBody String payload) {
        if (payload == null || payload.isBlank()) {
            throw new AppException(ErrorCode.INVALID_REQUEST, "Nội dung JSONL không được để trống.");
        }
        return ApiResponse.success(200, "Nhập dữ liệu thuộc tính JSONL hoàn tất",
                attributeService.importJsonl(new ByteArrayInputStream(payload.getBytes(StandardCharsets.UTF_8))));
    }

    @GetMapping("/products/{productId}/translations")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_VIEW')")
    public ApiResponse<AdminProductTranslationRes> getTranslations(@PathVariable Long productId) {
        return ApiResponse.success(200, "Lấy bản dịch sản phẩm thành công",
                translationService.getAdminTranslations(productId));
    }

    @PutMapping("/products/{productId}/translations/{lang}")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_TRANSLATION_EDIT
    public ApiResponse<AdminProductTranslationRes> updateTranslation(
            @PathVariable Long productId,
            @PathVariable String lang,
            @Valid @RequestBody TranslationUpdateReq req) {
        Long actorId = currentActorId();
        return ApiResponse.success(200, "Lưu bản dịch sản phẩm thành công",
                translationService.updateTranslation(productId, lang, req, actorId));
    }

    @PostMapping("/products/{productId}/translations/enqueue")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_TRANSLATION_EDIT
    public ApiResponse<BatchEnqueueRes> enqueueProductTranslation(@PathVariable Long productId) {
        return ApiResponse.success(200, "Đã xếp hàng dịch sản phẩm",
                translationService.enqueueForProduct(productId));
    }

    @PostMapping("/translations/enqueue-all")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_EDIT')") // T1: PERM_TRANSLATION_EDIT
    public ApiResponse<BatchEnqueueRes> enqueueAllPublishedTranslations() {
        return ApiResponse.success(200, "Đã xếp hàng dịch toàn bộ sản phẩm đang xuất bản",
                translationService.enqueueAllPublished());
    }

    @GetMapping("/ai-jobs")
    @PreAuthorize("hasAuthority('PERM_PRODUCT_VIEW')")
    public ApiResponse<List<CatalogAiJobRes>> listAiJobs(@RequestParam(required = false) Long productId) {
        return ApiResponse.success(200, "Lấy danh sách tác vụ AI thành công",
                outboxService.listJobs(productId));
    }
}
