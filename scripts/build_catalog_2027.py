"""Compact 2027 catalog: photographed active kits only, public fields only.

Run with the Codex Python runtime. fontTools is used solely to instantiate the
existing Montserrat variable font. Output is local; nothing is published.
"""
from __future__ import annotations

import csv
import html
import io
import json
import math
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / '.tmp/catalogo-libs'))
from PIL import Image, ImageOps
from fontTools.ttLib import TTFont as FontFile
from fontTools.varLib.instancer import instantiateVariableFont
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject

OUT = ROOT / 'output/pdf/catalogo-kits-2027'
TMP = ROOT / '.tmp/pdfs/catalogo-2027'
OUT.mkdir(parents=True, exist_ok=True)
TMP.mkdir(parents=True, exist_ok=True)
W, H = 210, 297
RED, BLACK, GRAY, LIGHT, WHITE = '#E10606', '#080808', '#626262', '#EEEEEE', '#FFFFFF'
SITE = 'https://rochaproauto.com.br/'
WHATSAPP = 'https://wa.me/5531991983462'
INSTAGRAM = 'https://www.instagram.com/rochaproauto/'
LOGOS = ROOT / 'assets/identidade-visual/05-exportacoes/logos-png-transparentes'
PHOTO_ROOT = ROOT / 'assets/img/Fotos dos Kits'


def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s.lower())
                   if unicodedata.category(c) != 'Mn').replace('–', '-').replace('—', '-')


SPECS = [
    ('Chevrolet', 'S10', r'\bs10\b'),
    ('Chevrolet', 'Blazer', r'\bblazer\b'),
    ('Chevrolet', 'D20 / D40', r'\bd[24]0\b'),
    ('Chevrolet', 'D10', r'\bd10\b'),
    ('Chevrolet', 'Silverado', r'\bsilverado\b'),
    ('Chevrolet', 'Opala / Caravan', r'\b(?:opala|caravan)\b'),
    ('Chevrolet', 'Tracker', r'\btracker\b'),
    ('Effa', 'Towner Junior', r'\btowner\b'),
    ('Fiat', 'Doblô', r'\bdoblo\b'),
    ('Fiat', 'Palio Weekend', r'\bpalio\b'),
    ('Fiat', 'Strada', r'\bstrada\b'),
    ('Ford', 'Ranger', r'\branger\b'),
    ('Ford', 'F100 / F1000 / F4000', r'\bf[- ]?(?:1000|4000|100)\b'),
    ('Ford', 'F250', r'\bf250\b'),
    ('Ford', 'Pampa', r'\bpampa\b'),
    ('Ford', 'Corcel II', r'\bcorcel\b'),
    ('Ford', 'Cargo', r'\bcargo\b|\bford\s+815\b'),
    ('Hyundai', 'HR', r'\bhr\b'),
    ('Mercedes-Benz', 'Sprinter', r'\bsprinter\b'),
    ('Mercedes-Benz', 'Caminhões MB', r'\bmb 1218\b'),
    ('Mitsubishi', 'L200', r'\bl200\b'),
    ('Mitsubishi', 'Pajero TR4', r'\btr4\b'),
    ('Mitsubishi', 'Pajero Full / GLS', r'\bpajero\s+(?:full|gls)\b'),
    ('Mitsubishi', 'Outlander', r'\boutlander\b'),
    ('Nissan', 'Frontier', r'\bfrontier\b'),
    ('Peugeot', '206', r'\bpeugeot\s+206\b'),
    ('Suzuki', 'Vitara / Sidekick / Grand Vitara', r'\b(?:vitara|sidekick)\b'),
    ('Toyota', 'Hilux', r'\bhilux\b'),
    ('Toyota', 'SW4', r'\bsw4\b'),
    ('Troller', 'Troller', r'\btroller\b'),
    ('Volkswagen', 'Constellation', r'\bconstellation\b'),
    ('Volkswagen', 'Delivery', r'\bdelivery\b'),
    ('Volkswagen', 'Caminhões VW', r'\bvw\b'),
]

VEHICLES = [
    ('Ford', 'Ranger', 'assets/site/ranger-hero.webp'),
    ('Ford', 'F100 / F1000 / F4000', 'assets/site/f1000-hero.webp'),
    ('Chevrolet', 'S10', 'assets/site/s10-hero.webp'),
    ('Chevrolet', 'D20 / D40', 'assets/site/d20-hero.webp'),
    ('Mitsubishi', 'L200', 'assets/site/l200-hero.webp'),
    ('Mitsubishi', 'Pajero TR4', 'tr4-revisao/assets/tr4-hero.webp'),
    ('Nissan', 'Frontier', 'assets/site/frontier-hero.webp'),
    ('Toyota', 'Hilux', 'assets/site/hilux-hero.webp'),
    ('Troller', 'Troller', 'assets/site/troller-hero.webp'),
]

# Notes only clarify information explicitly present in public product records.
# Original descriptions contain old marketing, warranty and supplier claims;
# these are deliberately not reprinted as RochaPro claims.
NOTES = {
    'KIT10018': 'Descrição: Ranger 1994-1997; F1000 / F4000 1993-1998. Confirmar aplicação.',
    'KIT10020': 'Também consta F1000 / F4000 1993-1998 na descrição.',
    'KIT10021': 'Descrição limita a aplicação a 1998-2011. Confirmar ano.',
    'KIT10024': 'Descrição: Ranger 1994-2011; confirmar ano e quantidade.',
    'KIT10055': 'Aplicação na descrição: Pajero TR4 2002-2015.',
    'KIT10070': 'Descrição inclui outros anos de Hilux. Confirmar aplicação.',
    'KIT10080': 'Descrição também cita S10 2012 em diante e outras versões L200.',
    'KIT10215': 'Descrição também cita a linha Ford Cargo.',
    'KIT10438': 'Descrição: Vitara / Sidekick 1991-1998; Gran Vitara 1998-2004; Tracker 2001-2009.',
}

# Reviewed views showing the complete photographed kit, rather than hand-held
# details. Indices refer to each product's existing, audited public gallery.
PHOTO_CHOICES = {'KIT10123': 3, 'KIT10024': 5, 'KIT10055': 5, 'KIT10061': 6}


def load_data():
    raw = (ROOT / 'data/catalogo-publico.js').read_text('utf-8')
    public = json.loads(raw.split('=', 1)[1].strip().rstrip(';'))
    eligible = sorted([p for p in public if p.get('imagens')], key=lambda p: p['codigo'])
    for p in eligible:
        assert all((ROOT / path).is_file() for path in p['imagens']), p['codigo']
    groups, assigned = [], set()
    for make, model, pattern in SPECS:
        selected = []
        for p in eligible:
            text = norm(p['nome'] + ' ' + p.get('descricao', ''))
            if not re.search(pattern, text):
                continue
            # SW4-only references must not be labeled as Hilux pickup kits.
            if make == 'Toyota' and model == 'Hilux' and re.search(r'\bsw4\b', norm(p['nome'])):
                continue
            # Constellation and Delivery get their own model sections.
            if model == 'Caminhões VW' and re.search(r'constellation|delivery', text):
                continue
            selected.append(p)
            assigned.add(p['codigo'])
        if selected:
            groups.append({'make': make, 'model': model, 'key': f'model-{len(groups)}', 'products': selected})
    missing = {p['codigo'] for p in eligible} - assigned
    assert not missing, f'Photographed kits without a model group: {missing}'
    entries = []
    for g in groups:
        for p in g['products']:
            entries.append({'group': g, 'product': p})
    return public, eligible, groups, entries


def init_fonts():
    for name, weight in [('M', 500), ('MS', 650), ('MB', 800), ('MX', 900)]:
        dest = TMP / f'Montserrat-{weight}.ttf'
        if not dest.exists():
            f = FontFile(str(ROOT / 'tr4-revisao/assets/Montserrat.ttf'))
            f = instantiateVariableFont(f, {'wght': weight}, inplace=True)
        else:
            f = FontFile(str(dest))
        # ReportLab de-duplicates font faces by their internal PostScript name.
        # Each instantiated weight therefore needs its own internal names too.
        for record in f['name'].names:
            if record.nameID in {1, 2, 4, 6, 16, 17}:
                value = f'MontserratCatalog-{weight}' if record.nameID != 2 else 'Regular'
                record.string = value.encode(record.getEncoding())
        f.save(str(dest))
        pdfmetrics.registerFont(TTFont(name, str(dest)))
    pdfmetrics.registerFontFamily('M', normal='M', bold='MB', italic='M', boldItalic='MB')


class Catalog:
    def __init__(self, print_mode, eligible, groups, entries):
        self.print_mode = print_mode
        self.eligible, self.groups, self.entries = eligible, groups, entries
        self.bleed = 3 if print_mode else 0
        self.product_start = 3 if print_mode else 4  # human page numbers
        self.product_pages = math.ceil(len(entries) / 12)
        self.total = self.product_start + self.product_pages - 1
        self.file = OUT / ('RochaPro-Catalogo-Kits-2027-Grafica-A4.pdf' if print_mode else 'RochaPro-Catalogo-Kits-2027-Digital.pdf')
        self.c = canvas.Canvas(str(self.file), pagesize=((W+2*self.bleed)*mm, (H+2*self.bleed)*mm), pageCompression=1)
        self.c.setTitle('RochaPro | Catálogo de Kits 2027' + (' | Gráfica A4' if print_mode else ' | Digital interativo'))
        self.c.setAuthor('RochaPro Auto Peças')
        self.c.setSubject('Kits fotografados, organizados por montadora e modelo')
        self.c.setCreator('RochaPro - gerador editorial do catálogo 2027')
        self.c.setViewerPreference('DisplayDocTitle', 'true')
        self.page = 0
        self.cache = {}
        self.layout_errors = []
        self.resolutions = []
        self.destinations = {}
        self.positions = {}
        for i, e in enumerate(entries):
            key = e['group']['key']
            pg = self.product_start + i // 12
            self.positions.setdefault(key, pg)
        for g in groups:
            g.setdefault('pages', {})['print' if print_mode else 'digital'] = self.positions[g['key']]

    def rect(self, x, y, w, h, color, stroke=None, radius=0):
        c = self.c
        c.setFillColor(colors.HexColor(color))
        c.setStrokeColor(colors.HexColor(stroke or color))
        c.setLineWidth(.25*mm)
        args = (x*mm, (H-y-h)*mm, w*mm, h*mm)
        if radius:
            c.roundRect(*args, radius*mm, stroke=int(bool(stroke)), fill=1)
        else:
            c.rect(*args, stroke=int(bool(stroke)), fill=1)

    def line(self, x, y, x2, y2, color=LIGHT, width=.2):
        self.c.setStrokeColor(colors.HexColor(color))
        self.c.setLineWidth(width*mm)
        self.c.line(x*mm, (H-y)*mm, x2*mm, (H-y2)*mm)

    def text(self, x, y, value, size=9, font='M', color=BLACK, align='left'):
        self.c.setFillColor(colors.HexColor(color))
        self.c.setFont(font, size)
        fn = {'left': self.c.drawString, 'right': self.c.drawRightString, 'center': self.c.drawCentredString}[align]
        fn(x*mm, (H-y)*mm, value)

    def para(self, x, y, w, value, size=9, leading=None, font='M', color=BLACK, max_h=None):
        p = Paragraph(value, ParagraphStyle('p', fontName=font, fontSize=size, leading=leading or size*1.23,
                      textColor=colors.HexColor(color), splitLongWords=False))
        _, h = p.wrap(w*mm, H*mm)
        if max_h is not None and h/mm > max_h + .1:
            self.layout_errors.append({'page': self.page, 'text': value, 'height': h/mm, 'allowed': max_h})
        p.drawOn(self.c, x*mm, (H-y)*mm-h)
        return h/mm

    def image(self, path, x, y, w, h, contain=False, photo=False):
        path = Path(path)
        # Build image streams, without altering or inventing any photographed parts.
        key = (str(path), self.print_mode, photo)
        if key not in self.cache:
            im = Image.open(path)
            if photo:
                im = im.convert('RGB')
                im.thumbnail((2800, 2800) if self.print_mode else (2000, 2000), Image.Resampling.LANCZOS)
                buff = io.BytesIO()
                im.save(buff, 'JPEG', quality=93 if self.print_mode else 89, optimize=True)
                buff.seek(0)
                reader = ImageReader(buff)
            else:
                reader = ImageReader(str(path))
            self.cache[key] = (reader, im.size)
        reader, (iw, ih) = self.cache[key]
        scale = min(w/iw, h/ih) if contain else max(w/iw, h/ih)
        dw, dh = iw*scale, ih*scale
        dx, dy = x+(w-dw)/2, y+(h-dh)/2
        self.c.saveState()
        p = self.c.beginPath(); p.rect(x*mm, (H-y-h)*mm, w*mm, h*mm)
        self.c.clipPath(p, stroke=0, fill=0)
        self.c.drawImage(reader, dx*mm, (H-dy-dh)*mm, dw*mm, dh*mm, mask='auto')
        self.c.restoreState()
        if self.print_mode and photo:
            self.resolutions.append({'source': str(path.relative_to(ROOT)), 'dpi': round(iw/(dw/25.4))})

    def link(self, key, x, y, w, h):
        if not self.print_mode:
            self.c.linkRect('', key, (x*mm, (H-y-h)*mm, (x+w)*mm, (H-y)*mm), relative=1, thickness=0)

    def url(self, url, x, y, w, h):
        if not self.print_mode:
            self.c.linkURL(url, (x*mm, (H-y-h)*mm, (x+w)*mm, (H-y)*mm), relative=1, thickness=0)

    def bookmark(self, key, label=None, level=0):
        self.c.bookmarkPage(key)
        self.destinations[key] = self.page
        if label:
            self.c.addOutlineEntry(label, key, level=level, closed=False)

    def new_page(self, dark=False):
        if self.page:
            self.c.showPage()
        self.page += 1
        self.c.translate(self.bleed*mm, self.bleed*mm)
        self.rect(-self.bleed, -self.bleed, W+2*self.bleed, H+2*self.bleed, BLACK if dark else WHITE)

    def logo(self, x=12, y=9, w=56, dark=False):
        self.image(LOGOS / ('logo-horizontal-claro.png' if dark else 'logo-horizontal-escuro.png'), x, y, w, w*310/1230, contain=True)

    def footer(self, dark=False):
        fg = '#B8B8B8' if dark else GRAY
        self.line(12, 282, 198, 282, '#303030' if dark else '#D9D9D9')
        self.text(12, 288, 'ROCHAPRO  /  CATÁLOGO DE KITS 2027', 6.4, 'MS', fg)
        self.text(198, 288, f'{self.page:02d} / {self.total:02d}', 7, 'MB', RED, 'right')

    def qr(self, url, x, y, size):
        self.rect(x, y, size, size, WHITE)
        q = QrCodeWidget(url, barLevel='M', barBorder=4)
        b = q.getBounds()
        d = Drawing(size*mm, size*mm, transform=[size*mm/(b[2]-b[0]), 0, 0, size*mm/(b[3]-b[1]), 0, 0])
        d.add(q)
        renderPDF.draw(d, self.c, x*mm, (H-y-size)*mm)
        self.url(url, x, y, size, size)

    def cover(self):
        self.new_page(dark=True)
        self.bookmark('cover', 'Capa')
        self.logo(12, 12, 76, dark=True)
        self.text(198, 24, 'AUTO PEÇAS', 7.5, 'MS', '#C8C8C8', 'right')
        self.rect(12, 44, 15, 1, RED)
        self.text(12, 59, 'CATÁLOGO', 38, 'MX', WHITE)
        self.text(12, 76, 'DE KITS', 38, 'MX', WHITE)
        # Actual homepage Hero, composed as a panoramic strip to retain the vehicles.
        self.image(ROOT / 'assets/home/hero-tr4-caminhao.webp', -self.bleed, 89, W+2*self.bleed, (W+2*self.bleed)*825/1920, photo=True)
        self.rect(12, 176, 84, 22, RED)
        self.text(54, 192, '2027', 43, 'MX', WHITE, 'center')
        self.text(12, 209, 'KITS E BUCHAS PARA', 14.5, 'MB', WHITE)
        self.text(12, 217, 'SEGUIR EM FRENTE.', 14.5, 'MB', WHITE)
        self.para(12, 225, 145, 'Encontre seu modelo. Confira o código.<br/>Converse com a RochaPro.', 9.5, color='#C8C8C8')
        self.line(12, 247, 198, 247, '#383838')
        self.text(12, 256, 'WHATSAPP', 6.5, 'MS', '#AAAAAA')
        self.text(12, 263, '(31) 99198-3462', 12, 'MB', WHITE)
        self.url(WHATSAPP, 12, 250, 65, 16)
        self.text(100, 256, 'INSTAGRAM', 6.5, 'MS', '#AAAAAA')
        self.text(100, 263, '@rochaproauto', 12, 'MB', WHITE)
        self.url(INSTAGRAM, 100, 250, 75, 16)
        self.text(12, 278, 'rochaproauto.com.br', 8, 'MS', '#C8C8C8')
        self.url(SITE, 12, 272, 100, 9)
        if not self.print_mode:
            self.rect(141, 274, 57, 10, RED)
            self.text(169.5, 280.5, 'ABRIR ÍNDICE  >', 8, 'MB', WHITE, 'center')
            self.link('index-visual', 141, 274, 57, 10)

    def visual_index(self):
        self.new_page()
        self.bookmark('index-visual', 'Índice visual')
        self.logo()
        self.text(198, 19, 'NAVEGAÇÃO RÁPIDA', 6.8, 'MS', GRAY, 'right')
        self.text(12, 39, 'SEU CARRO.', 27, 'MX')
        self.text(12, 50, 'SEUS KITS.', 27, 'MX', RED)
        self.text(12, 60, 'Clique na foto para abrir os kits do modelo.', 9, color=GRAY)
        lookup = {(g['make'], g['model']): g for g in self.groups}
        for i, (make, model, img) in enumerate(VEHICLES):
            x, y = 12+(i % 3)*63, 70+(i//3)*60
            g = lookup[(make, model)]
            self.image(ROOT/img, x, y, 60, 36, photo=True)
            self.rect(x, y+36, 60, 19, '#F3F3F3')
            self.text(x+3, y+41.3, make.upper(), 6.2, 'MS', GRAY)
            label = 'F1000 e linha F' if 'F100 /' in model else model
            self.text(x+3, y+48, label, 10.5, 'MB')
            self.text(x+57, y+48, f'{self.positions[g["key"]]:02d} >', 7, 'MB', RED, 'right')
            self.link(g['key'], x, y, 60, 55)
        self.rect(12, 254, 186, 15, BLACK)
        self.text(17, 263, 'TODAS AS MONTADORAS E MODELOS', 9, 'MB', WHITE)
        self.text(193, 263, '03  >', 9, 'MB', WHITE, 'right')
        self.link('index-all', 12, 254, 186, 15)
        self.text(12, 277, 'Cenas de veículos ilustrativas. Confira ano, versão e medidas de cada kit.', 6.5, color=GRAY)
        self.footer()

    def full_index(self):
        self.new_page()
        self.bookmark('index-all', 'Índice por montadora e modelo')
        self.logo()
        self.text(198, 19, 'CONSULTA POR APLICAÇÃO', 6.5, 'MS', GRAY, 'right')
        self.text(12, 39, 'ENCONTRE SEU MODELO.', 22, 'MX')
        self.para(12, 45, 186, ('Clique no nome do modelo para ir direto aos kits. Os números indicam a página inicial.' if not self.print_mode else 'Montadoras em ordem alfabética. Os números indicam a página inicial dos kits de cada modelo.'), 8.5, color=GRAY)
        by_make = defaultdict(list)
        for g in self.groups:
            by_make[g['make']].append(g)
        # Keep each make together, balancing compact blocks across two columns.
        x, y = 12, 62
        for make, groups in by_make.items():
            block_h = 8 + len(groups)*5.7 + 4
            if y+block_h > 260:
                x, y = 109, 62
            assert y+block_h <= 269, (make, y, block_h)
            self.rect(x, y, 1.4, 6.5, RED)
            self.text(x+4, y+5.1, make.upper(), 10.2, 'MB')
            self.link(groups[0]['key'], x, y, 89, 8)
            yy = y+10
            for g in groups:
                label = g['model']
                size = 8.4 if len(label) < 31 else 7.4
                self.text(x+4, yy, label, size, 'M')
                pg = self.positions[g['key']]
                self.text(x+89, yy, f'{pg:02d}', 8.7, 'MB', RED, 'right')
                self.link(g['key'], x+3, yy-4.7, 87, 5.7)
                yy += 5.7
            y += block_h
        self.line(12, 266, 198, 266)
        self.para(12, 270, 186, 'Somente kits com fotos no cadastro. Um código com aplicação compartilhada pode aparecer em mais de uma seção.', 7.1, color=GRAY, max_h=9)
        self.footer()

    def product_image(self, p):
        # Public thumbnails already embody the audited photo-to-kit mapping.
        # The first image is adequate at this compact printed size (approximately 40 mm).
        return ROOT / p['imagens'][PHOTO_CHOICES.get(p['codigo'], 0)]

    def product_card(self, e, x, y, w=60, h=55.2):
        p, g = e['product'], e['group']
        self.rect(x, y, w, h, WHITE, stroke='#DDDDDD')
        self.rect(x, y, w, 7, BLACK)
        label = g['make'] + ' / ' + g['model']
        size = 6.05 if len(label) > 31 else 6.7
        if len(label) > 47:
            size = 5.65
        self.text(x+2.4, y+4.8, label, size, 'MS', WHITE)
        self.image(self.product_image(p), x+3, y+8.2, w-6, 24.8, contain=True, photo=True)
        self.text(x+2.8, y+37.5, p['codigo'], 10.1, 'MB', RED)
        self.url(WHATSAPP+'?text='+__import__('urllib.parse', fromlist=['quote']).quote('Olá! Gostaria de consultar o '+p['codigo']+'.'), x+2, y+33, w-4, 6)
        note = NOTES.get(p['codigo'])
        title = html.escape(p['nome'])
        # Preserve every word and size the title only as much as its actual length needs.
        font_size = 7.4 if len(p['nome']) > 90 else 8.0
        leading = font_size*1.14
        self.para(x+2.8, y+40, w-5.6, title, font_size, leading, 'MS', max_h=13.7)
        if note:
            # Notes live in a separate short reference page, to avoid tiny card text.
            self.text(x+w-2.5, y+37.5, '*', 9, 'MB', RED, 'right')

    def products(self):
        seen_groups, seen_makes = set(), set()
        for start in range(0, len(self.entries), 12):
            chunk = self.entries[start:start+12]
            self.new_page()
            self.logo()
            self.rect(158, 12, 40, 9, BLACK)
            self.text(178, 17.9, 'ÍNDICE  02' if self.print_mode else 'ÍNDICE  <', 7.4, 'MB', WHITE, 'center')
            self.link('index-all', 158, 12, 40, 9)
            makes = list(dict.fromkeys(e['group']['make'] for e in chunk))
            heading = ' / '.join(makes)
            if len(heading) > 46:
                heading = 'KITS POR APLICAÇÃO'
            self.text(12, 35, heading.upper(), 18 if len(heading)<28 else 13.5, 'MX')
            self.text(12, 43, 'Código em vermelho. Aplicação no cadastro. Foto real do kit.', 7.8, color=GRAY)
            for i, e in enumerate(chunk):
                g = e['group']
                if g['key'] not in seen_groups:
                    if g['make'] not in seen_makes:
                        self.bookmark('make-'+norm(g['make']), g['make'], level=0)
                        seen_makes.add(g['make'])
                    self.bookmark(g['key'], g['model'], level=1)
                    seen_groups.add(g['key'])
                self.product_card(e, 12+(i%3)*63, 50+(i//3)*57.2)
            if start+12 >= len(self.entries):
                assert len(chunk) <= 2, 'Closing notes need two or fewer product cards.'
                self.closing()
            else:
                self.text(12, 279, 'Confirme ano, versão, posição e medidas antes de comprar.  * Consulte as notas na última página.', 6.1, color=GRAY)
            self.footer()

    def closing(self):
        self.bookmark('notes', 'Contatos e notas de aplicação')
        self.rect(138, 50, 60, 55.2, BLACK)
        self.text(142, 57, 'FALE COM A ROCHAPRO', 6.9, 'MB', WHITE)
        self.text(142, 67, '(31) 99198-3462', 10.5, 'MB', WHITE)
        self.text(142, 74, '@rochaproauto', 8.2, 'MS', WHITE)
        self.text(142, 81, 'rochaproauto.com.br', 7, 'M', '#DDDDDD')
        self.qr(WHATSAPP, 158, 85, 18)
        self.url(WHATSAPP, 141, 61, 54, 9)
        self.url(INSTAGRAM, 141, 70, 54, 7)
        self.url(SITE, 141, 77, 54, 7)
        self.text(12, 119, 'NOTAS DE APLICAÇÃO', 11, 'MB')
        self.text(12, 125, 'Complementos dos kits marcados com asterisco. Confirme a aplicação antes da compra.', 7.2, color=GRAY)
        for i, (code, note) in enumerate(NOTES.items()):
            x, y = 12+(i//5)*97, 132+(i%5)*21
            self.text(x, y, code, 8, 'MB', RED)
            self.para(x, y+2, 89, html.escape(note), 7.6, 9.0, color=GRAY, max_h=16)
        self.line(12, 244, 198, 244)
        self.para(12, 250, 186,
            f'Edição 2027. Seleção de {len(self.eligible)} códigos ativos com fotos, baseada no cadastro disponível em 01/12/2026. '
            'As faixas de anos e versões seguem os registros dos kits e precisam de confirmação. '
            'Fotos dos kits pertencem ao acervo do catálogo; cenas de veículos são ilustrativas. '
            'Marcas e nomes de modelos identificam as aplicações e pertencem aos seus titulares.',
            7.1, 9.1, color=GRAY, max_h=25)

    def finish(self):
        self.c.save()
        assert self.page == self.total, (self.page, self.total)
        assert not self.layout_errors, json.dumps(self.layout_errors, ensure_ascii=False, indent=2)
        # Set explicit press boxes, retain vector text and embed fonts. No imposed spreads.
        if self.print_mode:
            r = PdfReader(self.file)
            w = PdfWriter()
            w.clone_document_from_reader(r)
            for page in w.pages:
                page.trimbox = RectangleObject([3*mm, 3*mm, 213*mm, 300*mm])
                page.bleedbox = RectangleObject([0, 0, 216*mm, 303*mm])
                page.cropbox = page.mediabox
            temp = self.file.with_suffix('.tmp.pdf')
            with temp.open('wb') as f:
                w.write(f)
            temp.replace(self.file)
        return {'file': self.file.name, 'pages': self.page, 'product_pages': self.product_pages,
                'entry_count': len(self.entries), 'destinations': self.destinations,
                'minimum_photo_dpi': min([r['dpi'] for r in self.resolutions], default=None)}


def main():
    init_fonts()
    public, eligible, groups, entries = load_data()
    builds = []
    for press in [False, True]:
        doc = Catalog(press, eligible, groups, entries)
        doc.cover()
        if not press:
            doc.visual_index()
        doc.full_index()
        doc.products()
        builds.append(doc.finish())
    manifest = {'edition': 2027, 'source_date': '2026-12-01', 'whatsapp': '+5531991983462',
        'instagram': '@rochaproauto', 'active_products_in_source': len(public),
        'unique_photographed_codes': len(eligible), 'excluded_without_photos': len(public)-len(eligible),
        'model_groups': len(groups), 'product_appearances': len(entries), 'builds': builds,
        'models': [{'make':g['make'], 'model':g['model'], 'pages':g['pages'],
                    'codes':[p['codigo'] for p in g['products']]} for g in groups]}
    (OUT/'especificacoes.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
    (TMP/'eligible-codes.json').write_text(json.dumps([p['codigo'] for p in eligible]), encoding='utf-8')
    (OUT/'LEIA-ME.txt').write_text(
        'ROCHAPRO | CATÁLOGO DE KITS 2027\n\n'
        f'Seleção: {len(eligible)} códigos ativos com fotos; {len(public)-len(eligible)} sem fotos excluídos.\n'
        'Códigos compartilhados podem aparecer em mais de um modelo.\n'
        'Digital: A4, fotos e nomes do índice clicáveis, marcadores laterais,\n'
        'botão de retorno ao índice e links para atendimento.\n'
        'Gráfica: A4 vertical, 210 x 297 mm após corte, sangria real de 3 mm.\n'
        'MediaBox/BleedBox: 216 x 303 mm. TrimBox: 210 x 297 mm.\n'
        'Páginas individuais na ordem de leitura; sem imposição e sem marcas de corte.\n'
        'Fontes Montserrat incorporadas; texto e grafismos vetoriais.\n'
        'Arquivo colorido RGB, sem certificação PDF/X; a gráfica deve fazer a\n'
        'conversão usando o perfil ICC do equipamento e papel escolhido.\n'
        'A Hero da capa é a atual imagem do site, aproximadamente 226 ppi no formato final.\n'
        'Solicitar prova de cor e confirmar acabamento/lombada antes da tiragem.\n'
        'Não há preços, saldos nem composição interna de kits neste material.\n'
        'WhatsApp: (31) 99198-3462 | Instagram: @rochaproauto\n', encoding='utf-8')
    print(json.dumps({'unique_kits':len(eligible), 'groups':len(groups), 'appearances':len(entries), 'builds':builds}, ensure_ascii=False))


if __name__ == '__main__':
    main()
