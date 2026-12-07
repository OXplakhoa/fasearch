package com.springboot.fasearch.modules.auth.dto.response;

import java.util.List;

public record PermissionCatalogGroupRes(String code, String label, List<PermissionItem> permissions) {

    public record PermissionItem(String code, String label) {
    }
}
