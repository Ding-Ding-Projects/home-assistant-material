#!/usr/bin/env python3
"""Checks the phone-size PDF edition before it is published.

    python3 docs/site/check-pdf.py <docs.pdf> <docs.html> <guides folder>

It fails unless the pages are phone size, the PDF has an outline, every link
inside the document lands on a destination that exists, and every article the
documentation build wrote is in the PDF, in its contents and reachable by a link.
"""
import pathlib
import re
import sys

from pypdf import PdfReader

PAGE_MM = (100, 178)


def main(pdf_path, html_path, guides):
    problems = []
    reader = PdfReader(pdf_path)
    box = reader.pages[0].mediabox
    size = (float(box.width) / 72 * 25.4, float(box.height) / 72 * 25.4)
    if abs(size[0] - PAGE_MM[0]) > 1 or abs(size[1] - PAGE_MM[1]) > 1:
        problems.append(f"pages are {size[0]:.1f} by {size[1]:.1f} mm, not {PAGE_MM[0]} by {PAGE_MM[1]}")
    if not reader.outline:
        problems.append("the PDF has no outline")

    names = {str(k).lstrip("/") for k in reader.named_destinations}
    targets, missing = 0, set()
    for page in reader.pages:
        for annot in page.get("/Annots") or []:
            annot = annot.get_object()
            if annot.get("/Subtype") != "/Link":
                continue
            action = annot.get("/A") or {}
            if action.get("/S") == "/URI":
                continue
            dest = annot.get("/Dest") or action.get("/D")
            if dest is None:
                missing.add("(a link with no target)")
                continue
            targets += 1
            if str(dest).lstrip("/") not in names:
                missing.add(str(dest))
    if missing:
        problems.append(f"{len(missing)} links land nowhere, for example {sorted(missing)[:3]}")

    html = pathlib.Path(html_path).read_text(encoding="utf-8")
    sections = re.findall(r'<section class="doc" id="(p-[^"]+)"', html)
    contents = set(re.findall(r'<li><a href="#(p-[^"]+)"', html))
    written = len(list(pathlib.Path(guides).rglob("*.html")))
    if len(sections) != written:
        problems.append(f"{len(sections)} articles in the PDF, but the documentation build wrote {written}")
    if not set(sections) <= contents:
        problems.append(f"{len(set(sections) - contents)} articles are missing from the contents")
    unreachable = [s for s in sections if s not in names]
    if unreachable:
        problems.append(f"{len(unreachable)} articles cannot be reached by a link, for example {unreachable[:3]}")

    print(f"{len(reader.pages)} pages of {size[0]:.1f} by {size[1]:.1f} mm, {len(sections)} articles, "
          f"{targets} links inside the document.")
    for problem in problems:
        print(f"Problem: {problem}", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    sys.exit(main(*sys.argv[1:]))
