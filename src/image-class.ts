import { Resvg } from "@resvg/resvg-js";
import { randomUUID } from "crypto";
import { join, dirname, isAbsolute } from "path";
import type { Token } from "markdown-it";
import {
  BoxRenderable,
  ImageRenderable,
  TextRenderable,
  StyledText,
  Renderable,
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
  private pendingWrapper?: BoxRenderable;
  private startPendingLoad?: () => void;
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
  private loadState: "not loaded" | "pending" | "loading" | "loaded";
  public static frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  public static frame = 0;

  public static cancelPendingLoads() {
    Image.documentGeneration++;
    for (const image of Image.pendingLoads) image.cancel();
  }

  /**
   * Start images in and just beyond the visible scroll area. Keeping this
   * check in the renderer's frame handler also catches images revealed by
   * opening a <details> block, even if the scroll position did not change.
   */
  public static loadNearViewport(viewTop: number, viewBottom: number, prefetchRows: number) {
    for (const image of Image.pendingLoads) {
      image.startIfNearViewport(viewTop, viewBottom, prefetchRows);
    }
  }

  private startIfNearViewport(viewTop: number, viewBottom: number, prefetchRows: number) {
    const wrapper = this.pendingWrapper;
    if (this.loadState !== "pending" || !wrapper) return;

    // Don't load descendants of hidden containers, such as closed <details>.
    let ancestor: Renderable | null = wrapper;
    while (ancestor) {
      if (!ancestor.visible) return;
      ancestor = ancestor.parent;
    }

    const imageTop = wrapper.screenY;
    const imageBottom = imageTop + Math.max(1, wrapper.height);
    const prefetchTop = viewTop - prefetchRows;
    const prefetchBottom = viewBottom + prefetchRows;
    if (imageBottom < prefetchTop || imageTop > prefetchBottom) return;

    this.startPendingLoad?.();
  }

  private cancel() {
    this.cancelled = true;
    this.abortController.abort();
    if (this.spinner) unregisterImageSpinner(this.spinner);
    this.pendingWrapper = undefined;
    this.startPendingLoad = undefined;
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
            const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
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
    parentHeight?: number,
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
    // Percentage image heights use the available viewport height as their
    // basis. Pass the same cell count used by the pending placeholder so the
    // image does not jump between unrelated percentage calculations.
    const parentHeightCells = parentHeight ?? (ctx ? Math.max(1, ctx.height - 2) : terminalHeight);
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
      } else if (unit === "%" && parentHeightCells) {
        tempHeight = (integerHeight / 100) * parentHeightCells * rowHeight;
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
    parentHeight: number,
  ) {
    const tempBuf = await this.imageBuffer;
    if (this.cancelled) return;
    if (tempBuf === undefined) {
      this.loadState = "loaded";
      Image.pendingLoads.delete(this);
      this.pendingWrapper = undefined;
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
      await this.getImageSize(tempBuf, parentWidth, makeOneRowHigh, ctx, parentHeight);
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
        : imageType?.match(/jpg|webp|heic|avif/)
          ? await new Bun.Image(tempBuf).resize(width).png().bytes()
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
        this.pendingWrapper = undefined;
        unregisterImageSpinner(spinner);
        spinner.visible = false;
        wrapper.remove(spinner);
        this.loadState = "loaded";
      },
      onError: (err) => {
        Image.pendingLoads.delete(this);
        this.pendingWrapper = undefined;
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
    // Replace the placeholder's reserved height with the measured image size.
    wrapper.height = Math.ceil(height / rowHeight);
    wrapper.add(imageRenderable);
    return;
  }

  /**
   * Reserve the declared image height while the image is deferred. If the
   * document omits a usable height, keep a one-row placeholder; loading the
   * image may then reflow the document once its intrinsic size is known.
   */
  private getDeclaredPlaceholderHeight(ctx: RenderContext, parentHeight: number) {
    const passedHeight = this.token.attrGet("height");
    if (!passedHeight) return 1;

    const parsedHeight = String(passedHeight).match(/(?<num>\d+)(?<unit>\D+)?/);
    const value = Number.parseInt(parsedHeight?.groups?.num || "1", 10);
    const unit = parsedHeight?.groups?.unit;
    if (unit === "%") {
      return Math.max(1, Math.ceil((value / 100) * parentHeight));
    }

    const convertUnits = (unit: string | undefined) => {
      if (unit === "pt") {
        return (value * 4) / 3;
      } else if (unit === "pc") {
        return value * 16;
      } else {
        return value;
      }
    };
    const pixelHeight = convertUnits(unit);
    const terminalRows = Math.max(1, ctx.height);
    const terminalPixelHeight = ctx.resolution?.height || 1080;
    const rowHeight = terminalPixelHeight / terminalRows;
    return Number.isFinite(pixelHeight) && pixelHeight > 0
      ? Math.max(1, Math.ceil(pixelHeight / rowHeight))
      : 1;
  }

  load(ctx: RenderContext, parentWidth: number, makeOneRowHigh: boolean) {
    if (
      this.cancelled
      || this.documentGeneration !== Image.documentGeneration
      || this.loadState !== "not loaded"
    )
      return;
    this.loadState = "pending";
    const parentHeight = Math.max(1, ctx.height - 2);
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
    wrapper.height = this.getDeclaredPlaceholderHeight(ctx, parentHeight);
    const spinner = new TextRenderable(ctx, {
      content: "Image pending",
      id: `${this.id}__spinner`,
    });
    this.spinner = spinner;
    wrapper.add(spinner);
    this.pendingWrapper = wrapper;
    Image.pendingLoads.add(this);
    this.startPendingLoad = () => {
      if (this.cancelled || this.loadState !== "pending") return;
      this.loadState = "loading";
      this.startPendingLoad = undefined;
      spinner.content = `${Image.frames[Image.frame]} Loading`;
      registerImageSpinner(spinner);
      void this.#finishLoad(ctx, wrapper, spinner, parentWidth, makeOneRowHigh, parentHeight);
    };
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
