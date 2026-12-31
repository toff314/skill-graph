from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    pg = b.new_page(viewport={"width":1440,"height":900})
    pg.goto("http://localhost:19090/login")
    print(pg.title())
    print(pg.inner_text("body")[:200])
    b.close()
