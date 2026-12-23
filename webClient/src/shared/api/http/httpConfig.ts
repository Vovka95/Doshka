import { env } from "@/shared/config";

export const httpConfig = {
    baseUrl: `${env.apiBaseUrl}/api`,
    timeoutMs: 20_000,
    withCredentials: true,
};
