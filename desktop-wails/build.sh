#!/usr/bin/env bash
set -e

# Add Go binaries to PATH
export PATH="$PATH:$HOME/go/bin"

if command -v wails &> /dev/null; then
    exec wails build "$@"
elif [ -f "$HOME/go/bin/wails" ]; then
    exec "$HOME/go/bin/wails" build "$@"
else
    echo "Wails CLI not found. Running go install..."
    go install github.com/wailsapp/wails/v2/cmd/wails@latest
    exec "$HOME/go/bin/wails" build "$@"
fi
