#!/usr/bin/env bash
# Exports output/portfolio.pptx to output/portfolio.pdf with Microsoft PowerPoint (macOS).
# PowerPoint renders the deck exactly as viewers will see it, so the PDF matches the .pptx.
# A uniquely named copy is exported each run so PowerPoint can never reuse a stale, already-open version.
# Fallback if PowerPoint is unavailable: LibreOffice —  soffice --headless --convert-to pdf --outdir output output/portfolio.pptx
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PPTX="$ROOT/output/portfolio.pptx"
PDF="$ROOT/output/portfolio.pdf"
[ -f "$PPTX" ] || { echo "error missing $PPTX — run npm run deck first" >&2; exit 1; }
STAMP="$(date +%s)"
COPY="$ROOT/output/.export-$STAMP.pptx"
TMPPDF="$ROOT/output/.export-$STAMP.pdf"
cp "$PPTX" "$COPY"
trap 'rm -f "$COPY" "$TMPPDF"' EXIT
osascript <<OSA
tell application "Microsoft PowerPoint"
  -- close any open copy of the portfolio so nothing stale is reused
  repeat with p in (get presentations)
    if name of p starts with "portfolio" or name of p starts with ".export-" then close p saving no
  end repeat
  open POSIX file "$COPY"
  delay 2
  set thePres to active presentation
  save thePres in POSIX file "$TMPPDF" as save as PDF
  close thePres saving no
end tell
OSA
for i in $(seq 1 30); do [ -s "$TMPPDF" ] && break; sleep 1; done
[ -s "$TMPPDF" ] || { echo "error PDF was not written" >&2; exit 1; }
mv "$TMPPDF" "$PDF"
rm -f "$ROOT/output/~\$portfolio.pptx"
echo "ok    pdf → output/portfolio.pdf"
