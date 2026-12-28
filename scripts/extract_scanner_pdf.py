"""Extract real catalog images and conservative documentary associations.

No inferred physical identity, dimensions, or kit-component assignments. Unknown
layouts and multi-code cells go to review, never into the individual index.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

import pymupdf as fitz


def extract(source, destination, known_codes):
    source = Path(source)
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=True)
    pdf_sha = hashlib.sha256(source.read_bytes()).hexdigest()
    doc = fitz.open(source)
    entries, review, seen = [], [], set()
    for page_index, page in enumerate(doc):
        # This supplier edition uses two product columns, each with the image
        # left of its teal code label. Require a single label per image cell.
        words = page.get_text('words')
        codes = [w for w in words if re.fullmatch(r'BR-\d+[A-Z]*', w[4]) and
                 (125 <= w[0] <= 160 or 380 <= w[0] <= 415)]
        for image in page.get_image_info(xrefs=True):
            bbox = fitz.Rect(image['bbox'])
            # Skip border decorations and pictures outside product columns.
            column = 0 if 20 <= bbox.x0 < 130 and bbox.x1 < 140 else 1 if 275 <= bbox.x0 < 385 and bbox.x1 < 395 else None
            if column is None or bbox.width < 20 or bbox.height < 20:
                continue
            labels = [w for w in codes if (w[0] < 270) == (column == 0)]
            nearby = [w for w in labels if abs(w[1] - bbox.y0) < 45]
            if len(nearby) != 1:
                review.append({'page': page_index + 1, 'bbox': list(bbox), 'reason': 'Layout ou etiqueta ambíguos.'})
                continue
            label = nearby[0]
            next_y = min([w[1] for w in labels if w[1] > label[1] + 10] or [page.rect.height - 30])
            text_rect = fitz.Rect(label[0] - 2, label[1] - 2, 270 if column == 0 else 530, next_y - 3)
            text = page.get_textbox(text_rect).strip()
            code = label[4].removeprefix('BR-')
            named_codes = set(re.findall(r'BR-\d+[A-Z]*', text))
            grouped = bool(re.search(r'\b(?:kit|conjunto|peças)\b', text, re.I)) or len(named_codes) > 1
            if code not in known_codes:
                review.append({'code': code, 'page': page_index + 1, 'bbox': list(bbox), 'reason': 'Código ausente no catálogo atual.'})
                continue
            # Render just the printed real picture, including its PDF soft mask.
            # This preserves the catalog appearance without generating pixels.
            pix = page.get_pixmap(matrix=fitz.Matrix(5, 5), clip=bbox, alpha=False)
            if max(pix.width, pix.height) > 640:
                pix = fitz.Pixmap(pix, int(pix.width * 640 / max(pix.width, pix.height)), int(pix.height * 640 / max(pix.width, pix.height)))
            encoded = pix.tobytes('jpeg', jpg_quality=82)
            image_sha = hashlib.sha256(encoded).hexdigest()
            dedup = (code, image_sha)
            if dedup in seen:
                continue
            seen.add(dedup)
            name = f'{code}-{image_sha[:16]}.jpg'
            (destination / name).write_bytes(encoded)
            entries.append({'code': code, 'file': name, 'imageSha256': image_sha, 'kind': 'context-group' if grouped else 'individual',
                            'text': text, 'source': {'catalog': 'Borrachas Rocha 2021', 'driveFileId': '1adBntfJCm9HRXBBpZyDhOAc_kKElvNzg',
                            'pdfSha256': pdf_sha, 'page': page_index + 1, 'bbox': list(bbox), 'label': label[4],
                            'association': 'documentary-single-label', 'physicalConfirmed': False}})
    manifest = {'version': 1, 'pdfSha256': pdf_sha, 'pageCount': len(doc), 'images': entries, 'review': review}
    (destination / 'extraction.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'pages': len(doc), 'images': len(entries), 'individual': sum(e['kind'] == 'individual' for e in entries), 'review': len(review)}))
    return manifest


if __name__ == '__main__':
    known = json.loads(Path('private/scanner-rocha.json').read_text(encoding='utf-8'))
    extract(sys.argv[1] if len(sys.argv) > 1 else 'private/scanner-catalogo-rocha.pdf',
            sys.argv[2] if len(sys.argv) > 2 else 'private/scanner-pdf-extracted', {part['code'] for part in known['catalogParts']})
