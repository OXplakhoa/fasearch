package com.springboot.fasearch.modules.sourcing.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.springboot.fasearch.modules.sourcing.entity.AppSetting;

public interface AppSettingRepository extends JpaRepository<AppSetting, String> {
}
