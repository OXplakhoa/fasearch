package com.springboot.fasearch.modules.catalog.provider;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import com.springboot.fasearch.modules.catalog.entity.AttributeDefinition;
import com.springboot.fasearch.modules.catalog.entity.AttributeValue;
import com.springboot.fasearch.modules.product.entity.Product;

public interface AttributeEnrichmentProvider {

    boolean isConfigured();

    Map<String, AttributeSuggestion> suggestAttributes(
            Product product,
            List<AttributeDefinition> definitions,
            List<AttributeValue> allowedValues);

    record AttributeSuggestion(List<String> valueCodes, BigDecimal confidence) {
    }
}
