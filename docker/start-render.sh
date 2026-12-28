#!/bin/sh
# Start command on Render (see render.yaml)
set -e

# The public https address of the site; Render provides it
export CORS_ORIGIN="${CORS_ORIGIN:-$RENDER_EXTERNAL_URL}"

# Render generates base64 secrets. DiDe does not accept "/" in this key, so it becomes "_"
EMAIL_ENCRYPTION_KEY="$(printf '%s' "$EMAIL_ENCRYPTION_KEY" | tr '/' '_')"
export EMAIL_ENCRYPTION_KEY

node docs/initial_setup/init-database.js
exec node index.js
