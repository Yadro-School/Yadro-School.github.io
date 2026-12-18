#!/usr/bin/env python3
"""Обновить копию сайта для приложения: app/index.html = текущий index.html из main.

Запуск из корня рабочей копии ветки main (только по команде владельца, это выкладка на сайт):
    python3 pin_site.py            # пишет app/index.html, правит robots.txt, печатает список правок
Приложение открывает https://yadro-dnevnik.ru/app/, поэтому правки сайта попадают в него
только после этого шага. Список правок — коммиты index.html с прошлой копии.
"""
import datetime, pathlib, re, shutil, subprocess, sys

root = pathlib.Path(".")
src = root / "index.html"
dst = root / "app" / "index.html"
if not src.exists():
    sys.exit("Запускать из корня ветки main (нет index.html)")

def git(*a):
    return subprocess.run(["git", *a], capture_output=True, text=True, check=True).stdout.strip()

sha = git("rev-parse", "--short", "HEAD")
prev = None
if dst.exists():
    m = re.search(r"<!-- yadro-app-pin: ([0-9a-f]+)", dst.read_text(encoding="utf-8"))
    prev = m and m.group(1)

html = src.read_text(encoding="utf-8")
stamp = datetime.date.today().isoformat()
# Метка и noindex — сразу после <meta charset>, чтобы <!doctype> остался первым (иначе режим quirks).
anchor = re.search(r"<meta charset[^>]*>", html, re.I) or re.search(r"<head[^>]*>", html, re.I)
if not anchor:
    sys.exit("В index.html не найден <head>")
inject = (f'<!-- yadro-app-pin: {sha} {stamp} — копия сайта для приложения, обновляется по команде владельца -->'
          '<meta name="robots" content="noindex, nofollow">')
html = html[:anchor.end()] + inject + html[anchor.end():]

# Сайт ссылается на картинки и библиотеки относительными путями (images/…, vendor/…),
# поэтому рядом с копией кладём те же файлы: копия целиком соответствует сайту на момент закрепления.
app = dst.parent
if app.exists():
    shutil.rmtree(app)
app.mkdir()
for d in ["images", "vendor"]:
    if (root / d).is_dir():
        shutil.copytree(root / d, app / d)
for f in list(root.glob("*.png")) + list(root.glob("*.ico")) + list(root.glob("*.webmanifest")):
    shutil.copy2(f, app / f.name)
dst.write_text(html, encoding="utf-8")

robots = root / "robots.txt"
r = robots.read_text(encoding="utf-8") if robots.exists() else "User-agent: *\n"
if "Disallow: /app/" not in r:
    lines = r.splitlines()
    at = next((i + 1 for i, l in enumerate(lines) if l.lower().startswith("user-agent")), len(lines))
    lines.insert(at, "Disallow: /app/")
    robots.write_text("\n".join(lines) + "\n", encoding="utf-8")

print(f"Копия обновлена до {sha} ({stamp}).")
if prev:
    log = git("log", "--format=- %s", f"{prev}..{sha}", "--", "index.html")
    print(f"Правки сайта с прошлой копии ({prev}):")
    print(log or "- нет изменений index.html")
else:
    print("Первая копия.")
