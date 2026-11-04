#!/usr/bin/env bash
# Runs the project check only while a phase is being built (plans/.building exists).
cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -f plans/.building ] || exit 0
npm run check 1>&2 || exit 2
