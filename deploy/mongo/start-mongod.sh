#!/bin/bash
set -euo pipefail

SOURCE_KEYFILE="/run/secrets/mongo-keyfile"
PRIVATE_KEYFILE="/tmp/mongo-keyfile"

if [ ! -s "$SOURCE_KEYFILE" ]; then
  echo "MongoDB key file is missing or empty."
  exit 1
fi

cp "$SOURCE_KEYFILE" "$PRIVATE_KEYFILE"
chown mongodb:mongodb "$PRIVATE_KEYFILE"
chmod 400 "$PRIVATE_KEYFILE"

exec /usr/local/bin/docker-entrypoint.sh \
  mongod \
  --replSet rs0 \
  --bind_ip_all \
  --auth \
  --keyFile "$PRIVATE_KEYFILE"
