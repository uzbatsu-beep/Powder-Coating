"""Actual Chromium entry-point regression. Requires Python Playwright and Chromium.
Run: CHROMIUM=/path/to/chromium python tests/p1_browser.py
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parent.parent / "PowderCoating.html").as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium"), args=["--no-sandbox"])
    for theme in ("dark", "light"):
        context = browser.new_context(viewport={"width": 768, "height": 900})
        context.route("https://**", lambda route: route.abort())
        page = context.new_page()
        def open_module(anchor):
            page.goto(URL + anchor, wait_until="domcontentloaded", timeout=120000)
            page.wait_for_selector("section.module", state="attached")
            page.evaluate("(theme)=>document.body.classList.toggle('light', theme==='light')", theme)
        def value(selector, value):
            page.locator(selector).fill(value)
        open_module("#p1-m6")
        value("#rnC", "18")
        value("#rnT", "40")
        assert "горячая" in page.locator("#rnB").inner_text()
        value("#rnT", "")
        assert not page.locator("#rnB .b-good").count()
        assert page.locator("#rnS").inner_text() == "—"
        value("#rnT", "22")
        assert page.locator("#rnB .b-good").count() == 1
        value("#rnC", "")
        assert page.locator("#rnS").inner_text() == "—"
        assert not page.locator("#rnB .b-good").count()
        value("#rnC", "18")
        assert page.locator("#rnB .b-good").count() == 1
        open_module("#p2-m13")
        for selector, v in (("#cvL","18"),("#cvP","0.6"),("#cvV","1.5")):
            value(selector, v)
        assert "12,0" in page.locator("#cvT").inner_text()
        assert "150" in page.locator("#cvN").inner_text()
        page.locator("#cuTake").click()
        assert page.locator("#cuT").input_value() == "12"
        value("#cuT", "30")
        value("#cvV", "")
        assert all(page.locator(sel).inner_text().startswith("—") for sel in ["#cvT","#cvN"])
        assert page.locator("#cuTake").is_disabled()
        page.locator("#cuTake").evaluate("(el)=>el.dispatchEvent(new MouseEvent('click',{bubbles:true}))")
        assert page.locator("#cuT").input_value() == "30"
        page.wait_for_timeout(300)
        page.reload(wait_until="domcontentloaded", timeout=120000)
        assert page.locator("#cvV").input_value() == ""
        assert page.locator("#cuTake").is_disabled()
        assert page.locator("#cuT").input_value() == "30"
        value("#cvV", "1.2")
        page.locator("#cuTake").click()
        assert page.locator("#cuT").input_value() == "15"
        open_module("#p4-m21")
        page.locator("#ckReset").focus()
        for i in range(11):
            page.keyboard.press("Tab")
            check = page.locator(f'input[data-ck="ck{i}"]')
            assert check.evaluate("(el)=>document.activeElement===el"), f"Tab failed at {i}"
            assert check.evaluate("(el)=>getComputedStyle(el.nextElementSibling).outlineStyle") != "none"
            page.keyboard.press("Space")
            assert check.is_checked()
        assert "11 из 11" in page.locator("#ckCnt").inner_text()
        assert "Запуск подтверждён" in page.locator("#ckDone").inner_text()
        page.reload(wait_until="domcontentloaded", timeout=120000)
        assert "11 из 11" in page.locator("#ckCnt").inner_text()
        page.locator("#ckReset").click()
        assert "0 из 11" in page.locator("#ckCnt").inner_text()
        print(f"PASS {theme}: M6, M13→M12 incl reload, M21 all 11 Tab/Space + visible focus + persistence/reset")
        context.close()
    browser.close()
