#!/bin/sh
# Självsignerat certifikat för lokal HTTPS (krävs för mikrofon och PWA på mobil via LAN).
set -e
CERT_DIR=/etc/nginx/certs
if [ ! -f "$CERT_DIR/local.crt" ]; then
  mkdir -p "$CERT_DIR"
  openssl req -x509 -nodes -newkey rsa:2048 -days 825 \
    -subj "/CN=farsi-kids.local" \
    -keyout "$CERT_DIR/local.key" -out "$CERT_DIR/local.crt" >/dev/null 2>&1
  echo "Skapade självsignerat certifikat för lokal HTTPS"
fi
