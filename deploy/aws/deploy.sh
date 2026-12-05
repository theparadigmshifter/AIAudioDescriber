#!/usr/bin/env bash
# Ships the latest code on main by hand (normally a merge into main does this
# by itself). Builds a new image; the build then switches the live app over.
# Usage: bash deploy/aws/deploy.sh   (--no-build: switch to the last image built here)
source "$(dirname "$0")/config.sh"

if [[ "${1:-}" == "--no-build" ]]; then
  bash "$(dirname "$0")/rollout.sh" "$(cat "$LAST_IMAGE_FILE")"
else
  bash "$(dirname "$0")/build.sh"
fi
bash "$(dirname "$0")/status.sh"
