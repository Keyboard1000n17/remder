import {
  Renderable,
  type RenderableOptions,
  BoxRenderable,
  type ColorInput,
  InputRenderable,
  InputRenderableEvents,
  SelectRenderable,
  SelectRenderableEvents,
  TextRenderable,
  type SelectOption,
  type RenderContext,
  KeyEvent,
  OptimizedBuffer,
  PasteEvent,
  MouseEvent,
  StyledText,
} from "@opentui/core";
import { createDefaultOpenTuiKeymap } from "@opentui/keymap/opentui";
import fuzzysort, { type SnapshotKeys } from "fuzzysort";
import { renderer } from ".";

export interface SelectorMenuOptions<
  TRenderable extends Renderable = SelectorMenuRenderable,
> extends RenderableOptions<TRenderable> {
  //#region Inherited options
  // This block is copied completely from OpenTUI's `Renderable.d.ts` file
  width?: number | "auto" | `${number}%`;
  height?: number | "auto" | `${number}%`;
  /** At equal zIndex, the later sibling in child order paints above and receives clicks at the overlap. */
  zIndex?: number;
  visible?: boolean;
  buffered?: boolean;
  live?: boolean;
  /** Ticks `onAnimationTick` at this rate on the renderer's shared animation clock while the node is visible. */
  animationFps?: number;
  opacity?: number;
  renderBefore?: (this: TRenderable, buffer: OptimizedBuffer, deltaTime: number) => void;
  renderAfter?: (this: TRenderable, buffer: OptimizedBuffer, deltaTime: number) => void;
  onMouse?: (this: TRenderable, event: MouseEvent) => void;
  onMouseDown?: (this: TRenderable, event: MouseEvent) => void;
  onMouseUp?: (this: TRenderable, event: MouseEvent) => void;
  onMouseMove?: (this: TRenderable, event: MouseEvent) => void;
  onMouseDrag?: (this: TRenderable, event: MouseEvent) => void;
  onMouseDragEnd?: (this: TRenderable, event: MouseEvent) => void;
  onMouseDrop?: (this: TRenderable, event: MouseEvent) => void;
  onMouseOver?: (this: TRenderable, event: MouseEvent) => void;
  onMouseOut?: (this: TRenderable, event: MouseEvent) => void;
  onMouseScroll?: (this: TRenderable, event: MouseEvent) => void;
  onPaste?: (this: TRenderable, event: PasteEvent) => void;
  onKeyDown?: (key: KeyEvent) => void;
  onSizeChange?: (this: TRenderable) => void;
  //#endregion

  //#region Added options
  options: SelectOption[];
  searchDescription?: boolean;
  currentFocusedElement: () => Renderable;
  placeholder: string;
  customRenderable?: Renderable;
  backgroundColor?: ColorInput;
  showDescription?: boolean;
  descriptionColor?: ColorInput;
  selectedDescriptionColor?: ColorInput;
  menuTextColor?: ColorInput;
  selectedMenuTextColor?: ColorInput;
  showScrollIndicator?: boolean;
  showSelectionIndicator?: boolean;
  onSelect: (option: SelectOption) => void;
  //#endregion
}

export class SelectorMenuRenderable extends Renderable {
  private _options: SelectOption[];
  private _optionsSnapshot: SnapshotKeys<SelectOption>;
  private searchDescription: boolean;
  private holdingBox: BoxRenderable;
  private searchBox: InputRenderable;
  private menu: SelectRenderable;
  private hintText: TextRenderable;
  private _backgroundColor: ColorInput;
  private _customRenderable: Renderable | undefined;

  constructor(ctx: RenderContext, options: SelectorMenuOptions) {
    super(ctx, options);

    const opts = options.options;
    // We assign `this` to `thisRenderable` so that we can use it in the `run()` block
    // where we hide this renderable, since in that block, `this` becomes the command being run.
    // In short, we use it to maintain a reference to this renderable even when `this` gets overshadowed.
    const thisRenderable = this;
    this._options = opts;
    this.searchDescription = options.searchDescription ?? false;
    this._optionsSnapshot = fuzzysort.snapshot(opts, {
      keys: this.searchDescription ? ["name", "description"] : ["name"],
    });
    this._backgroundColor = options.backgroundColor ?? "transparent";
    this._customRenderable = options.customRenderable;
    thisRenderable.position = "absolute";
    thisRenderable.onSizeChange = () => {
      holdingBox.top = Math.max(0, Math.floor((ctx.height - thisRenderable.height) / 2));
      holdingBox.left = Math.max(0, Math.floor((ctx.width - thisRenderable.width) / 2));
    };

    // Initialize the child renderables
    const holdingBox = new BoxRenderable(ctx, {
      border: true,
      zIndex: options.zIndex,
      flexDirection: "column",
      gap: 1,
      padding: 1,
      width: "100%",
      height: "100%",
      justifyContent: "space-between",
      backgroundColor: options.backgroundColor,
      onSizeChange() {
        holdingBox.top = Math.max(0, Math.floor((ctx.height - holdingBox.height) / 2));
        holdingBox.left = Math.max(0, Math.floor((ctx.width - holdingBox.width) / 2));
      },
    });
    this.holdingBox = holdingBox;

    const searchBox = new InputRenderable(ctx, {
      placeholder: options.placeholder,
    });
    this.searchBox = searchBox;

    const menu = new SelectRenderable(ctx, {
      height: "100%",
      options: options.options,
      showDescription: options.showDescription || false,
      backgroundColor: "transparent",
      focusedBackgroundColor: "transparent",
      ...(options.descriptionColor && { descriptionColor: options.descriptionColor }),
      ...(options.selectedDescriptionColor && {
        selectedDescriptionColor: options.selectedDescriptionColor,
      }),
      ...(options.menuTextColor && { textColor: options.menuTextColor }),
      ...(options.selectedMenuTextColor && { selectedTextColor: options.selectedMenuTextColor }),
      ...(options.showScrollIndicator && { showScrollIndicator: options.showScrollIndicator }),
      ...(options.showSelectionIndicator && {
        showSelectionIndicator: options.showSelectionIndicator,
      }),
    });
    this.menu = menu;

    const hintText = new TextRenderable(ctx, {
      content: "tab  Switch focus",
      fg: "#666",
      textAlign: "center",
    });
    this.hintText = hintText;

    holdingBox.add(searchBox);
    holdingBox.add(menu);
    const customRenderable = options.customRenderable;
    if (customRenderable) holdingBox.add(customRenderable);
    holdingBox.add(hintText);
    thisRenderable.add(holdingBox);

    // Implementing search functionality
    searchBox.on(InputRenderableEvents.INPUT, (input: string) => {
      menu.options = fuzzysort
        .go(input, thisRenderable._optionsSnapshot, { limit: 0 })
        .map((result) => result.obj);
    });
    searchBox.on(InputRenderableEvents.ENTER, () => {
      menu.focus();
    });
    menu.on(SelectRenderableEvents.ITEM_SELECTED, (_, option: SelectOption) =>
      options.onSelect(option),
    );

    // Navigating through the selector menu
    const keymap = createDefaultOpenTuiKeymap(renderer);
    keymap.registerLayer({
      enabled: () => thisRenderable.visible && !this._customRenderable?.visible,
      commands: [
        {
          name: "app.selectorMenu.close",
          run() {
            thisRenderable.visible = false;
            options.currentFocusedElement().focus();
          },
        },
        {
          name: "app.selectorMenu.switchFocus",
          run() {
            if (menu.focused) {
              searchBox.focus();
            } else {
              menu.focus();
            }
          },
        },
      ],
      bindings: [
        { key: "escape", cmd: "app.selectorMenu.close" },
        { key: "tab", cmd: "app.selectorMenu.switchFocus" },
      ],
    });
    keymap.registerLayer({
      enabled: () => thisRenderable.visible && this._customRenderable?.visible,
      commands: [
        {
          name: "app.selectorMenu.customRenderable.close",
          run() {
            thisRenderable.closeCustomRenderable();
          },
        },
      ],
      bindings: [
        { key: "return", cmd: "app.selectorMenu.customRenderable.close" },
        { key: "escape", cmd: "app.selectorMenu.customRenderable.close" },
      ],
    });
  }

  get options() {
    return this._options;
  }

  set options(opts: SelectOption[]) {
    this._optionsSnapshot = fuzzysort.snapshot(opts, {
      keys: this.searchDescription ? ["name", "description"] : ["name"],
    });
    this._options = opts;
    this.menu.options = opts;
  }

  override get visible() {
    return super.visible;
  }

  override set visible(state: boolean) {
    super.visible = state;
    this.searchBox.value = "";
  }

  get backgroundColor() {
    return this._backgroundColor;
  }

  set backgroundColor(color: ColorInput) {
    this.holdingBox.backgroundColor = color;
    this._backgroundColor = color;
  }

  override focus() {
    super.focus();
    this.holdingBox.visible = true;
    this.searchBox.visible = true;
    this.menu.visible = true;
    this.searchBox.focus();
  }

  openCustomRenderable() {
    if (!this._customRenderable) return;

    this.menu.visible = false;
    this.searchBox.visible = false;
    this.hintText.content = new StyledText([
      { __isChunk: true, text: "Enter/Esc  Return to menu" },
    ]);

    this._customRenderable.visible = true;
  }

  closeCustomRenderable() {
    if (!this._customRenderable) return;

    this.menu.visible = true;
    this.searchBox.visible = true;
    this.searchBox.focus();
    this.hintText.content = new StyledText([{ __isChunk: true, text: "tab  Switch focus" }]);

    this._customRenderable.visible = false;
  }
}
