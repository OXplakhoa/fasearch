package com.springboot.fasearch.modules.catalog.provider;

import java.util.List;
import java.util.Map;
import java.util.Set;

import com.springboot.fasearch.modules.product.entity.Product;

public interface ProductTranslationProvider {

    boolean isConfigured();

    Map<String, TranslationSuggestion> translate(
            Product product,
            Set<String> targetLangs,
            List<String> protectedTokens);

    record TranslationSuggestion(String productName, String description) {
    }
}
