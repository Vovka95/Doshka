import { defineConfig, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import {
    loadPublicConfig,
    validateListener,
} from "./config/load-public-config";
import { localPolicy, testBuildPolicy } from "./config/origin.policy";

export default defineConfig(({ command }): UserConfig => {
    const config = loadPublicConfig(
        process.env,
        command === "build" ? testBuildPolicy : undefined,
    );
    return {
        // Only the validated projection is public. Disable automatic dotenv and prefix exposure.
        envDir: false,
        envPrefix: [],
        define: { __DOSHKA_PUBLIC_CONFIG__: JSON.stringify(config) },
        server: { port: localPolicy.frontendPort, strictPort: true },
        plugins: [
            react(),
            tailwindcss(),
            {
                name: "local-listener-policy",
                configResolved({ server }) {
                    if (config.appEnv === "local")
                        validateListener(server.port, server.strictPort);
                },
            },
        ],
        resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
    };
});
