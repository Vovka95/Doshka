import { z } from "zod";

type OriginPolicy = Readonly<{ apiOrigin: string }> &
    (
        | { readonly environment: "local" | "production" }
        | {
              readonly environment: "test";
              readonly reservedProductionDomain: string;
          }
    );

const environment = z.enum(["local", "test", "production"]);
const origin = z.url({ protocol: /^https?$/ });

function validOrigin(value: string, policy: OriginPolicy) {
    if (!origin.safeParse(value).success) return false;
    const url = new URL(value);
    if (
        url.origin !== value ||
        url.hostname.includes("*") ||
        url.hostname.endsWith(".")
    )
        return false;
    if (policy.environment === "production") return url.protocol === "https:";
    if (policy.environment === "test") {
        const reserved = policy.reservedProductionDomain;
        if (
            !reserved ||
            !z.hostname().safeParse(reserved).success ||
            reserved !== reserved.toLowerCase()
        )
            return false;
        return (
            url.hostname !== reserved && !url.hostname.endsWith("." + reserved)
        );
    }
    return true;
}

export function publicConfig(
    input: Readonly<Record<string, string | undefined>>,
    policy?: OriginPolicy,
) {
    const parsed = environment.safeParse(input.VITE_APP_ENV);
    if (!parsed.success)
        throw new Error("VITE_APP_ENV — unsupported environment");
    if (
        Object.keys(input).some(
            (key) =>
                key.startsWith("VITE_") &&
                key !== "VITE_APP_ENV" &&
                key !== "VITE_API_URL",
        )
    ) {
        throw new Error("Unexpected public configuration key");
    }
    const api = input.VITE_API_URL;
    if (
        !policy ||
        policy.environment !== parsed.data ||
        !api ||
        api !== policy.apiOrigin ||
        !validOrigin(api, policy)
    ) {
        throw new Error("VITE_API_URL — missing or unapproved API origin");
    }
    return Object.freeze({ appEnv: parsed.data, apiBaseUrl: api });
}

export type PublicConfig = ReturnType<typeof publicConfig>;
export type { OriginPolicy };
