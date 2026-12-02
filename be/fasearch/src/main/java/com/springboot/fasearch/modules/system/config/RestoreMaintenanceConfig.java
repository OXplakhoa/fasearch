package com.springboot.fasearch.modules.system.config;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;

import com.springboot.fasearch.modules.system.service.RestoreMaintenance;
import com.springboot.fasearch.security.RestoreMaintenanceFilter;

@Configuration(proxyBeanMethods = false)
class RestoreMaintenanceConfig {
    @Bean
    FilterRegistrationBean<RestoreMaintenanceFilter> restoreMaintenanceFilter(RestoreMaintenance maintenance) {
        var registration = new FilterRegistrationBean<>(new RestoreMaintenanceFilter(maintenance));
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 10);
        registration.setAsyncSupported(false);
        return registration;
    }
}
