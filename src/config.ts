/*
 * config.ts - manage config files
 * */
import { homedir } from "node:os";
import { join } from "path";
import { parseArgs } from "node:util";

// Use ~/.config/ on all systems, including Windows
// `~` resolves to `C:\Users\<user>\` on Windows
const configDir = join(homedir(), ".config", "remder");
const configFilePath = join(configDir, "config.yaml");

type Config = {
  debug: boolean;
  noRenderImages: boolean;
  noRenderHeadings: boolean;
  theme: string;
  printToStdout: boolean;
  width: string;
  height: string;
};

const args = parseArgs({
  options: {
    noRenderImages: {
      type: "boolean",
      short: "i",
    },
    noRenderHeadings: {
      type: "boolean",
      short: "H",
    },
    theme: {
      type: "string",
      short: "T",
    },
    width: {
      type: "string",
      short: "w",
    },
    height: {
      type: "string",
      short: "y",
    },
    printToStdout: {
      type: "boolean",
      short: "o",
    },
    debug: {
      type: "boolean",
      short: "d",
    },
    help: {
      type: "boolean",
      default: false,
      short: "h",
    },
  },
  allowPositionals: true,
});
const defaultArgs = {
  debug: false,
  noRenderImages: false,
  noRenderHeadings: false,
  printToStdout: false,
  theme: "Dark",
  width: process.stdout.columns?.toString() || "80",
  height: process.stdout.rows?.toString() || "25",
};
// Filter out supplied arguments whose value is undefined
const filterOutUndefinedArgs: {
  debug?: boolean;
  noRenderImages?: boolean;
  noRenderHeadings?: boolean;
  theme?: string;
  printToStdout?: boolean;
  width?: string;
  height?: string;
  help: boolean;
} = {
  ...Object.fromEntries(Object.entries(args.values).filter(([_, v]) => v !== undefined)),
  help: args.values.help, // This line is unnecessary, but TypeScript thinks otherwise
};
const opts: {
  positionals: string[];
  values: {
    debug: boolean;
    noRenderImages: boolean;
    noRenderHeadings: boolean;
    theme: string;
    printToStdout: boolean;
    width: string;
    height: string;
    help: boolean;
  };
} = {
  positionals: args.positionals,
  values: { ...defaultArgs, help: false },
};

function validateConfig(config: unknown): asserts config is Config {
  if (!config || typeof config !== "object") {
    throw new Error("Invalid configuration: File must be a flat structure.");
  }
  const errorList = [];
  const optsAndValuesMap: Record<string, "string" | "boolean"> = {
    debug: "boolean",
    noRenderImages: "boolean",
    noRenderHeadings: "boolean",
    theme: "string",
    printToStdout: "boolean",
    width: "string",
    height: "string",
  };
  for (const [key, value] of Object.entries(config)) {
    // This serves to check if the key exists and the value is the specified type
    const mapKey = optsAndValuesMap[key];
    if (!mapKey) {
      errorList.push(`${key} is not an option`);
    } else if (typeof value !== mapKey) {
      errorList.push(`${key} should be of the type "${mapKey}" and not ${typeof value}`);
    }
  }
  if (errorList.length > 0) {
    throw new Error(`Invalid config: ${errorList.join(", ")}`);
  }
  return;
}

// Initialize here so we can assign to it in a bit
export let modifyConfig: (val: string) => void;

try {
  const fileRef = Bun.file(configFilePath);
  const configFile = await fileRef.text();
  const parsedConfig = Bun.YAML.parse(configFile);
  validateConfig(parsedConfig);
  // Assign the function here
  modifyConfig = (val: string) => {
    parsedConfig.theme = val;
    opts.values.theme = val;
    const replacedText = configFile.replace(/^theme: .*$/m, `theme: ${val}`);
    fileRef.write(replacedText);
  };
  // Merge the parsed config
  opts.values = {
    ...defaultArgs,
    ...parsedConfig,
    ...filterOutUndefinedArgs,
  };
} catch (err) {
  opts.values = {
    ...defaultArgs,
    ...filterOutUndefinedArgs,
  };
  if (!(err instanceof Error && "code" in err && err.code === "ENOENT")) {
    console.error(err);
  }
}

export const finalOpts = opts;
