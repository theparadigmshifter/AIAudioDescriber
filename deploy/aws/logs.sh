#!/usr/bin/env bash
# The app's recent log lines. Usage: bash deploy/aws/logs.sh [since, e.g. 30m or 2h]
source "$(dirname "$0")/config.sh"
aws logs tail "$LOG_GROUP" --since "${1:-30m}" --format short
