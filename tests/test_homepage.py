import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.fragments = []
        self.styles = []
        self.has_title = False

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if tag == "title":
            self.has_title = True
        if data.get("id"):
            self.ids.add(data["id"])
        if tag == "a" and data.get("href", "").startswith("#") and len(data["href"]) > 1:
            self.fragments.append(data["href"][1:])
        if tag == "link" and data.get("rel") == "stylesheet":
            self.styles.append(data["href"])


class PortfolioTests(unittest.TestCase):
    def test_homepage_assets_and_navigation(self):
        page = Page()
        page.feed((ROOT / "index.html").read_text(encoding="utf-8"))
        self.assertTrue(page.has_title)
        for fragment in page.fragments:
            self.assertIn(fragment, page.ids)
        for href in page.styles:
            parsed = urlsplit(href)
            if not parsed.scheme and not parsed.netloc:
                self.assertTrue((ROOT / parsed.path.lstrip("/")).is_file(), href)
