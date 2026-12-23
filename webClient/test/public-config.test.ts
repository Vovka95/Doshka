import assert from "node:assert/strict";
import { test } from "node:test";
import {
    loadPublicConfig,
    validateListener,
} from "../config/load-public-config.js";
import { testBuildPolicy } from "../config/origin.policy.js";

const local = { VITE_APP_ENV: "local", VITE_API_URL: "http://localhost:4000" };
const production = {
    environment: "production",
    apiOrigin: "https://api.release.example.invalid",
} as const;
const isolated = {
    environment: "test",
    apiOrigin: "https://api.run.invalid",
    reservedProductionDomain: "release.example.invalid",
} as const;
const empty = () => "";
const neverRead = () => assert.fail("Unexpected Local file access");

test("Local loading preserves process precedence and exposes only public values", () => {
    const config = loadPublicConfig(
        { ...local, FRONTEND_PORT: "5173", JWT_SECRET: "private-canary" },
        undefined,
        () =>
            "VITE_API_URL=http://ignored.invalid\nDATABASE_URL=private-canary",
    );
    assert.deepEqual(config, {
        appEnv: "local",
        apiBaseUrl: "http://localhost:4000",
    });
    assert.ok(Object.isFrozen(config));
});
test("Local selector permits the workspace file only after explicit selection", () => {
    const config = loadPublicConfig(
        { VITE_APP_ENV: "local" },
        undefined,
        () => "VITE_API_URL=http://localhost:4000",
    );
    assert.equal(config.apiBaseUrl, local.VITE_API_URL);
    assert.throws(
        () => loadPublicConfig(local, undefined, () => "VITE_APP_ENV=test"),
        /VITE_APP_ENV/,
    );
    assert.throws(
        () =>
            loadPublicConfig(
                { ...local, VITE_API_URL: "" },
                undefined,
                () => "VITE_API_URL=http://localhost:4000",
            ),
        /VITE_API_URL/,
    );
});
test("only missing Local files permit process-only operation", () => {
    assert.equal(
        loadPublicConfig(local, undefined, () => {
            throw Object.assign(new Error(), { code: "ENOENT" });
        }).appEnv,
        "local",
    );
    assert.throws(
        () =>
            loadPublicConfig(local, undefined, () => {
                throw new Error("private-canary");
            }),
        /^Error: Cannot load Local frontend configuration$/,
    );
});
for (const selector of [undefined, "", "Local", "preview", "local "]) {
    test(
        "reject selector " + String(selector) + " without file fallback",
        () => {
            assert.throws(
                () =>
                    loadPublicConfig(
                        { VITE_APP_ENV: selector },
                        undefined,
                        neverRead,
                    ),
                /VITE_APP_ENV/,
            );
        },
    );
}
for (const policy of [production, isolated]) {
    test(
        policy.environment +
            " requires exact independent metadata and skips Local files",
        () => {
            const input = {
                VITE_APP_ENV: policy.environment,
                VITE_API_URL: policy.apiOrigin,
            };
            assert.equal(
                loadPublicConfig(input, policy, neverRead).apiBaseUrl,
                policy.apiOrigin,
            );
            assert.throws(
                () => loadPublicConfig(input, undefined, neverRead),
                /VITE_API_URL/,
            );
            assert.throws(
                () =>
                    loadPublicConfig(
                        input,
                        policy === production ? isolated : production,
                        neverRead,
                    ),
                /VITE_API_URL/,
            );
            assert.throws(
                () =>
                    loadPublicConfig(
                        { ...input, VITE_API_URL: "https://other.invalid" },
                        policy,
                        neverRead,
                    ),
                /VITE_API_URL/,
            );
        },
    );
}
test("synthetic build policy cannot authorize another Test or Production endpoint", () => {
    const input = {
        VITE_APP_ENV: "test",
        VITE_API_URL: "https://api.doshka.invalid",
    };
    assert.equal(
        loadPublicConfig(input, testBuildPolicy, neverRead).appEnv,
        "test",
    );
    assert.throws(
        () =>
            loadPublicConfig(
                { ...input, VITE_API_URL: production.apiOrigin },
                testBuildPolicy,
                neverRead,
            ),
        /VITE_API_URL/,
    );
    assert.throws(
        () =>
            loadPublicConfig(
                { ...input, VITE_APP_ENV: "production" },
                testBuildPolicy,
                neverRead,
            ),
        /VITE_API_URL/,
    );
});
test("Local ignores external policies and rejects alternate targets", () => {
    for (const api of [
        undefined,
        "http://127.0.0.1:4000",
        "http://localhost:4001",
        production.apiOrigin,
        isolated.apiOrigin,
    ]) {
        assert.throws(
            () =>
                loadPublicConfig(
                    { ...local, VITE_API_URL: api },
                    production,
                    empty,
                ),
            /VITE_API_URL/,
        );
    }
});
for (const [reason, apiOrigin] of Object.entries({
    insecure: "http://api.release.example.invalid",
    credentials: "https://user:private-canary@api.invalid",
    prefix: "https://api.invalid/api",
    slash: "https://api.invalid/",
    query: "https://api.invalid?x",
    fragment: "https://api.invalid#x",
    wildcard: "https://*.invalid",
    trailingDot: "https://api.invalid.",
    scheme: "ftp://api.invalid",
    relative: "relative",
})) {
    test("Production rejects unsafe origin format " + reason, () => {
        assert.throws(
            () =>
                loadPublicConfig(
                    { VITE_APP_ENV: "production", VITE_API_URL: apiOrigin },
                    { ...production, apiOrigin },
                    neverRead,
                ),
            /^Error: VITE_API_URL — missing or unapproved API origin$/,
        );
    });
}
test("Test excludes Local and reserved Production endpoints even in matching descriptors", () => {
    for (const apiOrigin of [
        local.VITE_API_URL,
        production.apiOrigin,
        "https://release.example.invalid",
        "https://www.release.example.invalid",
    ]) {
        assert.throws(
            () =>
                loadPublicConfig(
                    { VITE_APP_ENV: "test", VITE_API_URL: apiOrigin },
                    { ...isolated, apiOrigin },
                    neverRead,
                ),
            /VITE_API_URL/,
        );
    }
});
test("unexpected public keys are rejected without disclosure", () => {
    assert.throws(
        () =>
            loadPublicConfig(
                { ...local, VITE_PRIVATE: "private-canary" },
                undefined,
                empty,
            ),
        /^Error: Unexpected public configuration key$/,
    );
    assert.throws(
        () =>
            loadPublicConfig(
                local,
                undefined,
                () => "VITE_TOKEN=private-canary",
            ),
        /Unexpected public/,
    );
});
test("Local listener rejects alternate ports and automatic fallback", () => {
    validateListener(5173, true);
    assert.throws(() => validateListener(5174, true), /FRONTEND_PORT/);
    assert.throws(() => validateListener(5173, false), /FRONTEND_PORT/);
    assert.throws(
        () =>
            loadPublicConfig(
                { ...local, FRONTEND_PORT: "5174" },
                undefined,
                empty,
            ),
        /FRONTEND_PORT/,
    );
});

test("Test needs a valid independent reserved domain", () => {
    for (const reservedProductionDomain of [
        "",
        "*.invalid",
        "https://release.example.invalid",
    ]) {
        assert.throws(
            () =>
                loadPublicConfig(
                    { VITE_APP_ENV: "test", VITE_API_URL: isolated.apiOrigin },
                    { ...isolated, reservedProductionDomain },
                    neverRead,
                ),
            /VITE_API_URL/,
        );
    }
});
