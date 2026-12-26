#!/usr/bin/env python3
"""Собрать web/fonts.css: шрифты сайта внутри приложения, без Google Fonts.

Запускать, только если на сайте сменилась ссылка на шрифты (bundle_site.py об этом скажет):
    python3 ios-app/web/fetch_fonts.py <путь к index.html сайта>
"""
import base64, pathlib, re, sys, urllib.request

UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1")
KEEP = {"cyrillic", "latin"}
here = pathlib.Path(__file__).resolve().parent


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
        return r.read()


html = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
href = re.search(r'<link rel="stylesheet" href="(https://fonts\.googleapis\.com/[^"]+)">', html).group(1)
css = get(href.replace("&amp;", "&")).decode()
seen, out = {}, []
# Google отдаёт один файл на несколько толщин переменного шрифта: сводим их в одно правило с диапазоном.
for subset, body in re.findall(r"/\* ([\w-]+) \*/\s*@font-face \{(.*?)\}", css, re.S):
    if subset not in KEEP:
        continue
    p = dict(re.findall(r"([\w-]+):\s*(.*?);", body, re.S))
    url = re.search(r"url\((.*?)\)", p["src"]).group(1)
    w = [int(x) for x in p["font-weight"].split()]
    item = seen.setdefault((url, p["font-family"], p["unicode-range"]), [])
    item += w
for (url, family, rng), w in seen.items():
    data = get(url)
    weight = f"{min(w)} {max(w)}" if min(w) != max(w) else str(w[0])
    out.append(f"@font-face{{font-family:{family};font-style:normal;font-weight:{weight};font-display:swap;"
               f"src:url(data:font/woff2;base64,{base64.b64encode(data).decode()}) format('woff2');unicode-range:{rng}}}")
    print(f"{family} {weight}: {len(data) // 1024} КБ")
(here / "fonts.css").write_text(f"/* {href} */\n" + "\n".join(out) + "\n", encoding="utf-8")
