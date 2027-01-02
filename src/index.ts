const initTime = performance.now();

import { finalOpts as args, modifyConfig } from "./config";

//#region help
if (args.values.help) {
  const options = [
    ["-h, --help", "Print this help message and exit"],
    ["-d, --debug", "Enable debug mode (enables console)"],
    ["-i, --no-render-images", "Disable rendering images"],
    ["-H, --no-render-headings", "Render headings with color instead of huge text"],
    ["-w, --width <width>", "Set the TUI width"],
    ["-y, --height <height>", "Set the TUI height"],
  ];
  const optionWidth = Math.max(...options.map(([option]) => option!.length));
  const helpText = [
    "Usage: remder [options] <file?>",
    ...options.map(([option, description]) => `  ${option!.padEnd(optionWidth + 2)}${description}`),
  ].join("\n");
  console.log(helpText);
  process.exit(0);
}
//#endregion

//#region icon map
const languageToNerdFontIconMap: { [value: string]: string; default: string } = {
  "angular-html": "\ued4b",
  "angular-ts": "\ued4b",
  apache: "\ue72b",
  apex: "\ue8f5",
  apl: "\ue730",
  applescript: "\ue711",
  asm: "\ue6ab",
  astro: "\ue6b3",
  awk: "\ue741",
  ballerina: "\ue75e",
  bat: "\uebc4",
  c: "\ue61e",
  cairo: "\ue773",
  clarity: "\ue78d",
  clojure: "\ue768",
  cmake: "\ue794",
  cobol: "\ue900",
  coffeescript: "\ue751",
  "common-lisp": "\ue6b0",
  cpp: "\ue61d",
  crystal: "\ue7ac",
  csharp: "\ue7b2",
  css: "\ue749",
  csv: "\ueefc",
  d: "\ue7af",
  dart: "\ue798",
  default: "\ueac4",
  desktop: "\uf108",
  diff: "\ue702", // git diffs
  dockerfile: "\ue7b0",
  dotenv: "\ueba3",
  elixir: "\ue62d",
  elm: "\ue7ce",
  "emacs-lisp": "\ue632",
  erb: "\uf33a",
  erlang: "\ue7b1",
  fennel: "\ue6af",
  fish: "\uf1af",
  "git-commit": "\ue702",
  "git-rebase": "\ue702",
  gleam: "\ue914",
  gn: "\ueadd",
  go: "\ueb93",
  graphql: "\ue8f6",
  groovy: "\ue775",
  hack: "\uf1d4",
  handlebars: "\ue7f7",
  haskell: "\ue777",
  haxe: "\ue7fa",
  html: "\ue736",
  hy: "\uebb9",
  ini: "\ueaba",
  java: "\ue738",
  javascript: "\ue781",
  jinja: "\ue66f",
  json: "\ueb0f",
  jsx: "\ue61b",
  julia: "\ue80d",
  just: "\uebf0",
  kotlin: "\ue634",
  latex: "\ue81f",
  less: "\ue758",
  liquid: "\uf1826",
  logo: "\uf0343",
  lua: "\ue826",
  makefile: "\ue673",
  markdown: "\ueb1d",
  matlab: "\ue82a",
  move: "\ueadf",
  nginx: "\ue776",
  nim: "\ueaba",
  nix: "\ue843",
  ocaml: "\ue84e",
  openscad: "\uf34e",
  perl: "\ue769",
  php: "\ue77a",
  polar: "\uf041e",
  postcss: "\ue86a",
  powershell: "\uebc7",
  prisma: "\ue86e",
  prolog: "\ue7a1",
  pug: "\ue938",
  puppet: "\ue631",
  purescript: "\ue630",
  python: "\uec39",
  r: "\uea97",
  racket: "\uebe5",
  rel: "\ueb58",
  ron: "\ueab4",
  ruby: "\ueb48",
  rust: "\ue68b",
  sas: "\ue74b",
  sass: "\ue74b",
  scala: "\ue737",
  scheme: "\ue6b1",
  shell: "\uebc7",
  solidity: "\ue8a6",
  sql: "\ue75b",
  stata: "\ue8b2",
  stylus: "\ue759",
  svelte: "\ue8b7",
  swift: "\ue755",
  templ: "\uebbf",
  terraform: "\ue8bd",
  tex: "\uec5e",
  toml: "\ue6b2",
  turtle: "\uf0cd7",
  twig: "\ue61c",
  "ts-tags": "\ue8ca",
  typescript: "\ue8ca",
  typst: "\uf37f",
  v: "\uea97",
  vala: "\ue8d1",
  vim: "\ue6ae",
  vue: "\ue8dc",
  "vue-html": "\ue8dc",
  "vue-vine": "\ue8dc",
  vyper: "\ue8df",
  wolfram: "\ue956",
  xml: "\ue8ea",
  yaml: "\ue8eb",
  zig: "\ue8ef",
};
//#endregion

//#region --print-to-stdout option
// NOTE: ChatGPT made a prototype of this
if (args.values.printToStdout) {
  const tokensToString = (await import("./tokens-to-string")).default;
  if (!process.stdin.isTTY) {
    const md = await Bun.stdin.text();
    const tokens = await stylize(parseInput(md), "");
    const content = await tokensToString(
      tokens,
      args.values.width,
      args.values.noRenderHeadings,
      languageToNerdFontIconMap,
      args.values.noRenderImages,
    );
    process.stdout.write(Bun.wrapAnsi(content, parseInt(args.values.width), { trim: false }));
    process.exit(0);
  } else {
    const path = args.positionals.at(-1);
    if (!path)
      throw new Error("No path specified; specify a file with the syntax `remder <options> <path>");
    const content = URL.canParse(path) ? await fetchText(path) : await Bun.file(path).text();
    const processedContent = await tokensToString(
      await stylize(parseInput(content), path),
      args.values.width,
      args.values.noRenderHeadings,
      languageToNerdFontIconMap,
      args.values.noRenderImages,
    );
    process.stdout.write(
      Bun.wrapAnsi(processedContent, parseInt(args.values.width), {
        trim: false,
      }),
    );
    process.exit(0);
  }
}
//#endregion

//#region imports
import { flushLogBuffer } from "./stylize";
import {
  createCliRenderer,
  RGBA,
  createTextAttributes,
  StyledText,
  BoxRenderable,
  ScrollBoxRenderable,
  SelectRenderable,
  TextRenderable,
  SelectRenderableEvents,
  type SelectOption,
  InputRenderable,
  InputRenderableEvents,
  parseColor,
  TextAttributes,
} from "@opentui/core";
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui";
import fuzzysort, { type SnapshotKey } from "fuzzysort";
import { stat, glob } from "node:fs/promises";
import { openSync } from "node:fs";
import { makeFigletFont, open } from "./utility-functions";
import {
  renderMarkdown,
  headingsArrayForToc,
  detailsElementsArray,
  resetDocumentState,
} from "./render-markdown";
import parseInput from "./parse-input.js";
import stylize, { linksArray, clearThemeListeners } from "./stylize.js";
import Image from "./image-class.js";
import { themes, theme, setTheme, onThemeChange } from "./themes.js";
import { SelectorMenuRenderable } from "./selector-menu-renderable";
import { feature } from "bun:bundle";
//#endregion

async function fetchText(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

let headingIndexForToc = 0;
let detailsElementsIndex: number | null = null;

//#region handle stdin
/*
 *  NOTE: ChatGPT generated this part of the code, I can not be bothered to deal
 * with a bug in bun that has a PR waiting since June 12 2026
 * (oven-sh/bun#32153) (https://github.com/oven-sh/bun/pull/32153).
 *
 * What this code does is it checks if stdin is a TTY. If stdin is a TTY at the
 * time of checking, the OpenTUI renderer takes the normal stdin as input. But if
 * it isn't a TTY, that means that some input is being piped into the program. in
 * that case, two things can happen:
 * 1. If the OS is Windows, then we import the FFI module to open a new input stream
 *    that bun will consider a TTY
 * 2. If the OS is not Windows, we assume it is a sort of Unix implementation and open
 *    an input stream on /dev/tty/
 *
 * The rest of the comments in this block are from ChatGPT, and I wrote this comment
 * so I don't forget what it does.
 * */

const stdinWasTTY = process.stdin.isTTY;
const { ReadStream } = await import("node:tty");
let terminalInput: NodeJS.ReadStream;
let restoreConsoleInput: (() => void) | undefined;
if (stdinWasTTY) {
  // Ordinary interactive terminal: preserve the existing behavior.
  terminalInput = process.stdin;
} else if (process.platform === "win32" && feature("WINDOWS_CONSOLE")) {
  // Piped stdin remains untouched. Read keyboard input separately.
  const { openWindowsConsoleInput } = await import("./windows-console-input");
  const consoleInput = openWindowsConsoleInput();
  terminalInput = consoleInput.stream;
  restoreConsoleInput = consoleInput.restore;
} else {
  // Unix: the pipe remains stdin, and /dev/tty provides keyboard input.
  terminalInput = new ReadStream(openSync("/dev/tty", "r+"));
}

terminalInput.setRawMode?.(true);
terminalInput.resume();
//#endregion

export const renderer = await createCliRenderer({
  exitOnCtrlC: true,
  width: parseInt(args.values.width),
  height: parseInt(args.values.height),
  stdin: terminalInput,
  consoleOptions: {
    sizePercent: 60,
  },
});

let firstFrameOccured = false;

renderer.on("frame", () => {
  if (firstFrameOccured) return;
  firstFrameOccured = true;
  const startupTime = performance.now() - initTime;
  console.log(`Started in ${startupTime} ms`);
});

const spinnerFrames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
function loadSpinner(parent: ScrollBoxRenderable) {
  let frame = 0;
  const spinner = new TextRenderable(renderer, {
    content: `${spinnerFrames[frame]} Loading...`,
    width: "100%",
  });
  parent.add(spinner);
  const interval = setInterval(() => {
    frame = (frame + 1) % spinnerFrames.length;
    spinner.content = `${spinnerFrames[frame]} Loading...`;
  }, 80);
  return () => {
    clearInterval(interval);
    if (parent.getChildren().includes(spinner)) {
      parent.remove(spinner);
    }
  };
}

flushLogBuffer();

const root = new BoxRenderable(renderer, {
  width: "100%",
  height: "100%",
  flexDirection: "row",
});
renderer.root.add(root);

const homeRenderable = new BoxRenderable(renderer, {
  width: "100%",
  height: "100%",
  flexDirection: "column",
  visible: false,
});
const noFilesFoundText = new TextRenderable(renderer, {
  content: "No files found",
  fg: RGBA.fromHex("#888"),
  visible: false,
  width: "100%",
});
homeRenderable.add(await makeFigletFont("remder", 1, "left", args.values.width, renderer));
homeRenderable.add(new BoxRenderable(renderer, { height: 1 }));
homeRenderable.add(noFilesFoundText);
root.add(homeRenderable);

//#region file menu
const optionsArray: {
  name: string;
  description: string;
  value: string;
}[] = [];
const menu = new SelectRenderable(renderer, {
  options: [],
  width: "100%",
  flexGrow: 1,
  id: "menu",
  focusedBackgroundColor: "transparent",
  selectedBackgroundColor: "transparent",
  selectedTextColor: RGBA.fromHex(theme.foreground.default),
  focusedTextColor: RGBA.fromHex("#aaa"),
  textColor: RGBA.fromHex("#aaa"),
  marginBottom: 1,
});

onThemeChange((theme) => {
  menu.selectedTextColor = theme.foreground.default;
});

// This is a snapshot, and it is assigned to at the end of the async loop that follows this
let fuzzysortSnapshot: SnapshotKey<{ name: string; description: string; value: string }>;
let activeDocumentSelection = 0;
(async () => {
  for await (const file of glob("**/*.md", {})) {
    let birthTime = "";
    try {
      birthTime = new Date((await stat(file)).birthtime).toDateString();
    } catch (err) {
      birthTime = "unknown";
    }
    const option = {
      name: file,
      description: `\tCreated at: ${birthTime}`,
      value: file,
    };
    menu.options.push(option);
    optionsArray.push(option);
    menu.requestRender();
  }
  fuzzysortSnapshot = fuzzysort.snapshot(optionsArray, { key: "value" });
})();
homeRenderable.add(menu);

menu.on(SelectRenderableEvents.ITEM_SELECTED, async (_, opt: SelectOption) => {
  const selection = ++activeDocumentSelection;
  Image.cancelPendingLoads();
  resetDocumentState();
  contentScrollBox.getChildren().forEach((child) => child.destroyRecursively());
  const removeSpinner = loadSpinner(contentScrollBox);
  // loadSpinner returns a function that removes the spinner when called!
  root.add(contentScrollBox);
  homeRenderable.visible = false;
  contentScrollBox.focus();
  root.add(contentScrollBox);
  focusedElement = contentScrollBox;
  pathIndicator.content = new StyledText([
    {
      __isChunk: true,
      text: opt.value,
      attributes: createTextAttributes({ dim: true }),
    },
  ]);
  try {
    const content = await Bun.file(opt.value).text();
    if (selection !== activeDocumentSelection) return;
    const rendered = await stylize(parseInput(content), opt.value);
    linkBrowserBox.options = transformLinksArrayToSelectOption(linksArray);
    if (selection !== activeDocumentSelection) return;
    const renderables = await renderMarkdown(
      rendered,
      renderer,
      languageToNerdFontIconMap,
      args.values.width,
    );
    if (selection !== activeDocumentSelection) {
      renderables.forEach((renderable) => renderable.destroyRecursively());
      return;
    }
    renderables.forEach((renderable) => contentScrollBox.add(renderable));
    if (tocBox) {
      root.remove(tocBox);
      tocMenu.options = headingsArrayForToc.map((heading) => {
        const headingNumber = heading.id.split("-").at(-1)?.padStart(2, "0");
        return {
          name: `${"  ".repeat(heading.level - 1)}${headingNumber} ${heading.text}`,
          description: "",
          value: heading.id,
        };
      });
      root.add(tocBox);
    }
    focusedElement = contentScrollBox;
    homeRenderable.visible = false;
    console.log(`selected option "${opt.name}`);
  } finally {
    removeSpinner();
  }
});
//#endregion

let focusedElement: SelectRenderable | ScrollBoxRenderable | null = null;

const contentScrollBoxOpts = {
  width: "auto" as "auto",
  minWidth: 0,
  height: renderer.height - 1,
  id: "content-scrollbox",
  flexShrink: 1,
  flexGrow: 1,
  padding: 1,
  paddingRight: 3,
  contentOptions: {
    rowGap: 1,
    paddingLeft: 1,
  },
};
const contentScrollBox = new ScrollBoxRenderable(renderer, contentScrollBoxOpts);

const searchBox = new InputRenderable(renderer, {
  flexGrow: 1,
  backgroundColor: parseColor(theme.background.bottomBar),
  textColor: parseColor(theme.foreground.default),
});

onThemeChange((theme) => {
  searchBox.backgroundColor = parseColor(theme.background.bottomBar);
  searchBox.textColor = parseColor(theme.foreground.default);
});

const searchRow = new BoxRenderable(renderer, {
  visible: false,
  position: "absolute",
  bottom: 0,
  left: 0,
  width: "100%",
  backgroundColor: parseColor(theme.background.bottomBar),
  flexDirection: "row",
});

onThemeChange((theme) => {
  searchRow.backgroundColor = theme.background.bottomBar;
});

const precedingSlash = new TextRenderable(renderer, {
  content: "/",
  fg: theme.foreground.default,
});

onThemeChange((theme) => {
  precedingSlash.fg = theme.foreground.default;
});

searchRow.add(precedingSlash);
searchRow.add(searchBox);
root.add(searchRow);

searchBox.on(InputRenderableEvents.INPUT, (val: string) => {
  const results = fuzzysort.go(val, fuzzysortSnapshot, { limit: 0 }).map((result) => result.obj);
  menu.options = results;
  noFilesFoundText.visible = results.length === 0;
});
searchBox.on(InputRenderableEvents.ENTER, (val: string) => {
  searchRow.visible = false;
  bottomBar.visible = true;
  const results = fuzzysort.go(val, fuzzysortSnapshot, { limit: 0 }).map((result) => result.obj);
  menu.options = results;
  menu.focus();
  noFilesFoundText.visible = results.length === 0;
});

const themeOptions: SelectOption[] = Object.entries(themes).map(([name, _]) => ({
  name,
  description: "",
}));
const themeSelector = new SelectorMenuRenderable(renderer, {
  options: themeOptions,
  currentFocusedElement: () => focusedElement!, // I swear to god, if this line somehow fucks up...
  visible: false,
  zIndex: 5,
  placeholder: "Select theme",
  height: "50%",
  aspectRatio: 5 / 2,
  showDescription: false,
  backgroundColor: theme.background.bottomBar,
  onSelect(option) {
    modifyConfig(option.name);
    setTheme(option.name);
    console.log(`Changed theme to ${option.name}`);
  },
});
root.add(themeSelector);

onThemeChange((theme) => {
  themeSelector.backgroundColor = theme.background.bottomBar;
});

const keymap = createDefaultOpenTuiKeymap(renderer);
keymap.registerLayer({
  enabled: () => searchRow.hasFocusedDescendant,
  commands: [
    // Like we did for the theme selector, we put the functionality for closing the search box
    // here because the main layer gets disabled when it is open so that it doesn't interfere with input.
    {
      name: "app.closeSearchBox",
      run() {
        searchRow.visible = false;
        searchBox.value = "";
        focusedElement?.focus();
        bottomBar.visible = true;
      },
    },
  ],
  bindings: [{ key: "escape", cmd: "app.closeSearchBox" }],
});
keymap.registerLayer({
  enabled: () =>
    !themeSelector.hasFocusedDescendant
    && !searchRow.hasFocusedDescendant
    && !linkBrowserBox.visible,
  commands: [
    //#region quit
    {
      name: "app.quit",
      run() {
        renderer.destroy();
        terminalInput.destroy();
        process.exit();
      },
    },
    //#endregion
    //#region down
    {
      name: "app.down",
      run() {
        focusedElement === contentScrollBox ? contentScrollBox.scrollBy(1) : menu.moveDown();
      },
    },
    //#endregion
    //#region up
    {
      name: "app.up",
      run() {
        focusedElement === contentScrollBox ? contentScrollBox.scrollBy(-1) : menu.moveUp();
      },
    },
    //#endregion
    //#region focus previous details
    {
      name: "content.prevDetails",
      run() {
        if (focusedElement !== contentScrollBox || detailsElementsArray.length < 1) return;
        if (detailsElementsIndex === null) detailsElementsIndex = 0;
        detailsElementsIndex =
          (detailsElementsIndex - 1 + detailsElementsArray.length) % detailsElementsArray.length;
        const detailsElement = detailsElementsArray.at(detailsElementsIndex);
        console.log(`pressed previous details. current index is ${detailsElementsIndex}`);
        detailsElement?.focus();
        contentScrollBox.scrollBy(detailsElement?.y ?? 0);
      },
    },
    //#endregion
    //#region focus next details
    {
      name: "content.nextDetails",
      run() {
        if (focusedElement !== contentScrollBox || detailsElementsArray.length < 1) return;
        if (detailsElementsIndex === null) detailsElementsIndex = -1;
        detailsElementsIndex = (detailsElementsIndex + 1) % detailsElementsArray.length;
        const detailsElement = detailsElementsArray.at(detailsElementsIndex);
        console.log(`pressed next details. current index is ${detailsElementsIndex}`);
        detailsElement?.focus();
        contentScrollBox.scrollBy(detailsElement?.y ?? 0);
      },
    },
    //#endregion
    //#region help menu
    {
      name: "app.help",
      run() {
        const helpMenuBox = root.findDescendantById("helpMenu");
        if (helpMenuBox) helpMenuBox.visible = !helpMenuBox.visible;
      },
    },
    //#endregion
    //#region toggle console
    {
      name: "app.console",
      run() {
        if (args.values.debug) renderer.console.toggle();
      },
    },
    //#endregion
    //#region jump to previous heading
    {
      name: "content.prevHeading",
      run() {
        if (headingsArrayForToc.length > 0) {
          headingIndexForToc =
            (headingIndexForToc - 1 + headingsArrayForToc.length) % headingsArrayForToc.length;
          const id = headingsArrayForToc[headingIndexForToc]?.id;
          if (!id) return;
          const heading = root.findDescendantById(id);
          const y = heading?.y;
          if (y === undefined || !heading) return;
          process.nextTick(() => {
            if (contentScrollBox) contentScrollBox.scrollTo(heading.y + contentScrollBox.scrollTop);
          });
          tocMenu.setSelectedIndex(headingIndexForToc);
        }
      },
    },
    //#endregion
    //#region jump to next heading
    {
      name: "content.nextHeading",
      run() {
        if (headingsArrayForToc.length > 0) {
          const id = headingsArrayForToc[headingIndexForToc]?.id;
          if (!id) return;
          const heading = root.findDescendantById(id);
          const y = heading?.y;
          if (y === undefined || !heading) return;
          process.nextTick(() => {
            if (contentScrollBox) contentScrollBox.scrollTo(heading.y + contentScrollBox.scrollTop);
          });
          tocMenu.setSelectedIndex(headingIndexForToc);
          headingIndexForToc = (headingIndexForToc + 1) % headingsArrayForToc.length;
          console.log(
            `next heading / scrolled to ${contentScrollBox ? heading.y + contentScrollBox?.scrollTop : undefined}`,
          );
        }
      },
    },
    //#endregion
    //#region toggle TOC
    {
      name: "app.toc",
      run() {
        if (tocBox) tocBox.visible = !tocBox.visible;
      },
    },
    //#endregion
    //#region jump to top
    {
      name: "content.goToTop",
      run() {
        focusedElement === contentScrollBox
          ? contentScrollBox?.scrollTo(0)
          : menu.setSelectedIndex(0);
      },
    },
    //#endregion
    //#region jump to bottom
    {
      name: "content.goToBottom",
      run() {
        focusedElement === contentScrollBox
          ? contentScrollBox?.scrollTo(contentScrollBox.scrollHeight)
          : menu.setSelectedIndex(menu.options.length - 1);
      },
    },
    //#endregion
    //#region go to file menu
    {
      name: "app.goToFileMenu",
      run() {
        activeDocumentSelection++;
        Image.cancelPendingLoads();

        tocMenu.options = [];
        linksArray.splice(0);
        clearThemeListeners();

        contentScrollBox.getChildren().forEach((child) => child.destroyRecursively());
        root.remove(contentScrollBox);
        homeRenderable.visible = true;
        menu.focus();
        focusedElement = menu;
        searchRow.visible = false;
        bottomBar.visible = true; // Just in case search is open
        pathIndicator.content = new StyledText([{ __isChunk: true, text: "" }]);
      },
    },
    //#endregion
    //#region fuzzy search files
    {
      name: "menu.openSearchBox",
      run() {
        searchRow.visible = true;
        searchBox.focus();
        bottomBar.visible = false;
      },
    },
    //#endregion
    //#region go full page up
    {
      name: "content.goFullPageUp",
      run() {
        if (focusedElement === contentScrollBox) {
          contentScrollBox.scrollBy(Math.floor(-1 * (parseInt(args.values.height) - 1)));
          return;
        }
        if ((focusedElement = menu)) {
          menu.moveUp((parseInt(args.values.height) - 8) / 2); // We use -8 here to account for the logo at the top of the menu
          return;
        }
      },
    },
    //#endregion
    //#region go full page down
    {
      name: "content.goFullPageDown",
      run() {
        if (focusedElement === contentScrollBox) {
          contentScrollBox.scrollBy(Math.floor(parseInt(args.values.height) - 1));
          return;
        }
        if (focusedElement === menu) {
          menu.moveDown((parseInt(args.values.height) - 8) / 2);
          return;
        }
      },
    },
    //#endregion
    //#region go half page up
    {
      name: "content.goHalfPageUp",
      run() {
        if (focusedElement === contentScrollBox) {
          contentScrollBox.scrollBy(Math.floor((-1 * (parseInt(args.values.height) - 1)) / 2));
          return;
        }
        if (focusedElement === menu) {
          menu.moveUp((parseInt(args.values.height) - 8) / 4);
          return;
        }
      },
    },
    //#endregion
    //#region go half page down
    {
      name: "content.goHalfPageDown",
      run() {
        if (focusedElement === contentScrollBox) {
          contentScrollBox.scrollBy(Math.floor((parseInt(args.values.height) - 1) / 2));
          return;
        }
        if (focusedElement === menu) {
          menu.moveDown((parseInt(args.values.height) - 8) / 4);
          return;
        }
      },
    },
    //#endregion
    //#region open theme selector
    {
      name: "app.openThemeSelector",
      run() {
        themeSelector.visible = true;
        themeSelector.focus();
      },
    },
    //#endregion
    //#region open link browser
    {
      name: "app.openLinkBrowser",
      run() {
        linkBrowserBox.visible = true;
        linkBrowserBox.focus();
      },
    },
    //#endregion
  ],
  bindings: [
    { key: "q", cmd: "app.quit" },
    { key: "]d", cmd: "content.nextDetails" },
    { key: "[d", cmd: "content.prevDetails" },
    { key: "down", cmd: "app.down" },
    { key: "j", cmd: "app.down" },
    { key: "up", cmd: "app.up" },
    { key: "k", cmd: "app.up" },
    { key: "?", cmd: "app.help" },
    { key: "shift+c", cmd: "app.console" },
    { key: "shift+k", cmd: "content.prevHeading" },
    { key: "shift+j", cmd: "content.nextHeading" },
    { key: "shift+t", cmd: "app.toc" },
    { key: "t", cmd: "app.openThemeSelector" },
    { key: "l", cmd: "app.openLinkBrowser" },
    { key: "g", cmd: "content.goToTop" },
    { key: "shift+g", cmd: "content.goToBottom" },
    { key: "d", cmd: "content.goHalfPageDown" },
    { key: "u", cmd: "content.goHalfPageUp" },
    { key: "b", cmd: "content.goFullPageUp" },
    { key: "f", cmd: "content.goFullPageDown" },
    { key: "escape", cmd: "app.goToFileMenu" },
    { key: "/", cmd: "menu.openSearchBox" },
  ],
});

if (args.positionals.length > 0) {
  //#region handle supplied file
  const removeSpinner = loadSpinner(contentScrollBox);
  root.add(contentScrollBox);
  const filePath = args.positionals.at(-1);
  let fileContent = "";
  if (URL.canParse(filePath!)) {
    fileContent = await fetchText(filePath!);
  } else {
    try {
      fileContent = await Bun.file(filePath!).text();
    } catch (err) {
      removeSpinner();
      throw new Error(`Encountered an error: ${err}`);
    }
  }
  const tokens = await stylize(parseInput(fileContent), filePath || "");
  const renderables = await renderMarkdown(
    tokens,
    renderer,
    languageToNerdFontIconMap,
    args.values.width,
  );
  renderables.forEach((renderable) => {
    contentScrollBox.add(renderable);
  });
  contentScrollBox.focus();
  focusedElement = contentScrollBox;
  removeSpinner();
  //#endregion
} else if (!stdinWasTTY) {
  //#region handle piped input
  contentScrollBox.focus();
  focusedElement = contentScrollBox;
  root.add(contentScrollBox);
  const removeSpinner = loadSpinner(contentScrollBox);
  try {
    const md = await Bun.stdin.text();
    const tokens = await stylize(parseInput(md), "");
    const renderables = await renderMarkdown(
      tokens,
      renderer,
      languageToNerdFontIconMap,
      args.values.width,
    );
    renderables.forEach((renderable) => contentScrollBox.add(renderable));
  } finally {
    removeSpinner();
  }
  //#endregion
} else {
  menu.focus();
  focusedElement = menu;
  root.add(homeRenderable);
  homeRenderable.visible = true;
}

//#region bottom bar
const bottomBar = new BoxRenderable(renderer, {
  width: "100%",
  height: 1,
  flexDirection: "row",
  position: "absolute",
  bottom: 0,
  left: 0,
  backgroundColor: parseColor(theme.background.bottomBar),
  id: "bottomBar",
});

onThemeChange((theme) => {
  bottomBar.backgroundColor = theme.background.bottomBar;
});

const bottomBarCorner = new BoxRenderable(renderer, {
  paddingLeft: 1,
  paddingRight: 1,
  backgroundColor: parseColor(theme.background.bottomBarLeft),
  columnGap: 1,
});

onThemeChange((theme) => {
  bottomBarCorner.backgroundColor = theme.background.bottomBarLeft;
});

const remderText = new TextRenderable(renderer, {
  content: "remder",
  attributes: createTextAttributes({ bold: true }),
  fg: theme.foreground.bottomBarLeft,
});

onThemeChange((theme) => {
  remderText.fg = theme.foreground.bottomBarLeft;
});

bottomBarCorner.add(remderText);
bottomBar.add(bottomBarCorner);

const pathIndicator = new TextRenderable(renderer, {
  content: args.positionals.at(-1) || "",
  attributes: createTextAttributes({ dim: true }),
  marginLeft: 1,
});
bottomBar.add(pathIndicator);
bottomBar.add(
  new TextRenderable(renderer, {
    content: "? - Help",
    alignSelf: "flex-end",
    marginLeft: "auto",
    marginRight: 1,
  }),
);
root.add(bottomBar);
//#endregion

//#region help menu
const helpSections = [
  {
    title: "Global",
    shortcuts: [
      { key: "q", description: "Quit remder" },
      { key: "?", description: "Toggle help menu" },
      ...(args.values.debug ? [{ key: "C", description: "Toggle debug console" }] : []),
    ],
  },
  {
    title: "File menu",
    shortcuts: [
      { key: "↑ / ↓", description: "Move through files" },
      { key: "j / k", description: "Move through files" },
      { key: "Enter", description: "Open selected file" },
      { key: "/", description: "Search files" },
    ],
  },
  {
    title: "Reading",
    shortcuts: [
      { key: "↑ / ↓", description: "Scroll document" },
      { key: "j / k", description: "Scroll document" },
      { key: "g", description: "Jump to top" },
      { key: "Shift+G", description: "Jump to bottom" },
      { key: "Shift+K", description: "Previous heading" },
      { key: "Shift+J", description: "Next heading" },
      { key: "[d", description: "Previous details element" },
      { key: "]d", description: "Next details element" },
      { key: "Shift+T", description: "Toggle table of contents" },
      { key: "Esc", description: "Return to file menu" },
    ],
  },
];

const helpMenuBox = new BoxRenderable(renderer, {
  position: "absolute",
  width: 50,
  flexDirection: "column",
  gap: 2,
  padding: 2,
  border: true,
  title: "Help",
  titleAlignment: "center",
  titleColor: "white",
  backgroundColor: parseColor(theme.background.bottomBar),
  borderColor: RGBA.fromHex("#444444"),
  id: "helpMenu",
  visible: false,
  zIndex: 5,
  onSizeChange() {
    helpMenuBox.top = Math.max(0, Math.floor((root.height - helpMenuBox.height) / 2));
    helpMenuBox.left = Math.max(0, Math.floor((root.width - helpMenuBox.width) / 2));
  },
});

onThemeChange((theme) => {
  helpMenuBox.backgroundColor = theme.background.bottomBar;
});

for (const section of helpSections) {
  const sectionBox = new BoxRenderable(renderer, {
    width: "100%",
    flexDirection: "column",
    gap: 0,
  });
  const sectionTitleText = new TextRenderable(renderer, {
    content: section.title,
    height: 1,
    attributes: createTextAttributes({ bold: true }),
    fg: theme.foreground.bottomBarLeft,
  });

  onThemeChange((theme) => {
    sectionTitleText.fg = theme.foreground.bottomBarLeft;
  });

  sectionBox.add(sectionTitleText);
  for (const shortcut of section.shortcuts) {
    const row = new BoxRenderable(renderer, {
      width: "100%",
      flexDirection: "row",
      gap: 1,
    });
    const shortcutKeyText = new TextRenderable(renderer, {
      content: shortcut.key,
      width: 12,
      height: 1,
      fg: theme.foreground.default,
    });
    onThemeChange((theme) => {
      shortcutKeyText.fg = theme.foreground.default;
    });
    row.add(shortcutKeyText);
    row.add(
      new TextRenderable(renderer, {
        content: shortcut.description,
        flexGrow: 1,
        height: 1,
        fg: RGBA.fromHex("#d0d0d0"),
      }),
    );
    sectionBox.add(row);
  }
  helpMenuBox.add(sectionBox);
}

root.add(helpMenuBox);

// Center initially and whenever the layout changes
helpMenuBox.top = Math.max(0, Math.floor((root.height - helpMenuBox.height) / 2));
helpMenuBox.left = Math.max(0, Math.floor((root.width - helpMenuBox.width) / 2));
//#endregion

//#region table of contents
const tocMenuChildren = headingsArrayForToc.map((heading) => {
  const headingNumber = heading.id.split("-").at(-1)?.padStart(2, "0");
  return {
    name: `${"  ".repeat(heading.level - 1)}${headingNumber} ${heading.text}`,
    description: "",
    value: heading.id,
  };
});
const tocMenu = new SelectRenderable(renderer, {
  padding: 1,
  width: 40,
  id: "toc-scrollbox",
  selectedTextColor: "white",
  showSelectionIndicator: false,
  options: tocMenuChildren,
  showDescription: false,
  height: "100%",
  marginTop: 1,
});

onThemeChange((theme) => {
  tocMenu.focusedBackgroundColor = theme.background.toc;
  tocMenu.textColor = theme.foreground.toc;
  tocMenu.focusedTextColor = theme.foreground.toc;
});

const tocBox = new BoxRenderable(renderer, {
  visible: false,
  zIndex: 10,
  flexDirection: "column",
  height: "100%",
  width: 40,
  flexShrink: 0,
  title: "Table of Contents",
  border: ["left", "bottom", "right"],
  borderColor: "transparent",
  titleColor: "white",
  titleAlignment: "center",
  marginTop: 1,
});

const tocText = new TextRenderable(renderer, {
  marginBottom: 1,
  textAlign: "center",
  attributes: TextAttributes.BOLD,
  content: "Table of Contents",
});

onThemeChange((theme) => {
  tocText.fg = theme.foreground.default;
});

tocBox.add(tocText);
tocBox.add(tocMenu);
root.add(tocBox);
//#endregion

//#region link browser
const transformLinksArrayToSelectOption: (
  linksArray: {
    link: string;
    text: string;
  }[],
) => SelectOption[] = (linksArray: { link: string; text: string }[]) =>
    linksArray.map((link) => ({ name: link.text, description: link.link, value: link.link }));

const linkBrowserInfoText = new TextRenderable(renderer, {
  textAlign: "center",
});

const setText = (text: string, color: "red" | "white") => {
  linkBrowserInfoText.content = new StyledText([{ __isChunk: true, text }]);
  linkBrowserInfoText.fg = parseColor(color);
};

const linkBrowserBox = new SelectorMenuRenderable(renderer, {
  options: transformLinksArrayToSelectOption(linksArray),
  searchDescription: true,
  currentFocusedElement: () => focusedElement!,
  customRenderable: linkBrowserInfoText,
  placeholder: "Search hyperlink text",
  showDescription: true,
  height: "50%",
  aspectRatio: 5 / 2,
  zIndex: 5,
  visible: false,
  backgroundColor: theme.background.bottomBar,
  async onSelect(option) {
    const openProcess = open(option.value);
    const exitCode = await openProcess.process.exited;
    const command = openProcess.command;

    console.log(exitCode);

    // On success
    if (exitCode === 0) {
      this.visible = false;
      return;
    }

    // Error handling
    setText(
      `${command} failed with exit code ${exitCode} with the following text\n\n${await openProcess.process.stderr.text()}`,
      "red",
    );
    linkBrowserBox.openCustomRenderable();
  },
});

onThemeChange((theme) => {
  linkBrowserBox.backgroundColor = theme.background.bottomBar;
});

root.add(linkBrowserBox);
//#endregion

//#region sync TOC and scroll box
// When you scroll, this is the code that updates the TOC with the heading
let lastScrollTop = contentScrollBox?.scrollTop;
renderer.on("frame", () => {
  if (!contentScrollBox) return;
  // Start visible images plus one viewport of prefetch. Run this before the
  // scroll-position early return so newly opened <details> are also detected.
  const viewTop = contentScrollBox.screenY;
  const viewBottom = viewTop + contentScrollBox.viewport.height;
  Image.loadNearViewport(viewTop, viewBottom, contentScrollBox.viewport.height);

  const scrollTop = contentScrollBox.scrollTop;
  if (scrollTop === lastScrollTop) return;
  syncToC();
  lastScrollTop = scrollTop;
});
function syncToC() {
  if (headingsArrayForToc.length === 0 || !contentScrollBox) return;
  if (
    contentScrollBox.scrollTop
    >= Math.max(0, contentScrollBox.scrollHeight - contentScrollBox.viewport.height)
  ) {
    const lastIndex = headingsArrayForToc.length - 1;
    if (tocMenu.getSelectedIndex() !== lastIndex) {
      tocMenu.setSelectedIndex(lastIndex);
    }
    return;
  }
  // binary search!
  let low = 0;
  let high = headingsArrayForToc.length - 1;
  let activeIndex = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const y = headingsArrayForToc[mid]?.renderable.screenY;
    if (y === undefined) return;
    if (y <= contentScrollBox.screenY) {
      activeIndex = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (tocMenu.getSelectedIndex() !== activeIndex) {
    tocMenu.setSelectedIndex(activeIndex);
  }
}
//#endregion
