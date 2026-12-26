"""Public membership, pagination, and studio snapshot integrity."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import refresh_scratch as scratch
import refresh_studios as studios


def page(count, *items, next_page=None):
    markup = f'<h2><a href="/users/{scratch.USER}/">{scratch.USER}</a> &raquo; Studios I Follow ({count})</h2>'
    for key, title in items:
        markup += (f'<a href="/studios/{key}/" class="image"><img></a>'
                   f'<span class="title"><a href="/studios/{key}/">{title}\n </a></span>')
    if next_page:
        markup += f'<a href="?page={next_page}">next &raquo;</a>'
    return markup.encode()


def studio(key, **changes):
    return {"id": key, "title": f"Studio {key}", "public": True, "visibility": "visible",
            "host": 123456, "history": {"created": "2024-01-01T00:30:00+01:00"}, "description": "not for export", **changes}


class StudioTests(unittest.TestCase):
    def test_following_checks_all_pages_and_unescapes_titles(self):
        pages = [page(3, (5, "A &amp; B"), (3, "Third"), next_page=2),
                 page(3, (2, "二"))]
        with patch.object(scratch, "fetch", side_effect=pages) as fetch:
            self.assertEqual(list(studios.following().items()), [(5, "A & B"), (3, "Third"), (2, "二")])
            self.assertEqual(fetch.call_args.args[0], studios.FOLLOWING + "?page=2")

    def test_missing_repeated_or_inconsistent_pages_fail_closed(self):
        first = page(2, (1, "One"), next_page=2)
        for pages in ([b"<html>Sign in</html>"], [page(2, (1, "One"))],
                      [first, first], [first, page(3, (2, "Two"))]):
            with self.subTest(pages=pages), patch.object(scratch, "fetch", side_effect=pages):
                with self.assertRaises(ValueError):
                    studios.following()
        with patch.object(scratch, "fetch", return_value=page(0)):
            self.assertEqual(studios.following(), {})

    def test_curating_uses_paginated_api_and_only_public_studios(self):
        pages = [json.dumps([studio(2), studio(3)]), json.dumps([studio(1)])]
        with patch.object(scratch, "PAGE_SIZE", 2), patch.object(scratch, "fetch", side_effect=pages) as fetch:
            self.assertEqual(list(studios.curating()), [2, 3, 1])
            self.assertIn("/studios/curate?limit=2&offset=2", fetch.call_args.args[0])
        for row in (studio(9, public=False), studio(9, visibility="hidden"), studio(-1), studio(1, title=" ")):
            with patch.object(scratch, "listing", return_value=[row]), self.assertRaises(ValueError):
                studios.curating()

    def test_snapshot_has_one_cover_per_id_and_survives_bad_download(self):
        first = page(2, (2, "Second"), (1, "First"))
        curated = json.dumps([studio(1), studio(3, host=54321)])
        images = {1: b"GIF89a...;", 2: b"\xff\xd8\xff...\xff\xd9",
                  3: b"\x89PNG\r\n\x1a\n..." + bytes.fromhex("49454e44ae426082")}

        def fetch(url):
            if url == studios.FOLLOWING:
                return first
            if url == f"{scratch.API}/users/{scratch.USER}":
                return json.dumps({"username": scratch.USER, "id": 123456})
            if "/studios/curate?" in url:
                return curated
            return images[int(url.split("/")[-1].split("_")[0])]

        with tempfile.TemporaryDirectory() as tmp, patch.object(scratch, "ROOT", Path(tmp)), \
                patch.object(scratch, "fetch", side_effect=fetch) as download:
            studios.main()
            self.assertEqual(download.call_count, 6)
            manifest = Path(tmp) / "scratch-studios.js"
            raw = manifest.read_text()
            data = json.loads(raw.removeprefix(scratch.PREFIX).rstrip(";\n"))
            self.assertEqual(data["following"], [2, 1])
            self.assertEqual(data["curating"], [1, 3])
            self.assertEqual([i["id"] for i in data["items"]], [2, 1, 3])
            for item in data["items"]:
                fields = {"id", "title", "thumbnail"}
                if item["id"] == 1:
                    fields.add("createdAt")
                    self.assertEqual(item["createdAt"], "2023-12-31T23:30:00.000Z")
                self.assertEqual(set(item), fields)
                cover = Path(tmp) / item["thumbnail"].split("?")[0]
                self.assertEqual(cover.read_bytes(), images[item["id"]])
            images[1] = b"GIF89a...changed;"
            images[2] = b"<html>unavailable</html>"
            with self.assertRaises(ValueError):
                studios.main()
            self.assertEqual(manifest.read_text(), raw)
            self.assertEqual((Path(tmp) / "assets/studios/1.gif").read_bytes(), b"GIF89a...;")
