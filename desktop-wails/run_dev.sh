#!/usr/bin/env bash
set -e

# Add Go binaries to PATH
export PATH="$PATH:$HOME/go/bin"

if ! command -v wails &> /dev/null; then
    echo "Wails CLI not found in PATH. Checking ~/go/bin/wails..."
    if [ -f "$HOME/go/bin/wails" ]; then
        exec "$HOME/go/bin/wails" dev "$@"
    else
        echo "Error: Wails CLI is not installed. Installing now..."
        go install github.com/wailsapp/wails/v2/cmd/wails@latest
        exec "$HOME/go/bin/wails" dev "$@"
    fi
else
    exec wails dev "$@"
fi
