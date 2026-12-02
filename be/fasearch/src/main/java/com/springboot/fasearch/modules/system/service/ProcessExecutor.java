package com.springboot.fasearch.modules.system.service;

import com.springboot.fasearch.modules.system.service.PgProcessCommandBuilder.ProcessSpec;

public interface ProcessExecutor {

    record ProcessResult(int exitCode, boolean timedOut) {
    }

    ProcessResult execute(ProcessSpec spec, int timeoutSeconds);
}
