# Source this in bash or zsh from any folder: Node 25 when it is in ~/.local, and the browsers of this folder, for this shell only.
here=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)
[ -d "$HOME/.local/node25/bin" ] && PATH="$HOME/.local/node25/bin:$PATH"
export PATH PLAYWRIGHT_BROWSERS_PATH="$here/.browsers" PW_BROWSER_DIR="$here/.browsers"
