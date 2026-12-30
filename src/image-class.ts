import { Resvg } from "@resvg/resvg-js";
import { randomUUID } from "crypto";
import { join, dirname, isAbsolute } from "path";
import type { Token } from "markdown-it";
import {
  BoxRenderable,
  ImageRenderable,
  TextRenderable,
  StyledText,
  type RenderContext,
} from "@opentui/core";
import { Logger } from "tslog";
import { queryTerminal } from "terminal-query";
import { openSync } from "node:fs";
import { ReadStream } from "node:tty";
import { feature } from "bun:bundle";

type BufferedLog = {
  level: "log" | "error";
  line: string;
};

const argv = process.argv.slice(1);
const separator = argv.indexOf("--");
const options = separator === -1 ? argv : argv.slice(0, separator);

const printToStdout = options.some(
  (arg) =>
    arg === "--print-to-stdout"
    || (arg.startsWith("-") && !arg.startsWith("--") && arg.slice(1).includes("o")),
);

const logbuf: BufferedLog[] = [];
let writeLog: ((entry: BufferedLog) => void) | undefined;
const logger = new Logger({ type: "hidden" });

logger.attachTransport({
  format: "pretty",
  write(record, line) {
    const entry: BufferedLog = {
      level: (record._logMeta?.logLevelId || 5) >= 5 ? "error" : "log",
      line,
    };
    if (writeLog) {
      writeLog(entry);
    } else {
      logbuf.push(entry);
    }
  },
});

let terminalInput: NodeJS.ReadStream | undefined = undefined;

if (process.stdin.isTTY) {
  terminalInput = process.stdin;
} else if (process.platform === "win32" && feature("WINDOWS_CONSOLE")) {
  const openWindowsConsoleInput = (await import("./windows-console-input")).openWindowsConsoleInput;
  terminalInput = openWindowsConsoleInput().stream;
} else {
  terminalInput = new ReadStream(openSync("/dev/tty", "r+"));
}

// This marks the start of the section written by GPT
const activeImageSpinners = new Set<TextRenderable>();
let imageSpinnerLoop: ReturnType<typeof setInterval> | undefined;

function registerImageSpinner(spinner: TextRenderable) {
  activeImageSpinners.add(spinner);
  if (imageSpinnerLoop) return;

  imageSpinnerLoop = setInterval(() => {
    Image.frame = (Image.frame + 1) % Image.frames.length;
    const content = new StyledText([
      { text: `${Image.frames[Image.frame]!} Loading`, __isChunk: true },
    ]);
    for (const activeSpinner of activeImageSpinners) {
      activeSpinner.content = content;
    }
  }, 80);
}

function unregisterImageSpinner(spinner: TextRenderable) {
  activeImageSpinners.delete(spinner);
  if (activeImageSpinners.size > 0 || !imageSpinnerLoop) return;

  clearInterval(imageSpinnerLoop);
  imageSpinnerLoop = undefined;
}

async function waitForRetry(delayMs: number, signal?: AbortSignal) {
  if (signal?.aborted) throw signal.reason;
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener("abort", abort);
      resolve();
    };
    const timer = setTimeout(finish, delayMs);
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}
// This marks the end of the section written by GPT

export default class Image {
  private static pendingLoads = new Set<Image>();
  private static documentGeneration = 0;
  private readonly documentGeneration = Image.documentGeneration;
  private abortController = new AbortController();
  private cancelled = false;
  private spinner?: TextRenderable;
  private _imageBuffer: Promise<Uint8Array<ArrayBuffer> | undefined> | undefined;
  public get imageBuffer(): Promise<Uint8Array<ArrayBuffer> | undefined> {
    if (this.cancelled || this.documentGeneration !== Image.documentGeneration) {
      return Promise.resolve(undefined);
    }
    Image.pendingLoads.add(this);
    return (this._imageBuffer ??= Image.getBuffer(
      this.filePath,
      this.path,
      this.abortController.signal,
    ));
  }
  public type: "image";
  public properties: {};
  private id: `${string}-${string}-${string}-${string}-${string}`;
  private loadState: "not loaded" | "loading" | "loaded";
  public static frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  public static frame = 0;

  public static cancelPendingLoads() {
    Image.documentGeneration++;
    for (const image of Image.pendingLoads) image.cancel();
  }

  private cancel() {
    this.cancelled = true;
    this.abortController.abort();
    if (this.spinner) unregisterImageSpinner(this.spinner);
    Image.pendingLoads.delete(this);
  }

  constructor(
    public path: string,
    public filePath: string,
    public imageAlt: string,
    public token: Token,
    public parentAlignment?: "left" | "center" | "right",
  ) {
    this.type = "image";
    this.properties = {};
    this.id = randomUUID();
    this.loadState = "not loaded";
  }
  static preferNativeRender = !/tmux|screen|^xterm$|alacritty/.test(process.env.TERM || "");
  static async getBuffer(filePath: string, path: string, signal?: AbortSignal) {
    logger.info("path: " + path + " | " + "absolute?: " + isAbsolute(path));
    logger.info("tried to access" + isAbsolute(path) ? path : join(dirname(filePath), path));
    try {
      let properPath;
      const pathSeparator = /(?<!:\/|:|\\)\//;
      // This regex matches a `/` if it is not preceded by `:/`, `:`, or `\`
      const filePathArray = filePath.split(pathSeparator).slice(0, -1);
      const pathArray = path.split(pathSeparator);
      if (URL.canParse(path)) {
        properPath = path;
      } else if (isAbsolute(path)) {
        properPath = (filePathArray[0] === undefined ? "" : filePathArray[0]) + path;
      } else {
        for (const dir of pathArray) {
          if (dir === ".") {
            continue;
          } else if (dir === "..") {
            filePathArray.pop();
          } else {
            filePathArray.push(dir);
          }
        }
        properPath = filePathArray.join("/");
      }
      logger.info(
        `path is ${properPath}. file path array was ${JSON.stringify(filePathArray)}. supplied image path was ${path}`,
      );
      if (URL.canParse(properPath)) {
        const retryableStatuses = new Set([408, 429, 500, 502, 503, 504]);
        for (let attempt = 0; attempt < 3; attempt++) {
          let response: Response;
          try {
            const timeoutSignal = AbortSignal.timeout(10_000);
            const fetchSignal = signal
              ? AbortSignal.any([signal, timeoutSignal])
              : timeoutSignal;
            response = await fetch(properPath, { signal: fetchSignal });
          } catch (error) {
            if (signal?.aborted || attempt === 2) throw error;
            await waitForRetry(250 * 2 ** attempt, signal);
            continue;
          }

          if (response.ok) return new Uint8Array(await response.arrayBuffer());
          if (!retryableStatuses.has(response.status) || attempt === 2) {
            throw new Error(`Image request failed: ${response.status} ${response.statusText}`);
          }
          await response.body?.cancel();
          await waitForRetry(250 * 2 ** attempt, signal);
        }
        throw new Error("Image request failed after retries");
      }
      signal?.throwIfAborted();
      const bytes = await Bun.file(properPath).bytes();
      signal?.throwIfAborted();
      return bytes;
    } catch (err) {
      if (!signal?.aborted) logger.error(`${err}`);
      return undefined;
    }
  }
  async getImageSize(
    tempBuf: Uint8Array<ArrayBuffer> | Buffer<ArrayBufferLike>,
    parentWidth: number,
    makeOneRowHigh: boolean,
    ctx?: RenderContext,
  ) {
    // We use another package instead of using the resolution given by OpenTUI
    // because the `--print-to-stdout` option does not use OpenTUI
    let pixelWidth, pixelHeight;
    const terminalWidth = process.stdout.columns;
    const terminalHeight = process.stdout.rows;
    const getImageSize = (await import("image-size")).imageSize;
    const imageSize = getImageSize(tempBuf);
    if (ctx) {
      pixelWidth = ctx.resolution?.width || 1920;
      pixelHeight = ctx.resolution?.height || 1080;
    } else {
      const response = await queryTerminal("\u001b[14t", { stdin: terminalInput });
      const dimensions = response?.match(/\u001b\[4;(\d+);(\d+)t/);
      if (!dimensions || !terminalWidth || !terminalHeight) {
        throw new Error("Failed to query terminal pixel and cell dimensions");
      }
      pixelHeight = Number(dimensions[1]);
      pixelWidth = Number(dimensions[2]);
      if (!pixelHeight || !pixelWidth) {
        throw new Error(`Invalid terminal pixel dimensions: ${response}`);
      }
    }
    const cellAspectRatio = pixelHeight / terminalHeight / (pixelWidth / terminalWidth);
    logger.info(`image type: ${imageSize.type}`);
    const rowHeight = pixelHeight / terminalHeight;
    const cellWidth = pixelWidth / terminalWidth;
    const pxRatio = imageSize.width / imageSize.height;
    const ratio = pxRatio * cellAspectRatio; // cellAspectRatio is around 2 usually
    let tempWidth = imageSize.width;
    let tempHeight;
    let shouldUseWidth = true;
    const passedWidth = this.token.attrGet("width");
    const passedHeight = this.token.attrGet("height");
    const parseAttrs = /(?<num>\d+)(?<unit>\D+)?/;
    if (passedWidth) {
      const parsedWidth = String(passedWidth).match(parseAttrs);
      const integerWidth = parseInt(parsedWidth?.groups?.num || "1");
      const unit = parsedWidth?.groups?.unit;
      if (unit === "px") {
        tempWidth = integerWidth;
      } else if (unit === "pt") {
        tempWidth = (integerWidth * 4) / 3;
      } else if (unit === "%") {
        tempWidth = (integerWidth / 100) * parentWidth * cellWidth;
      } else if (unit === "pc") {
        tempWidth = integerWidth * 16;
      } else {
        tempWidth = integerWidth;
      }
    }
    if (passedHeight) {
      const parsedHeight = String(passedHeight).match(parseAttrs);
      shouldUseWidth = false;
      const integerHeight = parseInt(parsedHeight?.groups?.num || "1");
      const unit = parsedHeight?.groups?.unit;
      if (unit === "px") {
        tempHeight = integerHeight;
      } else if (unit === "pt") {
        tempHeight = (integerHeight * 4) / 3;
      } else if (unit === "pc") {
        tempHeight = integerHeight * 16;
      } else {
        tempHeight = integerHeight;
      }
    }
    if (!(passedWidth && passedHeight) && makeOneRowHigh) {
      tempWidth = ratio * cellWidth;
      shouldUseWidth = true;
    }
    if (tempWidth > (parentWidth - 2) * cellWidth) tempWidth = (parentWidth - 2) * cellWidth;
    const width = tempWidth;
    const height = tempHeight ?? width / pxRatio;
    logger.info(
      `width for ${this.imageAlt || "unknown"}: pixels - ${width}, cells - ${width / cellWidth}`,
    );
    return {
      cellWidth,
      rowHeight,
      shouldUseWidth,
      width,
      height,
      imageType: imageSize.type,
    };
  }
  async #finishLoad(
    ctx: RenderContext,
    wrapper: BoxRenderable,
    spinner: TextRenderable,
    parentWidth: number,
    makeOneRowHigh: boolean,
  ) {
    const tempBuf = await this.imageBuffer;
    if (this.cancelled) return;
    if (tempBuf === undefined) {
      this.loadState = "loaded";
      Image.pendingLoads.delete(this);
      unregisterImageSpinner(spinner);
      spinner.visible = false;
      wrapper.remove(spinner);
      wrapper.add(
        new TextRenderable(ctx, {
          content: `\u{f082b} ${this.imageAlt}`,
          fg: "gray",
        }),
      );
      return;
    }
    const { cellWidth, rowHeight, shouldUseWidth, width, height, imageType } =
      await this.getImageSize(tempBuf, parentWidth, makeOneRowHigh, ctx);
    if (this.cancelled) return;
    const buf =
      imageType === "svg"
        ? new Resvg(Buffer.from(tempBuf!), {
          fitTo: {
            mode: shouldUseWidth ? "width" : "height",
            value: shouldUseWidth ? width : height,
          },
          shapeRendering: 2,
        })
          .render()
          .asPng()
        : tempBuf;
    const imageRenderable = new ImageRenderable(ctx, {
      source: buf,
      id: `${this.id}__image`,
      padding: 0,
      margin: 0,
      width: Math.ceil(width / cellWidth),
      height: Math.ceil(height / rowHeight),
      onLoad: async () => {
        logger.info(`image height: px - ${height} colums - ${height / rowHeight}`);
        Image.pendingLoads.delete(this);
        unregisterImageSpinner(spinner);
        spinner.visible = false;
        wrapper.remove(spinner);
        this.loadState = "loaded";
      },
      onError: (err) => {
        Image.pendingLoads.delete(this);
        unregisterImageSpinner(spinner);
        logger.error(`Caught error: ${err}`);
        wrapper.add(
          new TextRenderable(ctx, {
            content: `\u{f082b} ${this.imageAlt}`,
            fg: "gray",
          }),
        );
        spinner.visible = false;
        wrapper.remove(spinner);
        this.loadState = "loaded";
      },
    });
    wrapper.add(imageRenderable);
    return;
  }
  load(ctx: RenderContext, parentWidth: number, makeOneRowHigh: boolean) {
    if (
      this.cancelled
      || this.documentGeneration !== Image.documentGeneration
      || this.loadState === "loaded"
      || this.loadState === "loading"
    ) return;
    this.loadState = "loading";
    const tokenAlignment = this.token.attrGet("align");
    const alignment =
      tokenAlignment === "left" || tokenAlignment === "center" || tokenAlignment === "right"
        ? tokenAlignment
        : this.parentAlignment;
    logger.info(`token alignment for image is ${alignment}`);
    const wrapper = new BoxRenderable(
      ctx,
      alignment
        ? {
          width: parentWidth,
          flexDirection: "row",
          justifyContent:
            alignment === "left" ? "flex-start" : alignment === "right" ? "flex-end" : "center",
        }
        : {},
    );
    const spinner = new TextRenderable(ctx, {
      content: `${Image.frames[0]} Loading`,
      id: `${this.id}__spinner`,
    });
    this.spinner = spinner;
    registerImageSpinner(spinner);
    wrapper.add(spinner);
    this.#finishLoad(...[ctx, wrapper, spinner, parentWidth, makeOneRowHigh]);
    return wrapper;
  }
}

if (printToStdout) {
  logbuf.length = 0;
  writeLog = () => { };
} else {
  writeLog = ({ level, line }) => {
    (level === "error" ? console.error : console.log)(line);
  };

  for (const entry of logbuf.splice(0)) {
    writeLog(entry);
  }
}
