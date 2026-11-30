import {
  BoxRenderable,
  CliRenderer,
  InputRenderable,
  InputRenderableEvents,
  SelectRenderable,
  SelectRenderableEvents,
  type SelectOption,
} from "@opentui/core";
import { themes, theme, setTheme } from "./themes.js";
import { modifyConfig } from "./config.js";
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
    height: "100%",
    maxHeight: 40,
    visible: false,
    flexDirection: "column",
    zIndex: 2,
    position: "absolute",
    backgroundColor: theme.background.bottomBar,
    gap: 1,
  });
  const themeSelectorInput = new InputRenderable(ctx, {
    width: "100%",
    visible: true,
  });
  const themeSelectorMenu = new SelectRenderable(ctx, {
    minHeight: 5,
    options: themeOptions,
    showDescription: false,
    focusedBackgroundColor: "transparent",
  });
  themeSelectorBox.add(themeSelectorInput);
  themeSelectorBox.add(themeSelectorMenu);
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
