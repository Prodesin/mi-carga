#!/usr/bin/env python3
"""Capturas con Playwright (datos de demo: ?demo=1, no escribe en el almacenamiento real).
Uso: python3 -m http.server 8790 (en la raíz del proyecto) y luego python3 tools/shots.py [URL]"""
import sys, json
from playwright.sync_api import sync_playwright
OUT = "/workspace/mi-carga-capturas/"
URL = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8790/") + "?demo=1"
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
SIZES = [("exterior", 466, 678), ("exterior-h", 678, 466), ("interior", 951, 669), ("interior-v", 669, 951), ("iphone", 390, 844)]
TABS = ["cargas", "resumen", "comparar", "ajustes"]
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"], headless=True)
    for scheme in ["light", "dark"]:
        ctx = b.new_context(viewport={"width": 466, "height": 678}, device_scale_factor=2, user_agent=UA, locale="es-ES", timezone_id="Europe/Madrid", color_scheme=scheme, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(f"pageerror {e}"))
        pg.on("console", lambda m: errs.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        pg.goto(URL, wait_until="networkidle"); pg.wait_for_timeout(600)
        for name, w, h in SIZES:
            if scheme == "dark" and name not in ("exterior", "interior"): continue
            pg.set_viewport_size({"width": w, "height": h}); pg.wait_for_timeout(300)
            for a in TABS:
                if scheme == "dark" and a not in ("cargas", "resumen"): continue
                if name in ("interior-v", "exterior-h", "iphone") and a not in ("cargas", "resumen"): continue
                pg.click(f"#tab-{a}"); pg.wait_for_timeout(400)
                pg.evaluate("window.scrollTo(0,0)")
                ov = pg.evaluate("()=>document.documentElement.scrollWidth-window.innerWidth")
                if ov > 0: errs.append(f"{name} {a} {scheme} desborde horizontal {ov}")
                sfx = "" if scheme == "light" else "-oscuro"
                pg.screenshot(path=f"{OUT}{name}-{w}x{h}-{a}{sfx}.png")
            if scheme == "light" and name in ("exterior", "interior", "iphone"):
                pg.click("#tab-cargas"); pg.click("#btn-nueva"); pg.wait_for_timeout(400)
                pg.fill("input[inputmode=decimal] >> nth=0", "40")
                pg.locator("input[type=time]").nth(0).fill("22:00"); pg.locator("input[type=time]").nth(1).fill("06:00")
                pg.locator(".preview").scroll_into_view_if_needed(); pg.wait_for_timeout(300)
                pg.screenshot(path=f"{OUT}{name}-{w}x{h}-formulario.png")
                pg.locator("#btn-guardar-carga").evaluate("e=>e.closest('dialog').close()")
                pg.click("#tab-cargas")
        ctx.close()
    b.close()
print("ERRORES:", json.dumps(errs, ensure_ascii=False, indent=1))
