const targets = [
  "darwin-arm64",
  "darwin-x64",
  "linux-arm64",
  "linux-arm64-musl",
  "linux-x64",
  "linux-x64-musl",
  "windows-x64",
] as const;

for (const target of targets) {
  console.log(`Building ${target}...`);

  const result = await Bun.build({
    entrypoints: ["./src/index.ts"],
    compile: {
      target: `bun-${target}`,
      outfile: `./dist/remder-${target}`,
      assets: ["./src/fonts"],
      // aot: true,
      // trim: true,
    },
    minify: true,
    sourcemap: "linked",
    bytecode: true,
    format: "esm",
    features: target.includes("windows") ? ["WINDOWS_CONSOLE"] : [],
    optimize: {
      bytecode: true,
    },
    ...(target.includes("linux") && {
      define: {
        "process.env.OPENTUI_LIBC": JSON.stringify(target.includes("musl") ? "musl" : "glibc"),
      },
    }),
  });
  if (!result.success) {
    console.error(result.logs);
    process.exit(1);
  }
}

export { };
