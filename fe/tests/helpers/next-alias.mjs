import { existsSync, readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const srcRoot = new URL("../../src/", import.meta.url);

export function registerNextAlias({ components = false } = {}) {
  const ts = components ? createRequire(import.meta.url)("typescript") : undefined;
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      let base;
      let path;
      if (specifier.startsWith("@/")) {
        base = srcRoot;
        path = specifier.slice(2);
      } else if (components && context.parentURL?.startsWith(srcRoot.href) && /^\.\.?\//.test(specifier)) {
        base = context.parentURL;
        path = specifier;
      }
      if (base) {
        const candidates = /\.[a-z0-9]+$/i.test(path)
          ? [path]
          : [`${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`];
        for (const candidate of candidates) {
          const url = new URL(candidate, base);
          if (existsSync(fileURLToPath(url))) {
            return nextResolve(url.href, context);
          }
        }
      }
      const nextEntry = specifier === "next/server" || (components && /^next\/(link|navigation)$/.test(specifier));
      return nextResolve(nextEntry ? `${specifier}.js` : specifier, context);
    },
    load(url, context, nextLoad) {
      if (ts && url.startsWith(srcRoot.href)) {
        if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
        if (url.endsWith(".tsx")) {
          const fileName = fileURLToPath(url);
          const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
            fileName,
            compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
          });
          return { format: "module", source: outputText, shortCircuit: true };
        }
      }
      return nextLoad(url, context);
    },
  });
  return () => hooks.deregister();
}
