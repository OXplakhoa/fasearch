package com.springboot.fasearch.modules.system.service;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

import org.springframework.stereotype.Component;

import com.springboot.fasearch.modules.system.service.PgProcessCommandBuilder.ProcessSpec;

@Component
public class SystemProcessExecutor implements ProcessExecutor {
    @Override
    public ProcessResult execute(ProcessSpec spec, int timeoutSeconds) {
        ProcessBuilder builder = new ProcessBuilder(spec.command());
        builder.redirectOutput(ProcessBuilder.Redirect.DISCARD);
        builder.redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().clear();
        builder.environment().put("PATH", "/usr/bin:/bin");
        builder.environment().put("LC_ALL", "C.UTF-8");
        builder.environment().putAll(spec.env());
        Process process = null;
        try {
            process = builder.start();
            if (!process.waitFor(timeoutSeconds, TimeUnit.SECONDS)) {
                stop(process);
                return new ProcessResult(-1, true);
            }
            return new ProcessResult(process.exitValue(), false);
        } catch (InterruptedException e) {
            if (process != null) {
                stop(process);
            }
            Thread.currentThread().interrupt();
            return new ProcessResult(-1, true);
        } catch (IOException e) {
            return new ProcessResult(-1, false);
        }
    }

    private static void stop(Process process) {
        process.destroyForcibly();
        // Do not let the worker proceed while the process can still issue SQL.
        process.onExit().join();
    }
}
