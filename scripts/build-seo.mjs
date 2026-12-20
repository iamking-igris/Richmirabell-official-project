import { loadEnv } from "vite";
import { writeSeoOutput } from "./seo-output.mjs";

const env = loadEnv("production", process.cwd(), "VITE_");
await writeSeoOutput("dist", env.VITE_SITE_URL);
console.log("SEO: wrote canonical metadata, sitemap, robots and non-indexable route shells.");
