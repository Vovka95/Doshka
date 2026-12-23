import type { PublicConfig } from "./public-config.schema";

declare const __DOSHKA_PUBLIC_CONFIG__: PublicConfig;

export const env = Object.freeze(__DOSHKA_PUBLIC_CONFIG__);
