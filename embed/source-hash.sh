#!/usr/bin/env bash
# One hash over everything the framework is made from: a finished build is reused only while this is the same.
set -euo pipefail
cd "$(dirname "$0")/.."
git ls-files -s src assets app.config.ts package.json package-lock.json embed/kit.sh embed/Entry.swift embed/metro.config.js embed/shims embed/modules modules | git hash-object --stdin
