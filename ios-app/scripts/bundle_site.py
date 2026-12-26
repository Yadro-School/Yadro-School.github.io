#!/usr/bin/env python3
"""Положить экраны сайта внутрь приложения: www/app/ собирается из коммита сайта, записанного в site.lock.

    python3 ios-app/scripts/bundle_site.py            # собрать www/app/ (облачная сборка делает это сама)
    python3 ios-app/scripts/bundle_site.py --latest   # сначала записать в site.lock свежий main

Коммит зафиксирован в site.lock, поэтому сборка всегда повторяется, а правки сайта попадают в приложение
только когда site.lock обновили и выпустили новую сборку.
"""
import base64, io, pathlib, re, shutil, subprocess, sys, tarfile

ios = pathlib.Path(__file__).resolve().parent.parent
lock, out = ios / "site.lock", ios / "www" / "app"


def git(*a, binary=False):
    r = subprocess.run(["git", "-C", str(ios.parent), *a], capture_output=True, check=True).stdout
    return r if binary else r.decode().strip()


def must(cond, text):
    if not cond:
        sys.exit("bundle_site: " + text)


def fetch(ref):
    depth = ["--depth", "1"] if git("rev-parse", "--is-shallow-repository") == "true" else []
    git("fetch", "-q", *depth, "origin", ref)


if "--latest" in sys.argv:
    fetch("main")
    lock.write_text(git("rev-parse", "FETCH_HEAD") + "\n")
sha = lock.read_text().strip()
must(re.fullmatch(r"[0-9a-f]{40}", sha), "в site.lock должен быть полный номер коммита")
try:
    git("cat-file", "-e", sha + "^{commit}")
except subprocess.CalledProcessError:
    fetch(sha)

shutil.rmtree(out, ignore_errors=True)
out.mkdir(parents=True)
tar = tarfile.open(fileobj=io.BytesIO(git("archive", sha, "index.html", "vendor", "images", binary=True)))
tar.extractall(out, filter="data")
html = (out / "index.html").read_text(encoding="utf-8")


def once(old, new, what):
    global html
    must(html.count(old) == 1, f"{what}: ожидалось одно место, найдено {html.count(old)}. Сайт изменился, поправьте скрипт")
    html = html.replace(old, new)


# То, на что опираются app-head.js и app-widget.js: если на сайте это переименуют, сборка остановится здесь.
for name in ["async function schForStudent(", "function lessonsFor(", "const holidayOf", "const roomShort", "const isoDate",
             "const subjShort", "const stfOn", "const stfRole", "window.T5X = {", "function showTab(", "const BUILD =", '"yadro-token"']:
    must(name in html, f"на сайте не найдено «{name}»: виджет перестал бы обновляться")

# Политика безопасности: библиотеки подключаются из blob: (их отдаёт само приложение).
once("script-src 'self' 'unsafe-inline'", "script-src 'self' blob: 'unsafe-inline'", "политика script-src")

# Шрифты внутри приложения вместо Google Fonts.
fonts = (ios / "web" / "fonts.css").read_text(encoding="utf-8")
link = re.search(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com/[^"]+)">', html)
must(link, "не найдена ссылка на Google Fonts")
must(link.group(1) in fonts.split("\n", 1)[0], "на сайте сменились шрифты: запустите web/fetch_fonts.py")
once(link.group(0), "<style>" + fonts.split("\n", 1)[1] + "</style>", "шрифты")

# Картинки экранов вшиваются в страницу. В стилях [src="…"] достаточно начала адреса.
MIME = {".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp"}
for p in sorted((out / "images").glob("*.*")):
    name = "images/" + p.name
    data = f"data:{MIME[p.suffix]};base64," + base64.b64encode(p.read_bytes()).decode()
    html = html.replace(f'[src="{name}"]', f'[src^="{data[:120]}"]')
    html = re.sub(r'(?<![/\w])' + re.escape(name) + r'(?=["\'])', lambda m: data, html)

head = (ios / "web" / "app-head.js").read_text(encoding="utf-8")
tail = (ios / "web" / "app-widget.js").read_text(encoding="utf-8")
csp = re.search(r'<meta http-equiv="Content-Security-Policy"[^>]*>', html)
must(csp, "не найдена политика безопасности")
html = html[:csp.end()] + f"<!-- сайт {sha[:7]} внутри приложения --><script>{head}</script>" + html[csp.end():]
i = html.rfind("</body>")
must(i > 0, "не найден </body>")
html = html[:i] + f"<script>{tail}</script>" + html[i:]
(out / "index.html").write_text(html, encoding="utf-8")

shutil.rmtree(out / "images")   # уже внутри страницы; картинки лендинга приложению не нужны
size = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
build = re.search(r'const BUILD = "(\d+)"', html).group(1)
print(f"Внутри приложения: сборка сайта {build} (коммит {sha[:7]}), {size / 1e6:.1f} МБ")
