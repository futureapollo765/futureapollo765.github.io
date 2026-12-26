"""Export the two public Scratch studio lists for the static portfolio."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import tempfile

import refresh_scratch as scratch


FOLLOWING = f"https://scratch.mit.edu/users/{scratch.USER}/studios_following/"


class FollowingPage(HTMLParser):
    """Read the public count and title links. Ignore thumbnail links and profile data."""

    def __init__(self):
        super().__init__()
        self.heading = ""
        self.in_heading = False
        self.studio_id = None
        self.rows = {}
        self.pages = set()

    def handle_starttag(self, tag, attrs):
        if tag == "h2":
            self.in_heading = True
        if tag == "a":
            href = dict(attrs).get("href") or ""
            match = re.fullmatch(r"/studios/([1-9]\d*)/?", href)
            self.studio_id = int(match[1]) if match else None
            self.title = ""
            page = re.fullmatch(r"\?page=(\d+)", href)
            if page:
                self.pages.add(int(page[1]))

    def handle_data(self, text):
        if self.in_heading:
            self.heading += text
        if self.studio_id:
            self.title += text

    def handle_endtag(self, tag):
        if tag == "h2":
            self.in_heading = False
        if tag == "a" and self.studio_id:
            if self.title.strip():
                self.rows[self.studio_id] = self.title.strip()
            self.studio_id = None

    def count(self):
        match = re.search(r"Studios I Follow\s*\(([\d,]+)\)", self.heading)
        if not match or scratch.USER not in self.heading:
            raise ValueError("Unrecognized Scratch following page")
        return int(match[1].replace(",", ""))


def following():
    # The API's following/studios/projects feed lists projects, not memberships.
    rows = {}
    page = 1
    expected = None
    while True:
        document = FollowingPage()
        document.feed(scratch.fetch(FOLLOWING + (f"?page={page}" if page > 1 else "")).decode())
        document.close()
        count = document.count()
        if expected is not None and count != expected:
            raise ValueError("Scratch following count changed during refresh")
        expected = count
        before = len(rows)
        rows.update(document.rows)
        if len(rows) == expected:
            return rows
        if len(rows) > expected or len(rows) == before or page + 1 not in document.pages:
            raise ValueError(f"Incomplete Scratch following list ({len(rows)} of {expected})")
        page += 1


def curating():
    rows = {}
    for row in scratch.listing("studios/curate"):
        studio_id, title = row["id"], row["title"]
        if (type(studio_id) is not int or studio_id <= 0 or
                not isinstance(title, str) or not title.strip() or
                row.get("public") is not True or row.get("visibility") != "visible"):
            raise ValueError("Invalid or unavailable public Scratch studio")
        rows[studio_id] = row
    return rows


def cover(studio_id, staging):
    # Scratch's .png URL can serve the original JPEG or GIF as well.
    data = scratch.fetch(f"https://cdn2.scratch.mit.edu/get_image/gallery/{studio_id}_340x220.png")
    if data.startswith(b"\x89PNG\r\n\x1a\n") and data.endswith(bytes.fromhex("49454e44ae426082")):
        extension = "png"
    elif data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9"):
        extension = "jpg"
    elif data.startswith((b"GIF87a", b"GIF89a")) and data.endswith(b";"):
        extension = "gif"
    else:
        raise ValueError(f"Invalid studio cover for {studio_id}")
    name = f"{studio_id}.{extension}"
    (staging / name).write_bytes(data)
    revision = hashlib.sha256(data).hexdigest()[:12]
    return f"./assets/studios/{name}?v={revision}"


def main():
    followed, curated = following(), curating()
    # Preserve each list's order and share one image per studio across both.
    titles = {**followed, **{key: row["title"].strip() for key, row in curated.items()}}
    # Scratch exposes the current host, not a history of ownership transfers.
    # Do not attribute other hosts' studios to this portfolio.
    profile = json.loads(scratch.fetch(f"{scratch.API}/users/{scratch.USER}"))
    if profile.get("username", "").casefold() != scratch.USER.casefold() or type(profile.get("id")) is not int:
        raise ValueError("Unexpected Scratch account for studio milestones")
    assets = scratch.ROOT / "assets" / "studios"
    catalog = scratch.ROOT / "scratch-studios.js"
    with tempfile.TemporaryDirectory(prefix=".studio-sync-", dir=scratch.ROOT) as directory:
        staging = Path(directory)
        with ThreadPoolExecutor(max_workers=4) as pool:
            images = pool.map(lambda key: cover(key, staging), titles)
            items = [{"id": key, "title": titles[key], "thumbnail": image}
                     for key, image in zip(titles, images)]
        for item in items:
            studio = curated.get(item["id"])
            if studio and studio.get("host") == profile["id"]:
                date = scratch.timestamp_at(studio.get("history") or {}, "created")
                if date:
                    item["createdAt"] = date
        snapshot = {"following": list(followed), "curating": list(curated), "items": items}
        source = scratch.PREFIX + json.dumps(snapshot, ensure_ascii=False, indent=2) + ";\n"
        (staging / catalog.name).write_text(source, encoding="utf-8")
        assets.mkdir(parents=True, exist_ok=True)
        used = {item["thumbnail"].split("?")[0].split("/")[-1] for item in items}
        for name in used:
            os.replace(staging / name, assets / name)
        os.replace(staging / catalog.name, catalog)
    for path in assets.iterdir():
        if path.suffix in {".png", ".jpg", ".gif"} and path.stem.isdecimal() and path.name not in used:
            path.unlink()
    print(f"Refreshed {len(followed)} followed and {len(curated)} curated studios with {len(items)} covers.")


if __name__ == "__main__":
    main()
