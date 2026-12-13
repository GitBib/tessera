export default {
  artifactsDir: "web-ext-artifacts",
  ignoreFiles: [
    "package.json",
    "package-lock.json",
    "web-ext-config.mjs",
    "README.md",
    "LICENSE",
    "test",
    "scripts",
    "docs",
    "shots",
    "dist"
  ],
  build: {
    overwriteDest: true
  }
};
