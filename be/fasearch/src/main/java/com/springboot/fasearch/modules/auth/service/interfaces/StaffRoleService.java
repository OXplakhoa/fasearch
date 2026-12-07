package com.springboot.fasearch.modules.auth.service.interfaces;

import java.util.List;

import com.springboot.fasearch.modules.auth.dto.request.StaffRoleCreateReq;
import com.springboot.fasearch.modules.auth.dto.request.StaffRoleUpdateReq;
import com.springboot.fasearch.modules.auth.dto.response.PermissionCatalogGroupRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffAccountRolesRes;
import com.springboot.fasearch.modules.auth.dto.response.StaffRoleRes;

public interface StaffRoleService {

    List<PermissionCatalogGroupRes> catalog();

    List<StaffRoleRes> listRoles();

    StaffRoleRes getRole(Long roleId);

    StaffRoleRes createRole(StaffRoleCreateReq req);

    StaffRoleRes updateRole(Long roleId, StaffRoleUpdateReq req);

    void deleteRole(Long roleId);

    List<StaffAccountRolesRes> listStaffAccounts(String keyword, boolean unlinked);

    StaffAccountRolesRes getAccountRoles(Long accountId);

    StaffAccountRolesRes assignAccountRoles(Long accountId, List<Long> roleIds, String actorUsername);
}
