<p align="center">
  <img src="./assets/remder-logo.png" alt="remder logo">
</p>
<h3 align="center">remder</h3>

remder is a feature-rich TUI (Terminal User Interface) for rendering markdown. It includes:

- giant ASCII art for headings using FIGlet
- image rendering (native/block)
- **interactive** details elements
- printing rendered markdown to the terminal
- fuzzy file search in the current directory
- and more!

<details>
  <summary><b>Select to view screenshots</b></summary>

|                      <img src="./assets/screenshot-remder-readme.png" alt="Screenshot of the remder README" width="80%">                      |    <img src="./assets/screenshot-remder-readme-small-headings.png" alt="Screenshot of the remder README, with --no-render-headings enabled" width="80%">    |
| :-------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------: |
|                                             A screenshot of remder displaying the remder README.                                              |                                 A screenshot of remder displaying the remder README when `--no-render-headings` is enabled.                                 |
| <img src="./assets/screenshot-remder-disabled-images.png" alt="Screenshot of the remder README, with --no-render-images enabled" width="80%"> |         <img src="./assets/screenshot-remder-readme-stdout.png" alt="Screenshot of the remder README, with --print-to-stdout enabled" width="80%">          |
|                           A screenshot of remder displaying the remder README when `--no-render-images` is enabled.                           |                                  A screenshot of the remder README printed to the console by enabling `--print-to-stdout`.                                  |
|                    <img src="./assets/screenshot-casm-readme.png" alt="Screenshot of the Crawssembly README" width="80%">                     | <img src="./assets/screenshot-casm-readme-details-elements.png" alt="Screenshot of the interactive details elements in the Crawssembly README" width="80%"> |
|                           A screenshot of the [Crawssembly](https://github.com/Jonah-Crawford/Crawssembly) README.                            |                A screenshot of the interactive details elements in the [Crawssembly](https://github.com/Jonah-Crawford/Crawssembly) README.                 |

</details>

# Installation

To install remder, use the appropiate install script.

### Homebrew

If you have Homebrew, install remder by running:

```bash
brew tap keyboard1000n17/remder
brew install keyboard1000n17/remder/remder
```

### Arch (AUR)

If you are on Arch Linux, install remder from the Arch User Repository (AUR).

```bash
yay -S remder-bin
```

You can also use any other AUR helper, by installing the `remder-bin` package.

You can also do it manually, by running these commands.

```
git clone https://aur.archlinux.org/remder-bin.git
cd remder-bin
makepkg -sif
```

The package name is remder-bin. If you like this project, please vote for it on the
[AUR](https://aur.archlinux.org/packages/remder-bin)!

### Other (installation script)

For Linux or macOS:

```bash
curl -fssL https://raw.githubusercontent.com/Keyboard1000n17/remder/refs/heads/master/install.sh | sh
```

The install script allows you to pass some flags and arguments.

- To install the `musl` versions of the Linux binaries, pass a `--musl` flag.

  ```bash
  curl -fssL https://raw.githubusercontent.com/Keyboard1000n17/remder/refs/heads/master/install.sh | sh -s -- --musl
  ```

  Note that when passing the `--musl` flag, you need to put `sh -s --` first instead of just `sh`.
  This is because of how the shell binary is made to work. If you were to put just `sh`, it would
  pass `--musl` to the shell binary instead of the script.

- To set the install directory, set the `INSTALL_DIR` environment variable.

  ```bash
  curl -fssL https://raw.githubusercontent.com/Keyboard1000n17/remder/refs/heads/master/install.sh | INSTALL_DIR="/usr/bin/" sh
  ```

- To download a specific version, set the `VERSION` environment variable to the desired version,
  prefixed with `v`.

  ```bash
  curl -fssL https://raw.githubusercontent.com/Keyboard1000n17/remder/refs/heads/master/install.sh | VERSION="v1.1" sh
  ```

- You can combine these. For example, if you wanted to install version 1.1 to `/home/user/bin/` with
  the `musl` binary, you would write something like this:

  ```bash
  curl -fssL https://raw.githubusercontent.com/Keyboard1000n17/remder/refs/heads/master/install.sh | INSTALL_DIR="/home/user/bin" VERSION="v1.1" sh -s -- --musl
  ```

For Windows (x86-64 only):

```powershell
irm https://raw.githubusercontent.com/Keyboard1000n17/remder/refs/heads/master/install.ps1 | iex
```

# Usage

To start the program, type `remder` in your terminal. This launches the TUI, and you will be
presented with a list of files to choose from. Press:

- `j` or the up arrow to move one file up
- `k` or the down arrow to move one file down
- `g` to go to the first option
- `G` (shift+g) to go to the last option

To open a specific file immediately, type `remder`, then the path to the desired file, and finally
the flags, if any. You can supply a relative or absolute path; it doesn't matter which you choose.
You can also type your flags before the filename.

```bash
remder -i README.md
```

If you've copied some markdown, and you want to view it in a pretty way, you can pipe it into
remder.

```bash
echo "# hello world!" | remder
```

remder has several flags to modify the experience, listed here:

- `--help` | `-h`

  This option simply prints the help text and exits.

  ```bash
  remder --help
  remder -h
  ```

- `--debug` | `-d`

  This option allows you to press `C` (shift+c) to bring up the console.

  ```bash
  remder --debug
  remder -d
  ```

- `--no-render-headings` | `-H`

  Don't like the ASCII art headings? You can use this flag to disable those and use normal colored
  text instead!

  ```bash
  remder --no-render-headings
  remder -H
  ```

- `--disable-images` | `-i`

  If you have a slow internet connection or you just don't like the images (usually a result of
  rendering images with block characters), you can set this flag to simply show their alt text
  instead.

  ```bash
  remder --disable-images
  remder -i
  ```

- `--print-to-stdout` | `-o`

  If you want your styled text printed straight to the terminal, you have this option!

  ```bash
  remder --print-to-stdout
  remder -o
  ```

- `--width <number>` | `-w <number>`

  Set the width of the TUI or the rendered text. The default is the terminal width.

  ```bash
  remder --width 80
  remder -w 80
  ```

- `--height <number>` | `-y <number>`

  Set the height of the TUI. This flag has no effect on rendered text. The default is the terminal
  height.

  ```bash
  remder --height 40
  remder -h 40
  ```

## Combining flags

If you want to set multiple flags at once:

- If you are using **long flags** (for example `--no-render-headings`–they're the ones with the
  double dashes), you can combine them like this:
  ```bash
  remder --debug --disable-images --no-render-headings
  ```
  However, this is not recommended because of the verbosity i.e how much you have to type. Instead,
- Using **short flags** (for example `-H`–these are the ones with only one dash), you can combine
  them like this
  ```bash
  remder -d -i -H
  ```
  or even like this
  ```bash
  remder -diH
  ```
  The exceptions to this are the `-y` (`--height`) and the `-w` (`--width`) options. Since they take
  values, you cannot just join them like this. You need to specify them separately.
  ```bash
  remder -di -w 80
  ```
  This is not specific to remder, it is a feature of most shells. However, you don't need to know
  all about this, you only need to know that you can type very few letters to achieve your desired
  configuration, speaking of which...

## Configuration

remder supports using a configuration file at `~/.config/remder/config.yaml`.

- On Linux, this maps to `/home/<user>/remder/config.yaml`.
- On macOS, this maps to `/Users/<user>/remder/config.yaml`.
- On Windows, this maps to `C:\Users\<user>\remder\config.yaml`.

The configuration options along with their defaults is given below.

```yaml
debug: false
noRenderImages: false
noRenderHeadings: false
theme: Dark
printToStdout: false
width: _ # Must be a number, by default it is the width of the terminal
height: _ # Must be a number, by default it is the height of the terminal
```

## Themes

remder supports themes, stored at `~/.config/remder/themes/`. The theme options are documented
below.

<!--prettier-ignore-start-->
```yaml
name: "Dark"                 # The name of the theme
type: "dark"                 # Is the theme for light mode or dark mode?
foreground:                  # Foreground options
  default: "#fff"            # Default text color
  link: "#8af"               # Foreground color for links
  inlineCode: "#fff"         # Foreground color for inline code
  toc: "#fff"                # Foreground color in the Table of Contents
  bottomBar: "#fff"          # Default foreground color for the bottom bar
  bottomBarLeft: "#fff"      # The color for the `remder` text at the start of the bottom bar
  codeBlockHeader: "#fff"    # The foreground color of the code block header that specfies the language
  tasklist: "#fff"           # The foreground color of the task list checkmark
  heading:                   # Heading foreground colors
    h1: "#ffa50a"         
    h2: "#eeee00"
    h3: "#0acadd"
    h4: "#ffa5a5"
    h5: "#22ff22"
    h6: "#aaaaaa"
background:                  # Background options
  default: "transparent"     # The default background color used for most dialogs
  link: "transparent"        # Background color for links
  toc: "transparent"         # Table of Contents background color
  codeBlock: "#222"          # Background color for code blocks
  inlineCode: "#222"         # Background color for inline code
  bottomBar: "#282828"       # Background color for the bottom bar
  bottomBarLeft: "#089916"   # Background color for the `remder` text at the start of the bottom bar
  tasklist: "#808080"        # Background color for the task list checkmark
  detailsElement: "#333"     # Background color for the details element summary
  heading:                   # Heading background colors
    h1: "transparent"
    h2: "transparent"
    h3: "transparent"
    h4: "transparent"
    h5: "transparent"
    h6: "transparent"
```
<!--prettier-ignore-end-->

<!--prettier-ignore-start-->
> [!CAUTION]
> Do not set the alias name to `remder`! Doing so results in a recursion
> loop that may **cause your shell to freeze and hang**.

> [!TIP]
> You can however set the alias name to anything you like, even as short
> as one letter, like `r`!
<!--prettier-ignore-end-->

<!-- # Comparison to other TUIs -->
<!---->
<!-- Now you might be wondering: why use this when there are other markdown TUIs? -->
<!-- Let's look at a comparison. -->
<!---->
<!-- |      Feature       | remder        | glow          | leaf          | md-tui        | -->
<!-- | :----------------: | ------------- | ------------- | ------------- | ------------- | -->
<!-- |       Themes       | Available     | Available     | Available     | Available     | -->
<!-- | ASCII art headings | Available     | Not available | Not available | Not available | -->
<!-- | Images by default  | Available     | Not available | Not available | Not available | -->
<!-- TODO: this thing will take a while. there's lots of competitors.-->

# Contributing

remder might be feature-rich, but there's always more to add! If you want to see a feature or you
find a bug, open a [Github issue](https://github.com/Keyboard1000n17/remder/issues) and we'll look
into it. Do consider _adding the feature yourself_ – it saves us a lot of work and we'd be really
grateful! Of course, if you find this repo useful, please shoot the repo a star!

# License

remder is licensed under the GNU General Public License v3. Any modifications to the source code
must be distributed. You are free to fork, modify, and release the resulting program, with the only
restriction being it must be licensed under the GNU GPL v3 or a compatible license. We love open
source!
