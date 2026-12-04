import { defineConfig } from "vite";

// GitHub Pages serves this repo at https://dhvani427.github.io/vision-theremin/,
// so builds must prefix every asset URL with the repo name. `npm run preview`
// serves the finished build, so it uses the same prefix.
// Only the dev server keeps the root path, so http://localhost:5173/ still works.
const REPO_NAME = "vision-theremin";

export default defineConfig(({ command, isPreview }) => ({
  base: command === "serve" && !isPreview ? "/" : `/${REPO_NAME}/`,
}));
