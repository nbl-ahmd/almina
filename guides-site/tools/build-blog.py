#!/usr/bin/env python3
"""Build the Al Mina care & buying guides into static HTML.

    python3 tools/build-blog.py            # build into public/
    python3 tools/build-blog.py --serve    # build, then preview on http://localhost:8040

Inputs (paths relative to this site folder):
  guides.csv            the one list of guides: slug, group, title, description, heading.
                        Row order is the order on /guides; groups appear in order of first use.
  blog/<slug>/index.md  the guide body (no front matter; the heading comes from guides.csv)
  blog/<slug>/*.webp    the guide's images, referenced by file name from index.md
  assets/               font, logo and icons shared by every page

Outputs (public/ is rebuilt from scratch every time):
  public/<slug>.html, public/guides.html, public/sitemap.xml, public/robots.txt, public/llms.txt,
  public/img/<slug>/<image>, public/assets/...

Pages link to each other with clean URLs (/face-serums, /guides): the host must serve <name>.html for /<name>
(Vercel `cleanUrls`, Netlify and Cloudflare Pages do this by default; --serve does it locally).

Markdown: ## and ### headings, paragraphs, **bold**, *italic*, `code`, [links](url), ![images](file.webp),
- and 1. lists, | tables |, and three blocks:
  ::: products            one product per line:  ![Name](image.webp) /products/<path>
  ::: tip <title>         a green callout
  ::: warning <title>     an amber callout
  -> [Label](url)         a call-to-action button
Links that start with / and are not a guide go to the store (SITE); guide links stay relative.
Standard library only.
"""
from __future__ import annotations

import argparse
import json
import csv
import datetime as dt
import html
import http.server
import json
import math
import re
import shutil
import struct
import subprocess
import sys
import urllib.parse
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BLOG, ASSETS, OUT = ROOT / "blog", ROOT / "assets", ROOT / "public"
SITE = "https://alminapharmacy.com"
STORE_NAME = "Al Mina Pharmacy"
WHATSAPP = "971504825007"  # Al Jazeera Al Hamra branch: the number the storefront uses for WhatsApp.
PHONE, PHONE_DISPLAY = "+971504825007", "050 482 5007"
EMAIL = "info@alminapharmacy.com"  # The contact address the storefront's own Organization data gives.
# Top-level paths the storefront already owns: a guide slug must never shadow one.
RESERVED = {"about", "account", "admin", "api", "ar", "brands", "cart", "categories", "checkout", "collections", "contact",
            "feeds", "foundation", "guides", "health-guides", "map", "offers", "pages", "privacy", "productdetails",
            "products", "ras-al-khaimah", "receipt", "returns", "routines", "saved", "search", "sections", "shipping",
            "shop", "sitemap", "sitemaps", "terms", "unsubscribe", "img", "assets"}


class BuildError(Exception):
    pass


@dataclass
class Guide:
    slug: str
    group: str
    title: str
    description: str
    heading: str
    body: str = ""
    toc: list = field(default_factory=list)
    images: list = field(default_factory=list)  # (file, alt, width, height)
    words: int = 0
    updated: dt.date | None = None
    published: dt.date | None = None
    faq: list = field(default_factory=list)  # (question, answer as plain text)

    @property
    def path(self) -> str:
        return "/" + self.slug


# ── Guide list ──────────────────────────────────────────────────────────────────────────────

def load_guides() -> list[Guide]:
    with open(ROOT / "guides.csv", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    need = ["slug", "group", "title", "description", "heading"]
    if not rows or any(c not in rows[0] for c in need):
        raise BuildError(f"guides.csv needs the columns {', '.join(need)}")
    guides, seen = [], set()
    for n, row in enumerate(rows, start=2):
        where = f"guides.csv line {n}"
        if row.get(None):
            raise BuildError(f"{where}: too many columns; put any value that contains a comma in double quotes")
        g = Guide(**{k: (row[k] or "").strip() for k in need})
        if any(not getattr(g, k) for k in need):
            raise BuildError(f"{where}: every column needs a value")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", g.slug):
            raise BuildError(f"{where}: slug '{g.slug}' must be lower-case words joined by hyphens")
        if g.slug in RESERVED:
            raise BuildError(f"{where}: slug '{g.slug}' is already a storefront address")
        if g.slug in seen:
            raise BuildError(f"{where}: slug '{g.slug}' is listed twice")
        if not (BLOG / g.slug / "index.md").is_file():
            raise BuildError(f"{where}: blog/{g.slug}/index.md is missing")
        seen.add(g.slug)
        if len(g.title) > 65:
            warn(f"{g.slug}: title is {len(g.title)} characters; Google shows about 60")
        if not 70 <= len(g.description) <= 160:
            warn(f"{g.slug}: description is {len(g.description)} characters; aim for 70–160")
        guides.append(g)
    for folder in sorted(p.name for p in BLOG.iterdir() if p.is_dir()):
        if folder not in seen:
            warn(f"blog/{folder}/ is not in guides.csv, so it is not built")
    return guides


def warn(message: str) -> None:
    print(f"warning: {message}", file=sys.stderr)


def last_updated(path: Path) -> dt.date:
    """The last commit that touched the guide's folder; the folder's newest file time when it is uncommitted."""
    try:
        dirty = subprocess.run(["git", "status", "--porcelain", "--", str(path)], cwd=ROOT, capture_output=True,
                               text=True, timeout=10)
        if dirty.returncode == 0 and not dirty.stdout.strip():
            out = subprocess.run(["git", "log", "-1", "--format=%cs", "--", str(path)], cwd=ROOT,
                                 capture_output=True, text=True, timeout=10).stdout.strip()
            if out:
                return dt.date.fromisoformat(out)
    except (OSError, subprocess.SubprocessError):
        pass
    newest = max(p.stat().st_mtime for p in path.iterdir())
    return dt.date.fromtimestamp(newest)


def first_published(path: Path, fallback: dt.date) -> dt.date:
    """The commit that added the guide's index.md; the last-updated date while it is uncommitted."""
    try:
        out = subprocess.run(["git", "log", "--diff-filter=A", "--follow", "--format=%cs", "--", str(path)], cwd=ROOT,
                             capture_output=True, text=True, timeout=10).stdout.split()
        if out:
            return min(dt.date.fromisoformat(out[-1]), fallback)
    except (OSError, subprocess.SubprocessError):
        pass
    return fallback


# ── Images ──────────────────────────────────────────────────────────────────────────────────

def image_size(path: Path) -> tuple[int, int]:
    """Width and height from the file header (WebP, PNG, JPEG), so every <img> reserves its space."""
    data = path.read_bytes()
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        chunk = data[12:16]
        if chunk == b"VP8 ":
            w, h = struct.unpack("<HH", data[26:30])
            return w & 0x3FFF, h & 0x3FFF
        if chunk == b"VP8L":
            b = int.from_bytes(data[21:25], "little")
            return (b & 0x3FFF) + 1, ((b >> 14) & 0x3FFF) + 1
        if chunk == b"VP8X":
            return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:2] == b"\xff\xd8":
        i = 2
        while i < len(data):
            marker, length = data[i + 1], struct.unpack(">H", data[i + 2:i + 4])[0]
            if marker in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack(">HH", data[i + 5:i + 9])
                return w, h
            i += 2 + length
    raise BuildError(f"{path.relative_to(ROOT)}: not a WebP, PNG or JPEG image")


# ── Markdown ────────────────────────────────────────────────────────────────────────────────

def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


class Renderer:
    """A small Markdown renderer for the subset the guides use. Unknown syntax is printed as text, never dropped."""

    def __init__(self, guide: Guide, slugs: set[str]):
        self.guide, self.slugs, self.ids = guide, slugs, set()

    # inline
    def href(self, url: str) -> tuple[str, bool]:
        """Resolve a link; the flag says whether it leaves the guides (store or another site)."""
        if url.startswith("/"):
            path = url.split("#")[0].split("?")[0].strip("/")
            if path in self.slugs or path == "guides":
                if path in self.slugs and path != self.guide.slug and not (BLOG / path).is_dir():
                    raise BuildError(f"{self.guide.slug}: link to missing guide {url}")
                return url, False
            return SITE + url, False
        if url.startswith(("https://", "http://", "mailto:", "tel:", "#")):
            return url, not url.startswith(("#", SITE))
        raise BuildError(f"{self.guide.slug}: link '{url}' must start with /, https:// or #")

    def inline(self, text: str) -> str:
        out, pos = [], 0
        pattern = re.compile(r"`([^`]+)`|\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)")
        for m in pattern.finditer(text):
            out.append(html.escape(text[pos:m.start()], quote=False))
            code, strong, em, label, url = m.groups()
            if code is not None:
                out.append(f"<code>{html.escape(code)}</code>")
            elif strong is not None:
                out.append(f"<strong>{self.inline(strong)}</strong>")
            elif em is not None:
                out.append(f"<em>{self.inline(em)}</em>")
            else:
                target, external = self.href(url)
                rel = ' rel="noopener"' if external else ""
                out.append(f'<a href="{html.escape(target)}"{rel}>{self.inline(label)}</a>')
            pos = m.end()
        out.append(html.escape(text[pos:], quote=False))
        return "".join(out)

    def image(self, file: str, alt: str, cls: str = "", sizes: str = "(min-width: 900px) 220px, 45vw",
              eager: bool = False) -> str:
        src = BLOG / self.guide.slug / file
        if "/" in file or not src.is_file():
            raise BuildError(f"{self.guide.slug}: image '{file}' is not in blog/{self.guide.slug}/")
        if not alt.strip():
            raise BuildError(f"{self.guide.slug}: image '{file}' needs alt text")
        w, h = image_size(src)
        if file not in [i[0] for i in self.guide.images]:
            self.guide.images.append((file, alt, w, h))
        loading = 'fetchpriority="high"' if eager else 'loading="lazy"'
        return (f'<img{f" class={chr(34)}{cls}{chr(34)}" if cls else ""} src="/img/{self.guide.slug}/{html.escape(file)}" '
                f'alt="{html.escape(alt)}" width="{w}" height="{h}" sizes="{sizes}" decoding="async" {loading}>')

    # blocks
    def heading(self, level: int, text: str) -> str:
        base = slugify(text) or "section"
        anchor, n = base, 2
        while anchor in self.ids:
            anchor, n = f"{base}-{n}", n + 1
        self.ids.add(anchor)
        if level == 2:
            self.guide.toc.append((anchor, text))
            link = (f'<a class="anchor" href="#{anchor}" aria-label="Link to this section"><svg aria-hidden="true" viewBox="0 0 16 16">'
                    f'<path d="M6.5 9.5l3-3M7 4.5l.9-.9a2.5 2.5 0 013.5 3.5l-.9.9M9 11.5l-.9.9a2.5 2.5 0 01-3.5-3.5l.9-.9"/></svg></a>')
            return f'<h2 id="{anchor}">{self.inline(text)}{link}</h2>'
        return f'<h{level} id="{anchor}">{self.inline(text)}</h{level}>'

    def products(self, lines: list[str]) -> str:
        cards = []
        for line in lines:
            m = re.fullmatch(r"!\[([^\]]+)\]\(([^)\s]+)\)\s+(/products/\S+)", line.strip())
            if not m:
                raise BuildError(f"{self.guide.slug}: product line should be '![Name](image.webp) /products/…': {line}")
            name, file, url = m.groups()
            link = html.escape(SITE + url)
            cards.append(
                f'<li class="product"><a href="{link}">'
                f'<span class="product-well">{self.image(file, name)}</span>'
                f'<span class="product-name">{html.escape(name)}</span>'
                f'<span class="product-cta">View product<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg></span>'
                f"</a></li>")
        return f'<ul class="products" role="list">{"".join(cards)}</ul>'

    def callout(self, kind: str, title: str, lines: list[str]) -> str:
        icon = {"tip": "M8 1.5a5 5 0 0 0-3 9v2h6v-2a5 5 0 0 0-3-9zM6 14.5h4",
                "warning": "M8 2l6.5 11.5h-13zM8 6.5v3.5M8 11.8v.2"}[kind]
        head = f'<p class="callout-title">{self.inline(title)}</p>' if title else ""
        return (f'<aside class="callout callout-{kind}"><svg aria-hidden="true" viewBox="0 0 16 16"><path d="{icon}"/></svg>'
                f'<div>{head}{self.blocks(lines)}</div></aside>')

    def table(self, lines: list[str]) -> str:
        rows = [[c.strip() for c in line.strip().strip("|").split("|")] for line in lines]
        if len(rows) < 2 or not all(re.fullmatch(r":?-{3,}:?", c) for c in rows[1]):
            return "".join(f"<p>{self.inline(line)}</p>" for line in lines)
        head = "".join(f'<th scope="col">{self.inline(c)}</th>' for c in rows[0])
        # data-label lets a phone show each row as a small card: the column name beside every value.
        body = "".join("<tr>" + "".join(
            (f'<th scope="row">{self.inline(c)}</th>' if i == 0 else f'<td data-label="{html.escape(rows[0][i], quote=True)}">{self.inline(c)}</td>')
            for i, c in enumerate(r)) + "</tr>" for r in rows[2:])
        return f'<div class="table-wrap" tabindex="0" role="region" aria-label="Table"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'

    def blocks(self, lines: list[str]) -> str:
        out, i = [], 0
        while i < len(lines):
            line = lines[i]
            s = line.strip()
            if not s:
                i += 1
                continue
            if s.startswith(":::"):
                kind, _, title = s[3:].strip().partition(" ")
                j = i + 1
                while j < len(lines) and lines[j].strip() != ":::":
                    j += 1
                if j == len(lines):
                    raise BuildError(f"{self.guide.slug}: '{s}' is never closed with :::")
                inner = [x for x in lines[i + 1:j] if x.strip()] if kind == "products" else lines[i + 1:j]
                if kind == "products":
                    out.append(self.products(inner))
                elif kind in ("tip", "warning"):
                    out.append(self.callout(kind, title, inner))
                else:
                    raise BuildError(f"{self.guide.slug}: unknown block '::: {kind}'")
                i = j + 1
            elif m := re.fullmatch(r"(#{2,3})\s+(.+)", s):
                out.append(self.heading(len(m.group(1)), m.group(2)))
                i += 1
            elif s.startswith("# "):
                raise BuildError(f"{self.guide.slug}: don't use '# ' in index.md; the page heading comes from guides.csv")
            elif m := re.fullmatch(r"->\s*\[([^\]]+)\]\(([^)\s]+)\)", s):
                target, _ = self.href(m.group(2))
                out.append(f'<p class="cta"><a class="button" href="{html.escape(target)}">{self.inline(m.group(1))}'
                           f'<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg></a></p>')
                i += 1
            elif m := re.fullmatch(r"!\[([^\]]*)\]\(([^)\s]+)\)", s):
                out.append(f'<figure>{self.image(m.group(2), m.group(1), sizes="(min-width: 900px) 680px, 100vw")}'
                           f"<figcaption>{html.escape(m.group(1))}</figcaption></figure>")
                i += 1
            elif s.startswith("|"):
                j = i
                while j < len(lines) and lines[j].strip().startswith("|"):
                    j += 1
                out.append(self.table(lines[i:j]))
                i = j
            elif re.match(r"([-*]|\d+\.)\s", s):
                ordered = bool(re.match(r"\d+\.", s))
                items, j = [], i
                while j < len(lines) and (m := re.match(r"\s*(?:[-*]|\d+\.)\s+(.*)", lines[j])):
                    if bool(re.match(r"\s*\d+\.", lines[j])) != ordered:
                        break
                    items.append(m.group(1))
                    j += 1
                tag = "ol" if ordered else "ul"
                out.append(f"<{tag}>" + "".join(f"<li>{self.inline(x)}</li>" for x in items) + f"</{tag}>")
                i = j
            elif s.startswith("> "):
                j = i
                while j < len(lines) and lines[j].strip().startswith(">"):
                    j += 1
                out.append("<blockquote>" + self.blocks([x.strip()[1:].strip() for x in lines[i:j]]) + "</blockquote>")
                i = j
            else:
                para, j = [], i
                while j < len(lines) and lines[j].strip() and not re.match(r"\s*(#{2,3}\s|:::|->|\||[-*]\s|\d+\.\s|> |!\[)", lines[j]):
                    para.append(lines[j].strip())
                    j += 1
                out.append(f"<p>{self.inline(' '.join(para))}</p>")
                i = j
        return "".join(out)


FAQ_HEADING = re.compile(r"##\s+(?:common questions|frequently asked questions|faqs?|questions)\s*", re.I)


def plain_text(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def faq_entries(guide: Guide, lines: list[str], slugs: set[str]) -> list[tuple[str, str]]:
    """Questions (###) and answers inside the guide's '## Common questions' section, for FAQPage data.
    The section is on the page as well, so the structured data only repeats what readers see."""
    start = next((i for i, line in enumerate(lines) if FAQ_HEADING.fullmatch(line.strip())), None)
    if start is None:
        return []
    end = next((i for i in range(start + 1, len(lines)) if re.match(r"##\s|->\s*\[", lines[i].strip())), len(lines))
    entries, question, answer = [], None, []

    def close() -> None:
        if question is None:
            return
        # Render with a throwaway guide, so answers don't add headings or images to the real page's records.
        text = plain_text(Renderer(Guide(guide.slug, "", "", "", ""), slugs).blocks(answer))
        if not text:
            raise BuildError(f"{guide.slug}: the question '{question}' has no answer")
        entries.append((question, text))

    for line in lines[start + 1:end]:
        if m := re.fullmatch(r"###\s+(.+)", line.strip()):
            close()
            question, answer = plain_text(Renderer(Guide(guide.slug, "", "", "", ""), slugs).inline(m.group(1))), []
        elif question is not None:
            answer.append(line)
        elif line.strip():
            raise BuildError(f"{guide.slug}: text in 'Common questions' must sit under a ### question")
    close()
    if not entries:
        raise BuildError(f"{guide.slug}: 'Common questions' has no ### questions")
    return entries


FAQ_SECTION = re.compile(r'(<h2 id="[^"]*">(?:common questions|frequently asked questions|faqs?|questions)(?:<a [^>]*>.*?</a>)?</h2>)(.*?)(?=<p class="cta">|<h2 |\Z)',
                         re.S | re.I)


def accordion(body: str) -> str:
    """Turn the FAQ section's questions into native <details> rows. The answers stay in the page, so FAQPage data matches."""
    def build(match: re.Match) -> str:
        parts = re.split(r'<h3 id="[^"]*">(.*?)</h3>', match.group(2), flags=re.S)
        rows = "".join(f'<details class="faq"><summary>{q}</summary><div class="faq-a">{a}</div></details>'
                       for q, a in zip(parts[1::2], parts[2::2]))
        return f'{match.group(1)}<div class="faq-list">{rows}</div>' if rows else match.group(0)
    return FAQ_SECTION.sub(build, body, count=1)


def render_guide(guide: Guide, slugs: set[str]) -> None:
    text = (BLOG / guide.slug / "index.md").read_text(encoding="utf-8")
    lines = text.splitlines()
    guide.body = accordion(Renderer(guide, slugs).blocks(lines))
    guide.faq = faq_entries(guide, lines, slugs)
    if not guide.faq:
        warn(f"{guide.slug}: no '## Common questions' section, so the page has no FAQPage data")
    guide.words = len(re.findall(r"\w+", re.sub(r"<[^>]+>", " ", guide.body)))
    guide.updated = last_updated(BLOG / guide.slug)
    guide.published = first_published(BLOG / guide.slug / "index.md", guide.updated)
    if len(guide.toc) < 2:
        warn(f"{guide.slug}: fewer than two ## sections, so the page has no table of contents")
    used = {i[0] for i in guide.images}
    for extra in sorted(p.name for p in (BLOG / guide.slug).iterdir() if p.suffix.lower() in {".webp", ".png", ".jpg", ".jpeg"}):
        if extra not in used:
            warn(f"blog/{guide.slug}/{extra} is not used in index.md")


# ── Page template ───────────────────────────────────────────────────────────────────────────

CSS = (Path(__file__).resolve().parent / "blog.css").read_text(encoding="utf-8")
ARROW = '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg>'
WHATSAPP_ICON = ('<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>')


def esc(value: str) -> str:
    return html.escape(value, quote=True)


def json_ld(data: dict) -> str:
    return '<script type="application/ld+json">' + json.dumps(data, ensure_ascii=False).replace("</", "<\\/") + "</script>"


SPY = ('<script>(function(){var l=[].slice.call(document.querySelectorAll(".toc a"));'
       'if(!l.length||!("IntersectionObserver"in window))return;var m={};l.forEach(function(a){m[a.hash.slice(1)]=a});'
       'var o=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){l.forEach(function(a){a.removeAttribute("aria-current")});'
       'm[e.target.id].setAttribute("aria-current","true")}})},{rootMargin:"-84px 0px -65% 0px"});'
       'Object.keys(m).forEach(function(i){var h=document.getElementById(i);h&&o.observe(h)})})()</script>')


def page(*, path: str, title: str, description: str, body: str, data: list[dict], og_image: str | None = None,
         og_type: str = "website", reading: bool = False) -> str:
    url = SITE + path
    image = og_image or SITE + "/assets/logo.webp"
    return f"""<!doctype html>
<html lang="en-AE" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(description)}">
<link rel="canonical" href="{esc(url)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#ffffff">
<meta property="og:site_name" content="{STORE_NAME}">
<meta property="og:type" content="{og_type}">
<meta property="og:locale" content="en_AE">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(description)}">
<meta property="og:url" content="{esc(url)}">
<meta property="og:image" content="{esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/Manrope.woff2" crossorigin>
<style>{CSS}</style>
{"".join(json_ld(d) for d in data)}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="bar">
    <a class="logo" href="{SITE}/" aria-label="{STORE_NAME} home"><img src="/assets/logo.webp" alt="" width="140" height="46"></a>
    <nav aria-label="Main">
      <ul role="list">
        <li><a href="{SITE}/categories">Shop</a></li>
        <li><a href="{SITE}/offers">Offers</a></li>
        <li><a href="/guides"{' aria-current="page"' if path == "/guides" else ""}>Guides</a></li>
        <li class="wide"><a href="{SITE}/ras-al-khaimah">Branches</a></li>
      </ul>
    </nav>
    <a class="pill" href="https://wa.me/{WHATSAPP}" rel="noopener">{WHATSAPP_ICON}<span>Ask a pharmacist</span></a>
  </div>
  {'<div class="progress" aria-hidden="true"></div>' if reading else ""}
</header>
<main id="main">
{body}
</main>
<footer class="site-footer">
  <div class="footer-inner">
    <div>
      <p class="footer-name">{STORE_NAME}</p>
      <p>Four branches in Ras Al Khaimah with online ordering and delivery.</p>
      <p><a href="tel:{PHONE}"><bdi dir="ltr">{PHONE_DISPLAY}</bdi></a> · <a href="https://wa.me/{WHATSAPP}" rel="noopener">WhatsApp</a></p>
    </div>
    <ul role="list">
      <li><a href="{SITE}/categories">All categories</a></li>
      <li><a href="{SITE}/brands">Brands</a></li>
      <li><a href="/guides">Care &amp; buying guides</a></li>
      <li><a href="{SITE}/ras-al-khaimah">Our branches</a></li>
      <li><a href="{SITE}/contact">Contact</a></li>
    </ul>
    <ul role="list">
      <li><a href="{SITE}/shipping">Delivery</a></li>
      <li><a href="{SITE}/returns">Returns</a></li>
      <li><a href="{SITE}/privacy">Privacy</a></li>
      <li><a href="{SITE}/terms">Terms</a></li>
    </ul>
  </div>
  <p class="footer-note">Guides are general information, not a diagnosis or a substitute for advice from your doctor or pharmacist.</p>
</footer>
{SPY if reading else ""}
</body>
</html>
"""


def nice_date(d: dt.date) -> str:
    return f"{d.day} {d.strftime('%B %Y')}"


LOGO = {"@type": "ImageObject", "url": SITE + "/logo.png", "width": 2789, "height": 910}


def organization() -> dict:
    """The company, under the same @id the storefront's home page gives it, so search engines join the two."""
    return {"@type": ["Organization", "Pharmacy"], "@id": SITE + "/#organization", "name": STORE_NAME, "url": SITE,
            "logo": LOGO, "telephone": PHONE, "email": EMAIL,
            "address": {"@type": "PostalAddress", "addressLocality": "Ras Al Khaimah", "addressRegion": "Ras Al Khaimah",
                        "addressCountry": "AE"},
            "areaServed": {"@type": "AdministrativeArea", "name": "Ras Al Khaimah"}}


def breadcrumbs(items: list[tuple[str, str]]) -> dict:
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": n, "name": name, "item": SITE + path} for n, (name, path) in enumerate(items, 1)]}


def card(g: Guide, level: str = "h3", show_group: bool = True) -> str:
    cover = g.images[0] if g.images else None
    img = (f'<span class="card-well"><img src="/img/{g.slug}/{esc(cover[0])}" alt="" width="{cover[2]}" height="{cover[3]}" '
           f'loading="lazy" decoding="async"></span>') if cover else ""
    minutes = max(1, math.ceil(g.words / 220))
    chip = f'<span class="chip">{esc(g.group)}</span>' if show_group else ""
    return (f'<li class="card"><a href="{g.path}">{img}<span class="card-text">'
            f'{chip}<{level} class="card-title">{esc(g.heading)}</{level}>'
            f'<span class="card-desc">{esc(g.description)}</span>'
            f'<span class="card-meta">{minutes} min read {ARROW}</span></span></a></li>')


def guide_page(g: Guide, guides: list[Guide]) -> str:
    minutes = max(1, math.ceil(g.words / 220))
    related = [x for x in guides if x.group == g.group and x is not g] + [x for x in guides if x.group != g.group]
    toc = "".join(f'<li><a href="#{a}">{esc(t)}</a></li>' for a, t in g.toc)
    toc_html = (f'<details class="toc" open><summary>On this page</summary><ol role="list">{toc}</ol></details>'
                # Open beside the article on wide screens; folded on phones so the guide starts on the first screen.
                '<script>matchMedia("(max-width:999px)").matches&&document.currentScript.previousElementSibling.removeAttribute("open")</script>'
                if len(g.toc) >= 2 else "")
    cover = g.images[0] if g.images else None
    image_url = f"{SITE}/img/{g.slug}/{cover[0]}" if cover else None
    url = SITE + g.path
    posting = {
        "@context": "https://schema.org", "@type": "BlogPosting", "@id": url + "#article", "url": url,
        "mainEntityOfPage": {"@type": "WebPage", "@id": url},
        "headline": g.heading[:110], "description": g.description, "inLanguage": "en-AE",
        "articleSection": g.group, "wordCount": g.words,
        "datePublished": g.published.isoformat(), "dateModified": g.updated.isoformat(),
        "author": organization(), "publisher": organization(),
        "isPartOf": {"@id": SITE + "/guides#blog"},
        **({"image": [SITE + f"/img/{g.slug}/{i[0]}" for i in g.images]} if g.images else {}),
    }
    data = [posting, breadcrumbs([("Home", "/"), ("Guides", "/guides"), (g.heading, g.path)])]
    if g.faq:
        data.append({"@context": "https://schema.org", "@type": "FAQPage", "@id": url + "#faq", "url": url,
                     "mainEntity": [{"@type": "Question", "name": q,
                                     "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in g.faq]})
    share = "https://wa.me/?text=" + urllib.parse.quote(f"{g.heading} {url}")
    ask = (f'<div class="ask"><p class="ask-title">Not sure what to choose?</p>'
           f'<p>Our pharmacists can help you pick, by WhatsApp or phone.</p>'
           f'<a class="button button-small" href="https://wa.me/{WHATSAPP}" rel="noopener">{WHATSAPP_ICON}WhatsApp us</a>'
           f'<a class="ask-phone" href="tel:{PHONE}">or call <bdi dir="ltr">{PHONE_DISPLAY}</bdi></a></div>')
    body = f"""<nav class="crumbs" aria-label="Breadcrumb"><ol role="list">
  <li><a href="{SITE}/">Home</a></li><li><a href="/guides">Guides</a></li><li><a href="/guides#{slugify(g.group)}">{esc(g.group)}</a></li>
</ol></nav>
<div class="guide">
  <header class="guide-head">
    <h1>{esc(g.heading)}</h1>
    <p class="lead">{esc(g.description)}</p>
    <p class="meta"><span>{minutes} min read</span><span aria-hidden="true">·</span><span>Updated <time datetime="{g.updated.isoformat()}">{nice_date(g.updated)}</time></span><span aria-hidden="true">·</span><span>By the {STORE_NAME} team</span></p>
    <a class="share" href="{esc(share)}" rel="noopener">{WHATSAPP_ICON}Share on WhatsApp</a>
  </header>
  <aside class="guide-side">{toc_html}
    {ask}
  </aside>
  <article class="prose">{g.body}
    <p class="disclaimer">This guide is general information, not a diagnosis. Read the label, and ask your doctor or one of our pharmacists if you are pregnant, take regular medicines or have a health condition.</p>
  </article>
  {ask.replace('class="ask"', 'class="ask ask-end"', 1)}
</div>
<section class="related" aria-labelledby="related-title">
  <h2 id="related-title">More guides</h2>
  <ul class="cards" role="list">{"".join(card(x) for x in related[:3])}</ul>
  <p><a class="text-link" href="/guides">All care &amp; buying guides {ARROW}</a></p>
</section>"""
    return page(path=g.path, title=g.title, description=g.description, body=body, og_type="article", og_image=image_url,
                data=data, reading=True)


def groups_of(guides: list[Guide]) -> dict[str, list[Guide]]:
    groups: dict[str, list[Guide]] = {}
    for g in guides:
        groups.setdefault(g.group, []).append(g)
    return groups


def index_page(guides: list[Guide]) -> str:
    groups = groups_of(guides)
    jump = "".join(f'<li><a class="chip chip-link" href="#{slugify(name)}">{esc(name)} <span>{len(items)}</span></a></li>'
                   for name, items in groups.items())
    sections = "".join(
        f'<section class="group" aria-labelledby="{slugify(name)}"><h2 id="{slugify(name)}">{esc(name)}</h2>'
        f'<ul class="cards" role="list">{"".join(card(g, show_group=False) for g in items)}</ul></section>'
        for name, items in groups.items())
    title, description = "Care & Buying Guides | Al Mina Pharmacy", (
        "Buying guides from the Al Mina Pharmacy team for skincare, sun care, eye care and sports nutrition, "
        "with products you can order in Ras Al Khaimah.")
    collection = {
        "@context": "https://schema.org", "@type": "CollectionPage", "@id": SITE + "/guides", "name": "Care & buying guides",
        "isPartOf": {"@id": SITE + "/#website"},
        "description": description, "url": SITE + "/guides", "inLanguage": "en-AE", "publisher": organization(),
        "mainEntity": {"@type": "ItemList", "numberOfItems": len(guides), "itemListElement": [
            {"@type": "ListItem", "position": n, "url": SITE + g.path, "name": g.heading} for n, g in enumerate(guides, 1)]},
    }
    body = f"""<nav class="crumbs" aria-label="Breadcrumb"><ol role="list"><li><a href="{SITE}/">Home</a></li><li aria-current="page">Guides</li></ol></nav>
<header class="hub-head">
  <h1>Care &amp; buying guides</h1>
  <p class="lead">Plain-language guides to what each product does, how to use it and which one suits you, with products you can order from Al Mina Pharmacy.</p>
  <ul class="jump" role="list" aria-label="Topics">{jump}</ul>
</header>
{sections}"""
    blog = {"@context": "https://schema.org", "@type": "Blog", "@id": SITE + "/guides#blog", "url": SITE + "/guides",
            "name": "Al Mina Pharmacy care & buying guides", "description": description, "inLanguage": "en-AE",
            "isPartOf": {"@id": SITE + "/#website"}, "author": organization(), "publisher": organization(),
            "blogPost": [{"@type": "BlogPosting", "@id": SITE + g.path + "#article", "url": SITE + g.path,
                          "headline": g.heading[:110], "datePublished": g.published.isoformat(),
                          "dateModified": g.updated.isoformat()} for g in guides]}
    return page(path="/guides", title=title, description=description, body=body,
                data=[collection, blog, breadcrumbs([("Home", "/"), ("Guides", "/guides")])])


# ── Site files ──────────────────────────────────────────────────────────────────────────────

def sitemap(guides: list[Guide]) -> str:
    newest = max(g.updated for g in guides)
    urls = [("/guides", newest)] + [(g.path, g.updated) for g in guides]
    rows = "".join(f"  <url><loc>{esc(SITE + p)}</loc><lastmod>{d.isoformat()}</lastmod></url>\n" for p, d in urls)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{rows}</urlset>\n'


# AI search and user-requested fetches: they send readers to the pharmacy, so they are named and welcomed.
ALLOWED_AI_BOTS = [
    ("OpenAI search and ChatGPT browsing", ["OAI-SearchBot", "ChatGPT-User"]),
    ("Anthropic search and Claude browsing", ["Claude-SearchBot", "Claude-User"]),
    ("Perplexity search and browsing", ["PerplexityBot", "Perplexity-User"]),
]
# Training and aggressive crawlers are refused: the storefront's own list (its server refuses them too), so the two never drift.
STOREFRONT_BOTS = ROOT.parent / "apps" / "web" / "src" / "lib" / "security" / "search-bots.ts"


def refused_crawlers() -> list[str]:
    source = STOREFRONT_BOTS.read_text(encoding="utf-8")
    match = re.search(r"refusedCrawlerTokens\s*=\s*\[(.*?)\]", source, re.S)
    tokens = re.findall(r"'([^']+)'", match.group(1)) if match else []
    if not tokens:
        raise BuildError(f"could not read refusedCrawlerTokens from {STOREFRONT_BOTS}")
    return tokens


def robots() -> str:
    lines = ["# Al Mina Pharmacy care & buying guides", "# Search engines, readers and AI search assistants may read every page.", "",
             "User-agent: *", "Allow: /", ""]
    for label, bots in ALLOWED_AI_BOTS:
        lines.append(f"# {label}")
        for bot in bots:
            lines += [f"User-agent: {bot}", "Allow: /", ""]
    lines += ["# Refused: AI training crawlers, SEO tool crawlers and other bulk crawlers that cost page renders and bring no customers.",
              "# Same list as the storefront's robots.txt and server."]
    lines += [f"User-agent: {bot}" for bot in refused_crawlers()]
    lines += ["Disallow: /", "", f"Sitemap: {SITE}/sitemap.xml"]
    return "\n".join(lines) + "\n"


STORE_PAGES = [  # Storefront pages llms.txt lists after the guides: (name, path, what it holds).
    ("Home", "/", "the online shop: featured products, offers and categories"),
    ("All categories", "/categories", "the full catalogue by category, with current AED prices and stock"),
    ("Brands", "/brands", "every brand the pharmacy stocks"),
    ("Offers", "/offers", "current promotions"),
    ("Branches in Ras Al Khaimah", "/ras-al-khaimah", "the four branches with addresses, phone numbers and maps"),
    ("Contact", "/contact", "phone, WhatsApp and email for product and delivery questions"),
    ("Delivery", "/shipping", "delivery information"),
    ("Returns", "/returns", "the returns policy"),
]
POLICY_PAGES = [("Privacy", "/privacy"), ("Terms", "/terms")]


def llms(guides: list[Guide]) -> str:
    """llms.txt (llmstxt.org): a summary of the business, then every page this site builds, then the main store pages."""
    lines = [
        f"# {STORE_NAME}", "",
        f"> {STORE_NAME} is a pharmacy in Ras Al Khaimah, United Arab Emirates, with four branches (two in Al Jazeera "
        "Al Hamra, one in Sheikh Saqr City and one in Al Hudeeba) and an online shop at alminapharmacy.com that "
        "delivers across Ras Al Khaimah. It sells skincare, sun care, hair and body care, baby care and feeding, "
        "vitamins and supplements, sports nutrition, oral care, first aid, medical devices and everyday health "
        "products from brands such as CeraVe, La Roche-Posay, Bioderma, Cetaphil, Vichy, Eucerin and Optimum Nutrition.", "",
        "Key facts:", "",
        "- Prices are in UAE dirhams (AED). Prices and stock on the product pages are current; the guides link to "
        "products but don't quote prices.",
        "- Delivery charges and the final total are shown at checkout before an order is placed.",
        f"- Customers can ask a pharmacist by WhatsApp or phone on {PHONE} ({PHONE_DISPLAY}), or by email at {EMAIL}.",
        "- English and Arabic are both supported.",
        "- The care & buying guides are general information written by the pharmacy team, not medical advice or a diagnosis.", "",
        "## Care & buying guides", "",
        f"- [All care & buying guides]({SITE}/guides): every guide, grouped by topic",
    ]
    for name, items in groups_of(guides).items():
        for g in items:
            questions = f" Answers: {' '.join(q for q, _ in g.faq)}" if g.faq else ""
            lines.append(f"- [{g.heading}]({SITE}{g.path}) ({name}): {g.description}{questions}")
    lines += ["", "## Shop", ""]
    lines += [f"- [{name}]({SITE}{path}): {what}" for name, path, what in STORE_PAGES]
    lines += ["", "## Optional", ""]
    lines += [f"- [{name}]({SITE}{path})" for name, path in POLICY_PAGES]
    return "\n".join(lines) + "\n"


# ── Build ───────────────────────────────────────────────────────────────────────────────────

def build() -> list[Guide]:
    guides = load_guides()
    slugs = {g.slug for g in guides}
    for g in guides:
        render_guide(g, slugs)
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "assets").mkdir(parents=True)
    shutil.copytree(ASSETS, OUT / "assets", dirs_exist_ok=True)
    for g in guides:
        (OUT / "img" / g.slug).mkdir(parents=True, exist_ok=True)
        for file, *_ in g.images:
            shutil.copy2(BLOG / g.slug / file, OUT / "img" / g.slug / file)
        (OUT / f"{g.slug}.html").write_text(guide_page(g, guides), encoding="utf-8")
    (OUT / "guides.html").write_text(index_page(guides), encoding="utf-8")
    (OUT / "sitemap.xml").write_text(sitemap(guides), encoding="utf-8")
    (OUT / "robots.txt").write_text(robots(), encoding="utf-8")
    (OUT / "llms.txt").write_text(llms(guides), encoding="utf-8")
    pages = len(guides) + 1
    images = sum(len(g.images) for g in guides)
    print(f"built {pages} pages ({len(guides)} guides in {len(groups_of(guides))} groups), {images} images → {OUT.relative_to(ROOT)}/")
    return guides


# ── Export for the Next.js storefront ───────────────────────────────────────────────────────

NEXT_ROOT = ROOT.parent / "apps" / "web"
STATIC_BASE = "/guides-static"


def for_storefront(html_text: str) -> str:
    """Point a page's own files (images, font, logo, icons) at /guides-static/, where the storefront serves them."""
    for prefix in ('="/img/', '="/assets/', "url(/assets/"):
        html_text = html_text.replace(prefix, prefix.replace("/img/", STATIC_BASE + "/img/").replace("/assets/", STATIC_BASE + "/assets/"))
    return html_text.replace(SITE + "/img/", SITE + STATIC_BASE + "/img/").replace(SITE + "/assets/", SITE + STATIC_BASE + "/assets/")


def export_next(guides: list[Guide]) -> None:
    """Write the pages as a TypeScript module and the images under apps/web/public/guides-static/ for the storefront to serve."""
    static = NEXT_ROOT / "public" / "guides-static"
    if static.exists():
        shutil.rmtree(static)
    shutil.copytree(OUT / "assets", static / "assets")
    shutil.copytree(OUT / "img", static / "img")
    pages = {g.slug: {"title": g.title, "updated": g.updated.isoformat(), "html": for_storefront((OUT / f"{g.slug}.html").read_text(encoding="utf-8"))}
             for g in guides}
    data = {"pages": pages, "hub": for_storefront((OUT / "guides.html").read_text(encoding="utf-8")),
            "llms": (OUT / "llms.txt").read_text(encoding="utf-8"),
            "hubUpdated": max(g.updated for g in guides).isoformat()}
    target = NEXT_ROOT / "src" / "lib" / "guides" / "generated.ts"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("// Generated by guides-site/tools/build-blog.py --next. Do not edit by hand.\n"
                      "export const guidesData = " + json.dumps(data, ensure_ascii=False, indent=1) + " as const;\n", encoding="utf-8")
    (target.parent / "slugs.ts").write_text("// Generated by guides-site/tools/build-blog.py --next. Do not edit by hand.\n"
                                            "export const guideSlugs = " + json.dumps(list(pages)) + " as const;\n", encoding="utf-8")
    print(f"exported {len(pages)} guides → {target.relative_to(ROOT.parent)} and {static.relative_to(ROOT.parent)}/")


class CleanUrlHandler(http.server.SimpleHTTPRequestHandler):
    """Serve /name as public/name.html, like the production host will."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(OUT), **kwargs)

    def send_head(self):
        path = self.path.split("?")[0].split("#")[0]
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/guides")
            self.end_headers()
            return None
        if "." not in path.rsplit("/", 1)[-1] and (OUT / (path.strip("/") + ".html")).is_file():
            self.path = path.rstrip("/") + ".html"
        return super().send_head()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--serve", action="store_true", help="preview the built site with clean URLs")
    parser.add_argument("--port", type=int, default=8040)
    parser.add_argument("--next", action="store_true", help="also export the pages and images into apps/web for the storefront")
    args = parser.parse_args()
    try:
        guides = build()
        if args.next:
            export_next(guides)
    except BuildError as error:
        sys.exit(f"error: {error}")
    if args.serve:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", args.port), CleanUrlHandler)
        print(f"preview: http://localhost:{args.port}/guides  (Ctrl+C to stop)")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
