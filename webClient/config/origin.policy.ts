import type { OriginPolicy } from "../src/shared/config/public-config.schema.js";

export const localPolicy = Object.freeze({
    environment: "local",
    apiOrigin: "http://localhost:4000",
    frontendPort: 5173,
} as const);

// Non-routable build fixture only. Live bindings belong to the isolated harness.
export const testBuildPolicy = Object.freeze({
    environment: "test",
    apiOrigin: "https://api.doshka.invalid",
    reservedProductionDomain: "release.example.invalid",
} satisfies OriginPolicy);
