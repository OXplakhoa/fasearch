package com.springboot.fasearch.modules.catalog.provider;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.springboot.fasearch.modules.catalog.entity.AttributeDefinition;
import com.springboot.fasearch.modules.catalog.entity.AttributeValue;
import com.springboot.fasearch.modules.product.entity.Product;

import lombok.extern.slf4j.Slf4j;

/**
 * Gemini API client for attribute enrichment and EN/JA translation.
 * Uses x-goog-api-key header (never logs keys). When GEMINI_API_KEY is absent,
 * throws AiProviderNotConfiguredException so outbox jobs remain PENDING cleanly.
 */
@Slf4j
@Component
public class GeminiCatalogAiClient implements AttributeEnrichmentProvider, ProductTranslationProvider {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final RestClient restClient;
    private final String apiKey;
    private final String model;

    @Autowired
    public GeminiCatalogAiClient(
            @Value("${catalog.ai.gemini.api-key:}") String apiKey,
            @Value("${catalog.ai.gemini.model:gemini-2.5-flash}") String model,
            @Value("${catalog.ai.gemini.base-url:https://generativelanguage.googleapis.com}") String baseUrl,
            @Value("${catalog.ai.gemini.timeout-seconds:20}") int timeoutSeconds) {
        this(apiKey, model, buildRestClient(baseUrl, timeoutSeconds));
    }

    GeminiCatalogAiClient(String apiKey, String model, RestClient restClient) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.model = model == null || model.isBlank() ? "gemini-2.5-flash" : model.trim();
        this.restClient = restClient;
    }

    private static RestClient buildRestClient(String baseUrl, int timeoutSeconds) {
        String base = baseUrl != null && baseUrl.endsWith("/")
                ? baseUrl.substring(0, baseUrl.length() - 1)
                : (baseUrl == null ? "https://generativelanguage.googleapis.com" : baseUrl);
        SimpleClientHttpRequestFactory rf = new SimpleClientHttpRequestFactory();
        int ms = Math.max(1000, timeoutSeconds * 1000);
        rf.setConnectTimeout(Duration.ofMillis(ms));
        rf.setReadTimeout(Duration.ofMillis(ms));
        return RestClient.builder().baseUrl(base).requestFactory(rf).build();
    }

    @Override
    public boolean isConfigured() {
        return !apiKey.isEmpty();
    }

    @Override
    public Map<String, AttributeSuggestion> suggestAttributes(
            Product product,
            List<AttributeDefinition> definitions,
            List<AttributeValue> allowedValues) {
        if (!isConfigured()) {
            throw new AiProviderNotConfiguredException("GEMINI_API_KEY chưa được cấu hình");
        }
        Map<String, List<String>> grouped = allowedValues.stream()
                .collect(Collectors.groupingBy(
                        v -> v.getAttribute().getCode(),
                        LinkedHashMap::new,
                        Collectors.mapping(AttributeValue::getValueCode, Collectors.toList())));
        StringBuilder taxonomyText = new StringBuilder();
        for (AttributeDefinition def : definitions) {
            List<String> codes = grouped.getOrDefault(def.getCode(), List.of());
            taxonomyText.append("- ").append(def.getCode())
                    .append(" (multi=").append(Boolean.TRUE.equals(def.getMultiValue())).append("): ")
                    .append(String.join(", ", codes)).append("\n");
        }

        String prompt = """
                You are a fashion catalog classifier. Classify the Vietnamese fashion product into the fixed taxonomy below.
                Return ONLY a JSON object where keys are attribute codes and values are objects {"values": [code...], "confidence": 0.0-1.0}.
                Only use codes listed in the taxonomy. Omit any attribute you are unsure about.

                Product name: %s
                Brand: %s
                Category: %s
                Description: %s

                Taxonomy:
                %s
                """.formatted(
                safe(product.getProductName()),
                product.getBrand() != null ? safe(product.getBrand().getName()) : "",
                product.getCategory() != null ? safe(product.getCategory().getCategoryName()) : "",
                safe(product.getDescription()),
                taxonomyText.toString());

        String text = callGeminiJson(prompt);
        return parseAttributeSuggestions(text);
    }

    @Override
    public Map<String, TranslationSuggestion> translate(
            Product product,
            Set<String> targetLangs,
            List<String> protectedTokens) {
        if (!isConfigured()) {
            throw new AiProviderNotConfiguredException("GEMINI_API_KEY chưa được cấu hình");
        }
        String tokensNote = protectedTokens == null || protectedTokens.isEmpty()
                ? "(none)"
                : String.join(", ", protectedTokens);
        String langsNote = String.join(", ", targetLangs);
        String prompt = """
                Translate this Vietnamese fashion product title and description into: %s.
                Rules:
                1. Preserve brand names and model codes EXACTLY untranslated: %s
                2. Keep tone concise, natural e-commerce fashion copy.
                3. Return ONLY JSON keyed by language code ("en", "ja"), each containing {"productName": "...", "description": "..."}.

                Vietnamese productName: %s
                Vietnamese description: %s
                """.formatted(
                langsNote,
                tokensNote,
                safe(product.getProductName()),
                safe(product.getDescription()));

        String text = callGeminiJson(prompt);
        return parseTranslations(text, targetLangs, protectedTokens);
    }

    private String callGeminiJson(String prompt) {
        Map<String, Object> body = Map.of(
                "contents", List.of(Map.of("parts", List.of(Map.of("text", prompt)))),
                "generationConfig", Map.of("responseMimeType", "application/json", "temperature", 0.2));
        String rawResponse = restClient.post()
                .uri("/v1beta/models/{model}:generateContent", model)
                .header("x-goog-api-key", apiKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(String.class);
        try {
            JsonNode root = JSON.readTree(rawResponse);
            JsonNode textNode = root.path("candidates").path(0).path("content").path("parts").path(0).path("text");
            if (textNode.isMissingNode() || textNode.asText().isBlank()) {
                throw new IllegalStateException("Gemini returned empty candidates");
            }
            return textNode.asText();
        } catch (Exception e) {
            throw new IllegalStateException("Failed to parse Gemini response: " + e.getMessage(), e);
        }
    }

    static Map<String, AttributeSuggestion> parseAttributeSuggestions(String jsonText) {
        Map<String, AttributeSuggestion> out = new LinkedHashMap<>();
        try {
            JsonNode root = JSON.readTree(stripCodeFences(jsonText));
            if (!root.isObject()) {
                return out;
            }
            var fields = root.fields();
            while (fields.hasNext()) {
                var entry = fields.next();
                String attr = entry.getKey();
                JsonNode node = entry.getValue();
                List<String> values = new ArrayList<>();
                BigDecimal conf = null;
                if (node.isObject()) {
                    JsonNode arr = node.has("values") ? node.get("values") : node.get("value");
                    if (arr != null && arr.isArray()) {
                        for (JsonNode item : arr) {
                            if (item.isTextual() && !item.asText().isBlank()) {
                                values.add(item.asText().trim());
                            }
                        }
                    } else if (arr != null && arr.isTextual() && !arr.asText().isBlank()) {
                        values.add(arr.asText().trim());
                    }
                    if (node.has("confidence") && node.get("confidence").isNumber()) {
                        conf = BigDecimal.valueOf(node.get("confidence").asDouble());
                    }
                } else if (node.isArray()) {
                    for (JsonNode item : node) {
                        if (item.isTextual() && !item.asText().isBlank()) {
                            values.add(item.asText().trim());
                        }
                    }
                } else if (node.isTextual() && !node.asText().isBlank()) {
                    values.add(node.asText().trim());
                }
                if (!values.isEmpty()) {
                    out.put(attr, new AttributeSuggestion(values, conf));
                }
            }
        } catch (Exception e) {
            log.warn("Could not parse Gemini attribute JSON: {}", e.getMessage());
        }
        return out;
    }

    static Map<String, TranslationSuggestion> parseTranslations(
            String jsonText,
            Set<String> targetLangs,
            List<String> protectedTokens) {
        Map<String, TranslationSuggestion> out = new LinkedHashMap<>();
        try {
            JsonNode root = JSON.readTree(stripCodeFences(jsonText));
            if (!root.isObject()) {
                return out;
            }
            for (String lang : targetLangs) {
                JsonNode node = root.get(lang);
                if (node != null && node.isObject()) {
                    String name = node.path("productName").asText(null);
                    String desc = node.path("description").asText(null);
                    if (name != null && !name.isBlank()) {
                        name = enforceProtectedTokens(name.trim(), protectedTokens);
                        out.put(lang, new TranslationSuggestion(name, desc == null ? null : desc.trim()));
                    }
                }
            }
        } catch (Exception e) {
            log.warn("Could not parse Gemini translation JSON: {}", e.getMessage());
        }
        return out;
    }

    static String enforceProtectedTokens(String translatedName, List<String> protectedTokens) {
        if (translatedName == null || protectedTokens == null || protectedTokens.isEmpty()) {
            return translatedName;
        }
        String result = translatedName;
        for (String token : protectedTokens) {
            if (token == null || token.isBlank()) {
                continue;
            }
            String trimmed = token.trim();
            if (!result.toLowerCase().contains(trimmed.toLowerCase())) {
                result = result + " " + trimmed;
            }
        }
        return result.trim();
    }

    private static String stripCodeFences(String text) {
        if (text == null) {
            return "";
        }
        String t = text.strip();
        if (t.startsWith("```")) {
            int nl = t.indexOf('\n');
            if (nl > 0) {
                t = t.substring(nl + 1);
            }
            if (t.endsWith("```")) {
                t = t.substring(0, t.length() - 3);
            }
        }
        return t.strip();
    }

    private static String safe(String s) {
        return s == null ? "" : s.strip();
    }
}
