import {
  BoxRenderable,
  CliRenderer,
  InputRenderable,
  InputRenderableEvents,
  SelectRenderable,
  SelectRenderableEvents,
  TextRenderable,
  type SelectOption,
} from "@opentui/core";
import { themes, theme, setTheme, onThemeChange } from "./themes.js";
import { modifyConfig, finalOpts as args } from "./config.js";
import fuzzysort from "fuzzysort";

export default function createThemeSelector(
  ctx: CliRenderer,
): [BoxRenderable, InputRenderable, SelectRenderable] {
  const themeOptions: SelectOption[] = Object.entries(themes).map(([name, _]) => ({
    name,
    description: "",
  }));
  const snapshot = fuzzysort.snapshot(themeOptions, { key: "name" });

  const themeSelectorBox = new BoxRenderable(ctx, {
    width: "100%",
    maxWidth: 50,
    visible: false,
    flexDirection: "column",
    zIndex: 2,
    position: "absolute",
    backgroundColor: theme.background.bottomBar,
    gap: 1,
    padding: 1,
    justifyContent: "space-between",
    onSizeChange() {
      themeSelectorBox.top = Math.max(
        0,
        Math.floor((parseInt(args.values.height) - themeSelectorBox.height) / 2),
      );
      themeSelectorBox.left = Math.max(
        0,
        Math.floor((parseInt(args.values.width) - themeSelectorBox.width) / 2),
      );
    },
  });
  onThemeChange((theme) => {
    themeSelectorBox.backgroundColor = theme.background.bottomBar;
  });
  const themeSelectorInput = new InputRenderable(ctx, {
    width: "100%",
    visible: true,
    placeholder: "Select theme",
  });
  const themeSelectorMenu = new SelectRenderable(ctx, {
    height: 5,
    options: themeOptions,
    showDescription: false,
    showScrollIndicator: true,
    focusedBackgroundColor: "transparent",
    zIndex: 3,
  });
  const themeSelectorKeys = new TextRenderable(ctx, {
    content: "tab  Switch focus",
    fg: "#666",
    textAlign: "center",
  });
  themeSelectorBox.add(themeSelectorInput);
  themeSelectorBox.add(themeSelectorMenu);
  themeSelectorBox.add(themeSelectorKeys);
  themeSelectorInput.on(InputRenderableEvents.INPUT, (input: string) => {
    themeSelectorMenu.options = fuzzysort
      .go(input, snapshot, { limit: 0 })
      .map((result) => result.obj);
  });
  themeSelectorInput.on(InputRenderableEvents.ENTER, () => {
    themeSelectorMenu.focus();
  });
  themeSelectorMenu.on(SelectRenderableEvents.ITEM_SELECTED, (_, option: SelectOption) => {
    modifyConfig(option.name);
    setTheme(option.name);
    console.log(`Changed theme to ${option.name}`);
  });
  return [themeSelectorBox, themeSelectorInput, themeSelectorMenu];
}
