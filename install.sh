#!/bin/sh
set -eu

VERSION="${VERSION:-latest}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/.local/bin}"
OS=$(uname -s)
ARCH=$(uname -m)
MUSL=false
SUFFIX=""

# Check if the musl flag is passed
case " $* " in
*" --musl "*) MUSL=true ;;
esac

# Check the operating system
# If you're wondering why it doesn't check for Windows, it's because Windows doesn't fucking have POSIX shell, that's why we have a PowerShell script
case "$OS" in
Darwin)
	PLATFORM="darwin"
	;;
Linux)
	PLATFORM="linux"
	[ "$MUSL" = "true" ] && SUFFIX="-musl"
	;;
*)
	printf "\033[1;31mUnsupported operating system\033[0m: \033[1m$OS\033[0m\n" >&2
	exit 1
	;;
esac

case "$ARCH" in
arm64 | aarch64)
	ARCH="arm64"
	;;
x86_64 | amd64)
	ARCH="x64"
	;;
*)
	printf "\033[1;31mUnsupported architecture\033[0m: \033[1m$ARCH\033[0m\n" >&2
	exit 1
	;;
esac

ASSET="remder-$PLATFORM-$ARCH$SUFFIX"
BASE_URL="https://github.com/Keyboard1000n17/remder/releases"

if [ "$VERSION" = "latest" ]; then
	URL="$BASE_URL/latest/download/$ASSET"
else
	URL="$BASE_URL/download/remder-$VERSION/$ASSET"
fi

case " $* " in
*" --test "*)
	echo "$URL"; exit
	;;
esac

mkdir -p "$INSTALL_DIR"
TMPFILE=$(mktemp)
trap 'rm -f "$TMPFILE"' EXIT
echo "Downloading $ASSET..."
curl -fSL "$URL" -o "$TMPFILE"
chmod +x "$TMPFILE"
mv "$TMPFILE" "$INSTALL_DIR/remder"

echo "remder installed to $INSTALL_DIR/remder"
