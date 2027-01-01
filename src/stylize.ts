import Chalk from "chalk";
import * as Shiki from "shiki";
import { createBundledHighlighter } from "@shikijs/core";
import type { Token } from "markdown-it";
import { createTextAttributes, parseColor, StyledText, type TextChunk } from "@opentui/core";
import { Logger } from "tslog";
import Image from "./image-class";
import { theme, onThemeChange } from "./themes.js";

type BufferedLog = {
  level: "log" | "error";
  line: string;
};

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

export function flushLogBuffer() {
  // Set this first so logs emitted later go directly to OpenTUI.
  writeLog = ({ level, line }) => {
    (level === "error" ? console.error : console.log)(line);
  };

  for (const entry of logbuf.splice(0)) {
    writeLog(entry);
  }
}

const themeListeners: Set<() => void> = new Set([]);

// Avoid Shiki's default Oniguruma WASM engine, whose retained memory grows to
// tens of megabytes after the first code block. The bundled language loaders
// remain lazy: a grammar is loaded only when a document uses it.
const createHighlighter = createBundledHighlighter({
  langs: Shiki.bundledLanguages,
  themes: Shiki.bundledThemes,
  engine: Shiki.createJavaScriptRegexEngine,
});
let highlighterPromise: ReturnType<typeof createHighlighter> | undefined;

async function highlightCode(code: string, lang: Shiki.BundledLanguage) {
  const highlighter = await (highlighterPromise ??= createHighlighter({
    langs: [],
    themes: ["github-dark"],
  }));
  await highlighter.loadLanguage(lang);
  return highlighter.codeToTokens(code, { lang, theme: "github-dark" });
}

// The theme listeners set contain functions to clear/delete themselves.
// This function goes through each item and calls them in order to delete
// themselves and clean up after closing a document.
export function clearThemeListeners() {
  for (const listener of themeListeners) {
    listener();
  }
}

type InlineStyle = keyof typeof inline;
type StateEntry = string | InlineStyle;
type Handler = (
  token: Token[],
  filePath: string,
  level?: number,
  parentAlignment?: Alignment,
) => Promise<ProcessedToken[] | void | HeadingObject>;

type Handlers = Record<string, Handler>;

export type HeadingObject = {
  text: string;
  links: StyledText;
  level: number;
};

type ProcessedTokenTypes =
  | "paragraph"
  | "table"
  | "table-cell"
  | "image"
  | "text"
  | "alert"
  | "thematic-break"
  | "codeBlock"
  | "heading"
  | "bullet_list"
  | "ordered_list"
  | "details"
  | "summary"
  | "content"
  | "list_item"
  | "blockquote"
  | "div"
  | "pre"
  | "";

//#region token definitions
interface BaseProcessedToken {
  type: ProcessedTokenTypes;
  properties: {
    [type: string]: any;
  };
}

interface TableCellToken extends BaseProcessedToken {
  type: "table-cell";
  content: ProcessedToken[];
  properties: { textAlign: "flex-start" | "center" | "flex-end" };
}

interface TableToken extends BaseProcessedToken {
  type: "table";
  content: TableCellToken[][];
}

interface ImageToken extends BaseProcessedToken {
  type: "image";
  content: Image;
}

interface TextToken extends BaseProcessedToken {
  type: "text";
  content: StyledText;
}

interface ParagraphToken extends BaseProcessedToken {
  type: "paragraph";
  content: (TextToken | ImageToken)[];
}

interface AlertToken extends BaseProcessedToken {
  type: "alert";
  content: ProcessedToken[];
  properties: {
    alertType: string;
  };
}

interface ThematicBreakToken extends BaseProcessedToken {
  type: "thematic-break";
  content: "";
}

interface CodeBlockToken extends BaseProcessedToken {
  type: "codeBlock";
  content: {
    code: string;
    language: string;
  };
}

interface HeadingToken extends BaseProcessedToken {
  type: "heading";
  content: HeadingObject;
}

interface BulletListToken extends BaseProcessedToken {
  type: "bullet_list";
  content: ProcessedToken[];
}

interface OrderedListToken extends BaseProcessedToken {
  type: "ordered_list";
  content: ProcessedToken[];
}

interface ListItemToken extends BaseProcessedToken {
  type: "list_item";
  content: ProcessedToken[];
}

interface EmptyToken extends BaseProcessedToken {
  type: "";
  content: "";
}

interface DetailsSummaryToken extends BaseProcessedToken {
  type: "summary";
  content: ProcessedToken[];
}

interface DetailsContentToken extends BaseProcessedToken {
  type: "content";
  content: ProcessedToken[];
}

interface DetailsToken extends BaseProcessedToken {
  type: "details";
  content: (DetailsSummaryToken | DetailsContentToken)[];
}

interface BlockquoteToken extends BaseProcessedToken {
  type: "blockquote";
  content: ProcessedToken[];
}

interface DivToken extends BaseProcessedToken {
  type: "div";
  content: ProcessedToken[];
}

interface PreToken extends BaseProcessedToken {
  type: "pre";
  content: TextToken[];
}
//#endregion

export type ProcessedToken =
  | EmptyToken
  | ImageToken
  | TextToken
  | ParagraphToken
  | TableToken
  | TableCellToken
  | AlertToken
  | CodeBlockToken
  | BulletListToken
  | OrderedListToken
  | HeadingToken
  | DetailsToken
  | DetailsSummaryToken
  | DetailsContentToken
  | ListItemToken
  | BlockquoteToken
  | DivToken
  | PreToken
  | ThematicBreakToken;

const enum FontStyle {
  Italic = 1,
  Bold = 2,
  Underline = 4,
  Strikethrough = 8,
}

type Alignment = "left" | "center" | "right";

function getAlignment(token: Token, parentAlignment?: Alignment): Alignment | undefined {
  const align = token.attrGet("align");
  if (align === "left" || align === "center" || align === "right") {
    return align;
  }
  return parentAlignment;
}

let state: StateEntry[] = []; // global var

// This holds all the links in the document for the link picker
export const linksArray: { text: string; link: string }[] = [];

export async function image(token: Token, filePath: string, parentAlignment?: Alignment) {
  // The token here should be the image token inside an inline token
  logger.info(`Creating image: ${token.attrGet("src")} | alignment: ${parentAlignment}`);
  if (token.type !== "image")
    throw new Error(`Wrong token type: expected image but got ${token.type} `);
  const path = token.attrGet("src");
  if (typeof path !== "string") throw new Error("Something went wrong, this shouldn't happen!");
  const alt =
    (token.attrGet("alt") as string) || token.children?.[0]?.content || "No alt text provided";
  return new Image(String(path), filePath, alt, token, parentAlignment);
}

const inline: Record<string, (text: string) => string> = {
  strong: (text: string) => Chalk.bold(text),
  em: (text: string) => Chalk.italic(text),
  s: (text: string) => Chalk.strikethrough(text),
  del: (text: string) => Chalk.strikethrough(text),
  code: (text: string) => Chalk.bgGray(text),
  ins: (text: string) => Chalk.underline(text),
  kbd: (text: string) => Chalk.bgBlack(text),
  mark: (text: string) => Chalk.bgYellow(text),
  plain: (text: string) => text,
  text: (text: string) => text,
};

async function renderInline(token: Token, filePath?: string, parentAlignment?: Alignment) {
  const textAlignment = parentAlignment
    ? {
      left: "flex-start",
      center: "center",
      right: "flex-end",
    }[parentAlignment]
    : undefined;
  const styled: ProcessedToken[] = [];
  const tempChunks: TextChunk[] = [];
  if (token.type === "inline") {
    state.push("inline");
    const children = token.children;
    if (!children) throw new Error(`Something went wrong. This shouldn't happen.`);
    const styleAliases: Record<string, string> = {
      strong: "bold",
      em: "italic",
      s: "strikethrough",
      del: "strikethrough",
      ins: "underline",
      u: "underline",
      code: "code",
    };
    const getStyles = () =>
      state
        .slice(state.indexOf("inline") + 1)
        .map((style) => styleAliases[style] ?? style)
        .filter((style) => style !== "br");
    const pushText = (content: string) => {
      if (content === "") return;
      const attrs = createTextAttributes(
        Object.fromEntries(getStyles().map((style) => [style, true])),
      );
      const chunk: TextChunk = {
        __isChunk: true,
        text: content,
        attributes: attrs,
        fg: parseColor(theme.foreground.default),
      };
      tempChunks.push(chunk);
      const changeChunkFg = onThemeChange((theme) => {
        chunk.fg = parseColor(theme.foreground.default);
      });
      themeListeners.add(changeChunkFg);
    };
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child) throw new Error(`Something went wrong. This shouldn't happen.`);
      const type = child.type;
      if (type === "link_open") {
        //#region links
        state.push("link");
        const linkUrl = (child.attrGet("href") as string) ?? "";
        i++;
        const linkTextToken = children[i];
        if (!linkTextToken) throw new Error(`Something went wrong. This shouldn't happen.`);
        const linkTokenChunk: TextChunk = {
          __isChunk: true,
          text: linkTextToken.content,
          fg: parseColor(theme.foreground.link),
          bg: parseColor(theme.background.link),
          link: { url: linkUrl },
          attributes: createTextAttributes({ underline: true }),
        };
        tempChunks.push(linkTokenChunk);
        linksArray.push({ text: linkTextToken.content, link: linkUrl });
        const changeLinkTokenChunkFg = onThemeChange((theme) => {
          linkTokenChunk.fg = parseColor(theme.foreground.link);
          linkTokenChunk.bg = parseColor(theme.background.link);
        });
        themeListeners.add(changeLinkTokenChunkFg);
        //#endregion
      } else if (type === "abbr_open") {
        //#region abbreviations
        state.push("abbreviation");
        const abbreviation = String(child.attrGet("title"));
        i++;
        const abbrTextToken = children[i];
        if (!abbrTextToken) throw new Error(`Something went wrong. This shouldn't happen.`);
        const abbreviatedText = abbrTextToken.content ?? "";
        pushText(
          abbreviation && abbreviation.length > 0
            ? `${abbreviatedText} (${abbreviation})`
            : abbreviatedText,
        );
        //#endregion
      } else if (type === "br_open") {
        pushText("\n");
      } else if (/_open$/.test(type)) {
        state.push(type.slice(0, -5));
      } else if (/_close$/.test(type)) {
        state.pop();
      } else if (type === "image") {
        if (tempChunks.length > 0) {
          styled.push({
            type: "text",
            content: new StyledText([...tempChunks]),
            properties: textAlignment ? { textAlign: textAlignment } : {},
          } as ProcessedToken);
        }
        tempChunks.splice(0);
        styled.push({
          type: "image",
          content: await image(child, filePath || "", parentAlignment),
          properties: {},
        });
        tempChunks.splice(0);
      } else if (type === "softbreak") {
        if (tempChunks.at(-1)) tempChunks.at(-1)!.text += " ";
      } else if (type === "hardbreak") {
        if (tempChunks.at(-1)) tempChunks.at(-1)!.text += "\n\n";
      } else if (type === "code_inline") {
        const codeChunk: TextChunk = {
          __isChunk: true,
          text: ` ${child.content} `,
          fg: parseColor(theme.foreground.inlineCode),
          bg: parseColor(theme.background.inlineCode),
        };
        tempChunks.push(codeChunk);
        const changeInlineCodeColors = onThemeChange((theme) => {
          codeChunk.fg = parseColor(theme.foreground.inlineCode);
          codeChunk.bg = parseColor(theme.background.inlineCode);
        });
        themeListeners.add(changeInlineCodeColors);
      } else if (type === "emoji") {
        pushText(child.content);
      } else if (type === "text") {
        pushText(child.content);
      } else {
        handleTokens.default!([child], filePath || "");
      }
    }
    state.pop();
  }
  if (tempChunks.length > 0) {
    styled.push({
      type: "text",
      // This uses the spread operator to create a shallow clone because flushing this array makes content = []
      content: new StyledText([...tempChunks]),
      properties: textAlignment ? { textAlign: textAlignment } : {},
    });
  }
  tempChunks.splice(0);
  return styled;
}

function heading(token: Token, level = 1) {
  if (token?.type !== "inline")
    throw new Error(`Wrong token type: expected type inline but got ${token?.type} `);
  const links: { text: string; url: string }[] = [];
  let index = 0;
  let text = "";
  const children: Token[] | null = token.children;
  if (!children) throw new Error("Something went wrong, this shouldn't happen.");
  while (index < children.length) {
    const child = children[index];
    if (!child) throw new Error("Something went wrong, this shouldn't happen.");
    if (child.type === "link_open") {
      const linkUrl = String(child.attrGet("href")) ?? "";
      index++;
      const linkTextToken = children[index];
      if (!linkTextToken)
        throw new Error(Chalk.red.bold(`Something went wrong. This shouldn't happen.`));
      const linkText = linkTextToken.content;
      links.push({ text: linkText, url: linkUrl });
    } else {
      text += child.content;
    }
    index++;
  }
  const obj: HeadingObject = {
    links: new StyledText(
      links.flatMap((link): TextChunk[] => [
        { __isChunk: true, text: `${link.text}: ` },
        { __isChunk: true, text: link.text, link: { url: link.url } },
        { __isChunk: true, text: "\n" },
      ]),
    ),
    text: text,
    level: level,
  };
  return obj;
}

export async function codeBlock(token: Token) {
  if (!token.type.match(/fence|code_block/))
    throw new Error("WRONG TOKEN HOW IS THIS DEV SO STUPID");
  if (
    Object.keys(Shiki.bundledLanguages).includes(token.info)
    || Object.keys(Shiki.bundledLanguagesAlias).includes(token.info)
  ) {
    let shikiTokens;
    try {
      shikiTokens = await highlightCode(token.content, token.info as Shiki.BundledLanguage);
    } catch {
      // Some bundled grammars use Oniguruma patterns the JS regex engine
      // cannot translate. Keep the document readable by showing those blocks
      // as plain text rather than failing the entire document render.
      return {
        code: token.content,
        language: token.info || "plain",
      };
    }
    const stylizedCodeArr = [];
    for (let line of shikiTokens.tokens) {
      let styledTokens = [];
      for (let shikiToken of line) {
        const color: any = shikiToken.color || "#ffffff";
        let temp = Chalk.hex(color)(shikiToken.content);
        if (color & FontStyle.Bold) temp = Chalk.bold(temp);
        if (color & FontStyle.Italic) temp = Chalk.italic(temp);
        if (color & FontStyle.Underline) temp = Chalk.underline(temp);
        if (color & FontStyle.Strikethrough) temp = Chalk.strikethrough(temp);
        styledTokens.push(temp);
      }
      stylizedCodeArr.push(styledTokens.join(""));
    }
    const code = {
      code: stylizedCodeArr.join("\n"),
      language: shikiTokens.grammarState?.lang ?? "plain",
    };
    return code;
  } else {
    return {
      code: token.content,
      language: token.info !== "" ? token.info : "plain",
    };
  }
}

export async function table(tokens: Token[], filePath: string) {
  const tableRows: any[] = [];
  const currentRow: any[] = [];
  let currentAlign = "";
  // State & Parsing Handlers
  const handlers: Record<string, (t: Token, filePath: string) => void | Promise<void>> = {
    thead_open: (): void => {
      state.push("thead");
    },
    tbody_open: (): void => {
      state.push("tbody");
    },
    thead_close: (): void => {
      state.pop();
    },
    tbody_close: (): void => {
      state.pop();
    },
    tr_open: (): void => {
      state.push("tr");
    },
    tr_close: (): void => {
      if (currentRow) tableRows.push(currentRow.splice(0));
    },
    th_open: (token: Token): void => {
      const alignMatch = String(token.attrGet("style"))?.match(/text-align:\s*(\w+)/);
      currentAlign =
        alignMatch?.[1] === "left"
          ? "flex-start"
          : alignMatch?.[1] === "right"
            ? "flex-end"
            : (alignMatch?.[1] ?? "center");
    },
    td_open: (token: Token): void => {
      const alignMatch = String(token.attrGet("style"))?.match(/text-align:\s*(\w+)/);
      currentAlign =
        alignMatch?.[1] === "left"
          ? "flex-start"
          : alignMatch?.[1] === "right"
            ? "flex-end"
            : (alignMatch?.[1] ?? "flex-start");
    },
    inline: async (token: Token, filePath: string): Promise<void> => {
      const align =
        currentAlign === "flex-start" ? "left" : currentAlign === "flex-end" ? "right" : "center";
      currentRow.push({
        type: "table-cell",
        content: await renderInline(token, filePath, align),
        properties: { textAlign: align },
      } as ProcessedToken);
    },
  };

  // Execution Loop
  for (const token of tokens) {
    const type = token.type;
    const handle = handlers[type];
    if (handle) await handle(token, filePath);
  }

  return tableRows;
}

async function alerts(tokens: Token[], filePath: string): Promise<AlertToken> {
  const children = tokens.slice(1, -2);
  const stylizedChildren = await stylize(children, filePath);
  return {
    type: "alert",
    content: stylizedChildren,
    properties: {
      alertType: (tokens[0]?.meta?.type as string) || "",
    },
  };
}

async function details(
  tokens: Token[],
  filePath: string,
  parentAlignment?: Alignment,
): Promise<ProcessedToken[]> {
  const tokenStack = [];
  const summaryOpenTokenIndex = tokens.findIndex((token) => token.type === "summary_open");
  const summaryCloseTokenIndex = tokens.findIndex((token) => token.type === "summary_close");
  if (summaryOpenTokenIndex !== -1 && summaryCloseTokenIndex !== -1) {
    if (!tokens[1]) throw new Error("How did this happen?");
    tokenStack.push({
      type: "summary",
      content: await stylize(
        tokens.slice(summaryOpenTokenIndex + 1, summaryCloseTokenIndex),
        filePath,
        parentAlignment,
      ),
      properties: {},
    } satisfies DetailsSummaryToken);
    tokenStack.push({
      type: "content",
      content: await stylize(tokens.slice(summaryCloseTokenIndex + 1), filePath, parentAlignment),
      properties: {},
    } satisfies DetailsContentToken);
  } else {
    tokenStack.push({
      type: "summary",
      content: [
        {
          type: "text",
          content: new StyledText([{ __isChunk: true, text: "Details" }]),
          properties: {},
        },
      ],
      properties: {},
    } satisfies DetailsSummaryToken);
    tokenStack.push({
      type: "content",
      content: await stylize(tokens, filePath, parentAlignment),
      properties: {},
    } satisfies DetailsContentToken);
  }
  return tokenStack;
}

const handleTokens: Handlers = {
  default: async (tokens: Token[]) => {
    tokens.forEach((token) => {
      if (token.tag !== "") {
        if (token.type.match(/_open/)) {
          accumulatedTokenContentString += `<${token.tag}>`;
        } else if (token.type.match(/_close/)) {
          accumulatedTokenContentString += `</${token.tag}>`;
        }
      } else if (token.content.length > 0) {
        accumulatedTokenContentString += token.content;
      }
    });
    return;
  },
  paragraph: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await renderInline(tokens[0]!, filePath, parentAlignment), // it's always just one inline token
  table: async (tokens: Token[], filePath: string, _level) => await table(tokens, filePath),
  heading: async (tokens: Token[], _, level?: number | 1) => heading(tokens[0]!, level),
  div: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await stylize(tokens, filePath, parentAlignment),
  blockquote: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await stylize(tokens, filePath, parentAlignment),
  bullet_list: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await stylize(tokens, filePath, parentAlignment),
  ordered_list: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await stylize(tokens, filePath, parentAlignment),
  list_item: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await stylize(tokens, filePath, parentAlignment),
  ruby: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await stylize(tokens, filePath, parentAlignment),
  // These functions recurse because they're container blocks
  details: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await details(tokens, filePath, parentAlignment),
  rp: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await renderInline(tokens[0]!, filePath, parentAlignment),
  rt: async (tokens: Token[], filePath: string, _level, parentAlignment?: Alignment) =>
    await renderInline(tokens[0]!, filePath, parentAlignment),
  pre: async (tokens: Token[]) => {
    let builtString = "";
    for (const token of tokens) {
      if (token.content.length > 0) {
        builtString += token.content;
      }
      if (token.children) {
        for (const child of token.children) {
          if (child.content.length > 0) {
            builtString += child.content;
          }
        }
      }
    }
    return [
      {
        type: "text",
        content: new StyledText([{ __isChunk: true, text: builtString }]),
        properties: {},
      },
    ];
  }, // Strange? Well I couldn't bother making a separate function
};

let accumulatedTokenContentString = "";

// NOTE: ChatGPT generated this, and I can not be bothered to do this myself
function removeWhitespaceTokens<T extends ProcessedToken>(tokens: T[]): T[] {
  return tokens
    .map((token) => {
      switch (token.type) {
        case "table": {
          return {
            ...token,
            content: token.content.map((row) =>
              row
                .map((cell) => {
                  const removedWhitespaceTokens = removeWhitespaceTokens(cell.content);
                  if (removedWhitespaceTokens.length === 0) return;
                  return {
                    ...cell,
                    content: removedWhitespaceTokens,
                  };
                })
                .filter((cell) => cell?.type === "table-cell"),
            ),
          };
        }
        case "bullet_list":
        case "ordered_list":
        case "list_item":
        case "alert":
        case "paragraph":
          return {
            ...token,
            content: removeWhitespaceTokens(token.content),
          };
        case "text":
          token.content.chunks = token.content.chunks.filter(
            (chunk) => chunk.text.trim().length > 0,
          );
          return token;
        default:
          return token;
      }
    })
    .filter((token) => {
      if (token.type === "text") {
        return token.content.chunks.length > 0;
      }
      if (Array.isArray(token.content)) {
        return token.content.length > 0;
      }
      return true;
    });
}

export default async function stylize(
  input: Token[],
  filePath: string,
  parentAlignment?: Alignment,
): Promise<ProcessedToken[]> {
  const output = [];
  let index = 0;

  while (index < input.length) {
    let push: {
      type: ProcessedTokenTypes;
      content: ProcessedToken["content"];
      properties: { [type: string]: string };
    } = {
      type: "" as ProcessedTokenTypes,
      content: "",
      properties: {},
    };
    let token = input[index];
    if (!token) throw new Error(`Token at ${index} is not defined!!!`);

    // give attrs
    if (token.attrs) {
      for (let [key, value] of token.attrs) {
        push.properties[key] = String(value);
      }
    }

    const alignment = getAlignment(token, parentAlignment);
    if (token.type === "alert_open") {
      const accumulatedTokens = [];
      while (input[index]?.type !== "alert_close") {
        accumulatedTokens.push(input[index]);
        index++;
      }
      accumulatedTokens.push(input[index]); // Should push a token with type "alert_close"
      const processedAlertToken = await alerts(accumulatedTokens as Token[], filePath);
      push = processedAlertToken;
    } else if (token.type.match(/_open/)) {
      const accumulatedTokens: Token[] = [];
      index++;
      const tokenType = token.type.replace("_open", "") as ProcessedTokenTypes;
      if (!input[index]) {
        throw new Error(
          `Token at index ${index} is undefined. The length of the input array is ${input.length} `,
        );
      }
      while (input[index] && input[index]!.level !== token.level) {
        accumulatedTokens.push(input[index]!);
        index++;
      }
      const handler: Handler | undefined = handleTokens[tokenType];
      state.push(tokenType);
      if (handler) {
        push.type = tokenType;
        if (tokenType === "heading") {
          push.content = (await handler(
            accumulatedTokens,
            filePath,
            parseInt(token.tag.split("")[1]!),
            alignment,
          )) as HeadingObject;
        } else {
          push.content = (await handler(
            accumulatedTokens,
            filePath,
            undefined,
            alignment,
          )) as ProcessedToken[];
        }
        if (accumulatedTokenContentString.length > 0) {
          const unknownTagString: ProcessedToken = {
            type: "paragraph",
            content: [
              {
                type: "text",
                content: new StyledText([{ __isChunk: true, text: accumulatedTokenContentString }]),
                properties: {},
              },
            ],
            properties: {},
          };
          output.push(unknownTagString);
          accumulatedTokenContentString = "";
        }
      } else if (accumulatedTokens.length > 0) {
        await handleTokens.default!(accumulatedTokens, filePath);
      }
      state.pop();
    } else if (token.type === "fence" || token.type === "code_block") {
      state.push("fence");
      push.type = "codeBlock";
      push.content = await codeBlock(token);
      state.pop(); // pops off "fence"
    } else if (token.type === "hr") {
      state.push("thematic-break");
      push.type = "thematic-break";
      push.content = "";
      state.pop();
    } else if (token.type === "inline") {
      push.type = "paragraph";
      push.content = await renderInline(token, filePath, alignment);
    } else {
      throw new Error(
        "Token type was not recognized: you might need to add handling for it in /src/stylize.js in the default `stylize()` function\n"
        + Chalk.dim(`PS: the token type was ${token.type}. Its index is ${index} `),
      );
    }

    // Push the `push` object to the output array
    output.push(push as ProcessedToken);
    index++;
  }

  // state = [];
  return removeWhitespaceTokens(output);
}
