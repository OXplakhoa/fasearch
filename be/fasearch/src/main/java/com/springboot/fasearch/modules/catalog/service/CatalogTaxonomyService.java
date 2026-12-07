package com.springboot.fasearch.modules.catalog.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.springboot.fasearch.modules.catalog.dto.response.TaxonomyRes;
import com.springboot.fasearch.modules.catalog.entity.AttributeDefinition;
import com.springboot.fasearch.modules.catalog.entity.AttributeValue;
import com.springboot.fasearch.modules.catalog.repository.AttributeDefinitionRepository;
import com.springboot.fasearch.modules.catalog.repository.AttributeValueRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class CatalogTaxonomyService {

    private final AttributeDefinitionRepository definitionRepository;
    private final AttributeValueRepository valueRepository;

    public static String normalizeLang(String lang) {
        if (lang == null) {
            return "vi";
        }
        String normalized = lang.trim().toLowerCase(Locale.ROOT);
        if ("en".equals(normalized) || "ja".equals(normalized)) {
            return normalized;
        }
        return "vi";
    }

    @Transactional(readOnly = true)
    public TaxonomyRes getTaxonomy() {
        List<AttributeDefinition> defs = definitionRepository.findByActiveTrueOrderBySortOrderAsc();
        List<AttributeValue> vals = valueRepository.findAllActiveWithDefinition();
        Map<String, List<AttributeValue>> byAttr = vals.stream()
                .collect(Collectors.groupingBy(v -> v.getAttribute().getCode(), LinkedHashMap::new, Collectors.toList()));

        List<TaxonomyRes.AttributeDefItem> items = defs.stream().map(def -> TaxonomyRes.AttributeDefItem.builder()
                .code(def.getCode())
                .viLabel(def.getViLabel())
                .enLabel(def.getEnLabel())
                .jaLabel(def.getJaLabel())
                .multiValue(Boolean.TRUE.equals(def.getMultiValue()))
                .values(byAttr.getOrDefault(def.getCode(), List.of()).stream()
                        .map(v -> TaxonomyRes.AttributeValItem.builder()
                                .valueCode(v.getValueCode())
                                .viLabel(v.getViLabel())
                                .enLabel(v.getEnLabel())
                                .jaLabel(v.getJaLabel())
                                .build())
                        .toList())
                .build()).toList();
        return TaxonomyRes.builder().attributes(items).build();
    }

    @Transactional(readOnly = true)
    public TaxonomyLookup loadLookup() {
        List<AttributeDefinition> defs = definitionRepository.findByActiveTrueOrderBySortOrderAsc();
        List<AttributeValue> vals = valueRepository.findAllActiveWithDefinition();
        Map<String, AttributeDefinition> defMap = new LinkedHashMap<>();
        for (AttributeDefinition def : defs) {
            defMap.put(def.getCode(), def);
        }
        Map<String, Map<String, AttributeValue>> valMap = new LinkedHashMap<>();
        for (AttributeValue val : vals) {
            valMap.computeIfAbsent(val.getAttribute().getCode(), k -> new LinkedHashMap<>())
                    .put(val.getValueCode(), val);
        }
        return new TaxonomyLookup(defs, vals, defMap, valMap);
    }

    public record TaxonomyLookup(
            List<AttributeDefinition> definitions,
            List<AttributeValue> allValues,
            Map<String, AttributeDefinition> defByCode,
            Map<String, Map<String, AttributeValue>> valuesByAttr) {

        public Optional<AttributeDefinition> definition(String attributeCode) {
            if (attributeCode == null) {
                return Optional.empty();
            }
            return Optional.ofNullable(defByCode.get(attributeCode.trim()));
        }

        public Optional<AttributeValue> value(String attributeCode, String valueCode) {
            if (attributeCode == null || valueCode == null) {
                return Optional.empty();
            }
            Map<String, AttributeValue> map = valuesByAttr.get(attributeCode.trim());
            return map == null ? Optional.empty() : Optional.ofNullable(map.get(valueCode.trim()));
        }

        public String attributeLabel(String attributeCode, String lang) {
            AttributeDefinition def = defByCode.get(attributeCode);
            return def != null ? def.labelFor(lang) : attributeCode;
        }

        public String valueLabel(String attributeCode, String valueCode, String lang) {
            return value(attributeCode, valueCode).map(v -> v.labelFor(lang)).orElse(valueCode);
        }
    }
}
