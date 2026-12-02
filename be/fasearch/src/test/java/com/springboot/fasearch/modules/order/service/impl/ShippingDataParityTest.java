package com.springboot.fasearch.modules.order.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ShippingDataParityTest {
    private static final Path STOREFRONT = Path.of("../../fe/src/lib");

    @TempDir
    Path tempDir;

    /** True when this checkout contains the storefront sources and a Node.js new enough to run them. */
    private static boolean nodeRunsTypeScript() {
        try {
            Process version = new ProcessBuilder("node", "--version").redirectErrorStream(true).start();
            String text = new String(version.getInputStream().readAllBytes(), StandardCharsets.UTF_8).strip();
            if (!version.waitFor(10, TimeUnit.SECONDS) || version.exitValue() != 0) return false;
            var parts = text.replaceFirst("^v", "").split("\\.");
            int major = Integer.parseInt(parts[0]), minor = Integer.parseInt(parts[1]);
            return major > 22 || (major == 22 && minor >= 18);
        } catch (Exception unavailable) {
            return false;
        }
    }

    @Test
    void shippingAreasMatchTheStorefrontSource() throws Exception {
        assumeTrue(Files.isDirectory(STOREFRONT.resolve("vietnam-address")), "storefront sources are not in this checkout");
        assumeTrue(nodeRunsTypeScript(), "Node.js 22.18 or newer is required");
        Path log = tempDir.resolve("generate-shipping-areas.log");
        Process check = new ProcessBuilder("node", "scripts/generate-shipping-areas.mjs", "--check")
                .redirectErrorStream(true).redirectOutput(log.toFile()).start();
        try {
            if (!check.waitFor(30, TimeUnit.SECONDS)) {
                fail("Shipping area generator --check timed out");
            }
            assertEquals(0, check.exitValue(), Files.readString(log, StandardCharsets.UTF_8));
        } finally {
            if (check.isAlive()) check.destroyForcibly();
        }
    }

    @Test
    void estimatedWeightPerItemMatchesTheStorefront() throws Exception {
        Path file = STOREFRONT.resolve("customer-commerce.ts");
        assumeTrue(Files.isRegularFile(file), "storefront sources are not in this checkout");
        String source = Files.readString(file, StandardCharsets.UTF_8);
        var match = Pattern.compile("(?m)^export const DEFAULT_WEIGHT_PER_ITEM_GRAM\\s*=\\s*([0-9]+);").matcher(source);
        assertTrue(match.find(), "Storefront item weight must be declared in customer-commerce.ts");
        assertEquals(OrderServiceImpl.DEFAULT_WEIGHT_PER_ITEM_GRAM, Integer.parseInt(match.group(1)));
    }
}
