package com.springboot.fasearch.modules.system.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "fasearch.backup", name = "auto-enabled", havingValue = "true")
public class SystemSchedulingConfig {
}
