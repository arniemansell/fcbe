import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const repositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1];

export default defineConfig({
  base:
    process.env.GITHUB_ACTIONS === "true" && repositoryName
      ? `/${repositoryName}/`
      : "/fcbe/",
  plugins: [svelte()],
  test: {
    environment: "node",
  },
});
