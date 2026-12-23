import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";
import {
    publicConfig,
    type OriginPolicy,
} from "../src/shared/config/public-config.schema.js";
import { localPolicy } from "./origin.policy.js";

type ReadFile = (path: string) => string;

function localSettings(read: ReadFile): NodeJS.ProcessEnv {
    const path = fileURLToPath(new URL("../.env.frontend", import.meta.url));
    try {
        return parseEnv(read(path));
    } catch (error) {
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "ENOENT"
        )
            return {};
        throw new Error("Cannot load Local frontend configuration");
    }
}

export function loadPublicConfig(
    input: NodeJS.ProcessEnv,
    trusted?: OriginPolicy,
    read: ReadFile = (path) => readFileSync(path, "utf8"),
) {
    if (input.VITE_APP_ENV !== "local") {
        if (
            input.VITE_APP_ENV === "test" &&
            input.VITE_API_URL === localPolicy.apiOrigin
        ) {
            throw new Error("VITE_API_URL — missing or unapproved API origin");
        }
        return publicConfig(input, trusted);
    }
    const file = localSettings(read);
    if (file.VITE_APP_ENV !== undefined && file.VITE_APP_ENV !== "local")
        throw new Error("VITE_APP_ENV — conflicting Local file");
    const merged = { ...file, ...input };
    if (
        merged.FRONTEND_PORT !== undefined &&
        merged.FRONTEND_PORT !== String(localPolicy.frontendPort)
    ) {
        throw new Error("FRONTEND_PORT — unapproved listener");
    }
    return publicConfig(merged, localPolicy);
}

export function validateListener(
    port: number | undefined,
    strictPort: boolean | undefined,
) {
    if (port !== localPolicy.frontendPort || !strictPort)
        throw new Error("FRONTEND_PORT — unapproved listener");
}
