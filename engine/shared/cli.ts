import { parseArgs } from "util";

export interface CliArgs {
  dir: string;
  dryRun: boolean;
  verbose: boolean;
  input?: string;
}

export function parseCli(extra?: Record<string, { type: "string" | "boolean"; short?: string }>): CliArgs & Record<string, unknown> {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      dir: { type: "string", short: "d" },
      "dry-run": { type: "boolean" },
      verbose: { type: "boolean", short: "v" },
      input: { type: "string", short: "i" },
      ...extra,
    },
    strict: false,
  });

  if (!values.dir) {
    console.error("错误：必须指定 --dir <workspace目录路径>");
    process.exit(1);
  }

  return {
    dir: values.dir as string,
    dryRun: (values["dry-run"] as boolean) ?? false,
    verbose: (values.verbose as boolean) ?? false,
    input: values.input as string | undefined,
    ...values,
  };
}

export function log(verbose: boolean, ...args: unknown[]) {
  if (verbose) console.log("[verbose]", ...args);
}
