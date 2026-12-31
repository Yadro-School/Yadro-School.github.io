#!/bin/bash
# Проверка на Mac (облачном или своём): приложение запускается в симуляторе iPhone, а yadro-ed.ru при этом недоступен.
# Запуск из корня репозитория после npm ci, bundle_site.py и cap sync. Снимки и отчёт — в папке $OUT.
set -euo pipefail
OUT="${OUT:-$PWD/check}"; mkdir -p "$OUT"
APP_ID=ru.yadroed.app
DD="${RUNNER_TEMP:-/tmp}/yadro-dd"

swiftc -parse-as-library -o "$OUT/preview" ios-app/ios/App/Shared/SchoolSnapshot.swift \
  ios-app/ios/App/YadroWidget/WidgetViews.swift ios-app/scripts/widget_preview.swift
"$OUT/preview" "$OUT"; rm "$OUT/preview"

xcodebuild build -project ios-app/ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DD" -skipPackagePluginValidation \
  CODE_SIGN_IDENTITY=- ARCHS=arm64 > "$OUT/build.log" 2>&1 || { grep -E 'error:' "$OUT/build.log" | sort -u | head -40; exit 1; }
APP="$DD/Build/Products/Debug-iphonesimulator/App.app"
ls "$APP/PlugIns"

SIM=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
d = json.load(sys.stdin)["devices"]
ok = [(k, x["udid"], x["name"]) for k in d if "iOS" in k for x in d[k] if x["name"].startswith("iPhone")]
ok.sort(); print(ok[-1][1]); print(ok[-1], file=sys.stderr)')
xcrun simctl boot "$SIM" || true
xcrun simctl bootstatus "$SIM" -b >/dev/null
xcrun simctl install "$SIM" "$APP"
for run in 1 2; do
  DATA=$(xcrun simctl get_app_container "$SIM" $APP_ID data)
  rm -f "$DATA/Documents/selftest.json"
  SIMCTL_CHILD_YADRO_SELFTEST=1 xcrun simctl launch "$SIM" $APP_ID
  sleep 8; xcrun simctl io "$SIM" screenshot "$OUT/zapusk-$run.png"
  for _ in $(seq 60); do [ -f "$DATA/Documents/selftest.json" ] && break; sleep 2; done
  cp "$DATA/Documents/selftest.json" "$OUT/selftest-$run.json"
  cat "$OUT/selftest-$run.json"; echo
  xcrun simctl terminate "$SIM" $APP_ID
done
python3 - "$OUT/selftest-1.json" "$OUT/selftest-2.json" <<'PY'
import json, sys
a, b = (json.load(open(p)) for p in sys.argv[1:])
bad = []
for r in (a, b):
    want = {"href": "https://yadro-ed.ru/app/", "secure": 1, "login": 1, "fonts": 1, "site": "недоступен", "api": "object", "qr": 1,
            "xlsx": "function", "pdfWorker": 1, "widgetLesson": "Алгебра", "widgetCleared": 1, "widgetNoGrade": 1, "passkey": 1}
    bad += [f"{k}: {r.get(k)!r}" for k, v in want.items() if r.get(k) != v]
    if "физика" not in str(r.get("ocr")): bad.append(f"ocr: {r.get('ocr')!r}")
if b.get("runs") != a.get("runs", 0) + 1: bad.append("память страницы не пережила перезапуск")
print("НЕ ПРОШЛО:\n" + "\n".join(bad) if bad else "Проверка пройдена: сайт недоступен, приложение работает")
sys.exit(bool(bad))
PY

# Уменьшенные снимки ещё и в журнал: их видно без скачивания архива (base64, JPEG).
for f in "$OUT"/*.png; do
  sips -Z 1300 -s format jpeg -s formatOptions 70 "$f" --out /tmp/shot.jpg >/dev/null
  echo "SHOT $(basename "$f" .png) $(base64 -i /tmp/shot.jpg | tr -d '\n')"
done
