#!/bin/bash
# Wdrożenie serwera przypomnień Planera. Uruchom w Cloud Shell z konsoli Firebase:  bash deploy.sh
set -e
cd "$(dirname "$0")"
echo "== Instaluję zależności serwera"
(cd functions && npm install --no-audit --no-fund --omit=dev)
FB="firebase"; command -v firebase >/dev/null || FB="npx -y firebase-tools@15.38.1"
echo "== Wdrażam (pierwszy raz trwa 3–6 minut)"
for i in 1 2; do
  if $FB deploy --only functions,firestore:indexes --project planer-82f56 --force --non-interactive; then
    echo; echo "GOTOWE. Wróć do czatu i napisz: wdrożone"; exit 0
  fi
  echo "== Nie wyszło za $i razem – Google czasem potrzebuje chwili po włączeniu usług. Czekam 90 s i próbuję ponownie."; sleep 90
done
echo "Nie udało się. Skopiuj ostatnie ~20 linii i wklej w czacie."; exit 1
