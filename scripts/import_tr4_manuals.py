"""Importa PDFs do acervo fornecido e cria um índice por página, sem alterar os PDFs."""
import argparse
import hashlib
import json
import re
import unicodedata
import zipfile
from pathlib import Path

from pypdfium2 import PdfDocument

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'assets/tr4-manuais'
EDITIONS = {'03-05': ('2003–2005', [2003, 2004, 2005]), '08-09': ('2008–2009', [2008, 2009]), '2010': ('2010', [2010])}
TITLES = {
    '00': 'Informações gerais', '00e': 'Introdução aos diagramas elétricos',
    '11a': 'Motor 4G94', '11c': 'Motor 4G9-MPI', '11e': 'Especificações de torque do motor 4G94',
    '12': 'Lubrificação do motor', '13': 'Injeção multiponto MPI 4G9',
    '13b': 'Injeção de combustível multiponto MPI', '13c': 'Injeção multiponto MPI FFV Flex',
    '13d': 'Alimentação de combustível', '14': 'Arrefecimento do motor', '15': 'Admissão e escape',
    '16': 'Elétrica do motor', '17': 'Controle do motor e de emissões',
    '21': 'Embreagem', '21a': 'Embreagem: serviços no veículo', '21b': 'Embreagem: desmontagem e montagem',
    '22': 'Transmissão manual', '23': 'Transmissão automática', '23a': 'Transmissão automática',
    '25': 'Eixo cardã', '26': 'Eixo dianteiro', '27': 'Eixo traseiro', '31': 'Rodas e pneus',
    '32': 'Conjunto motopropulsor e coxins', '33': 'Suspensão dianteira', '33a': 'Suspensão dianteira',
    '34': 'Suspensão traseira', '35a': 'Freios de serviço', '35b': 'Sistema de freios ABS',
    '36': 'Freio de estacionamento', '37': 'Direção', '37a': 'Direção',
    '42': 'Carroceria', '51': 'Exterior e acabamentos', '52a': 'Interior e painel',
    '52b': 'Sistema de segurança suplementar SRS', '54': 'Elétrica do chassi',
    '54a': 'Elétrica do chassi', '54b': 'SWS: Smart Wire System',
    '55': 'Aquecimento, ar-condicionado e ventilação', '70': 'Configuração dos chicotes elétricos',
    '80': 'Localização dos componentes elétricos', '90': 'Diagramas de circuitos elétricos',
}
SYSTEMS = {'geral': 'Informações gerais', 'motor': 'Motor', 'transmissao': 'Transmissão e eixos',
           'suspensao': 'Suspensão, coxins e rodas', 'freio': 'Freios', 'direcao': 'Direção',
           'carroceria': 'Carroceria e interior', 'eletrica': 'Elétrica e climatização'}


def fold(value):
    return ''.join(c for c in unicodedata.normalize('NFD', value) if not unicodedata.combining(c)).lower()


def page_label(text):
    # Only header/footer lines: numbers in torque tables are not page labels.
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    for line in lines[:4] + lines[-2:]:
        match = re.search(r'(?<![\w-])(?:00[GE]?|\d{1,2}[A-E]?)-\d{1,3}(?![\w-])', line)
        if match and len(line) < 180:
            return match[0]
    return None


def main(archive):
    DEST.mkdir(parents=True, exist_ok=True)
    groups = {}
    with zipfile.ZipFile(archive) as zipped:
        for info in sorted(zipped.infolist(), key=lambda item: item.filename):
            if info.is_dir():
                continue
            path = Path(info.filename)
            match = re.fullmatch(r'pajero-tr4-(03-05|08-09|2010)-([a-z0-9]+)\.pdf', path.name)
            if not match:
                raise ValueError(f'Arquivo inesperado no pacote: {info.filename}')
            data = zipped.read(info)
            if not data.startswith(b'%PDF-'):
                raise ValueError(f'PDF inválido: {path.name}')
            digest = hashlib.sha256(data).hexdigest()
            edition, code = match.groups()
            group = groups.setdefault(digest, {'data': data, 'sources': [], 'name': path.name, 'code': code,
                                              'system': fold(path.parent.name)})
            group['sources'].append({'filename': path.name, 'folder': path.parent.name, 'edition': EDITIONS[edition][0],
                                     'archiveYears': EDITIONS[edition][1]})

    resources, pages = [], []
    for digest, group in sorted(groups.items(), key=lambda pair: pair[1]['name']):
        name, code, sources = group['name'], group['code'], group['sources']
        target = DEST / name
        target.write_bytes(group['data'])
        doc = PdfDocument(target)
        rid = 'tecnico-' + name.removeprefix('pajero-tr4-').removesuffix('.pdf')
        title = TITLES[code]
        if code == '70' and '03-05' in name:
            title = 'Localização dos componentes elétricos'
        elif code == '80' and '03-05' in name:
            title = 'Configuração dos chicotes elétricos'
        elif code == '11c' and '2010' in name:
            title += ' Flex'
        elif code == '54a' and '08-09' in name:
            title = 'Sistema elétrico: manual de serviço 2007'
        editions = sorted({source['edition'] for source in sources})
        archive_years = sorted({year for source in sources for year in source['archiveYears']})
        system = group['system']
        # Folder names are retained as supplied, including classifications from the source archive.
        if system not in SYSTEMS:
            raise ValueError(f'Sistema desconhecido: {system}')
        resource = {'id': rid, 'title': title + ' · ' + ' / '.join(editions), 'category': 'tecnico', 'format': 'PDF',
                    'url': '/assets/tr4-manuais/' + name, 'sourceUrl': '/TR4/#secao-tecnico',
                    'description': f'{SYSTEMS[system]} · capítulo {code.upper()}. Identificações do pacote: {" / ".join(editions)}.',
                    'system': system, 'systemLabel': SYSTEMS[system], 'chapter': code.upper(), 'editions': editions,
                    'archiveYears': archive_years, 'year': None, 'pageCount': len(doc), 'fileSize': len(group['data']),
                    'filename': name, 'sha256': digest, 'sources': sources,
                    'sourceTitle': 'Manual técnico Pajero TR4 · acervo fornecido à RochaPro',
                    'applicability': 'Anos identificados nos nomes de arquivo; conferir edição, motor e versão no PDF.'}
        if code == '11e':
            resource['description'] += ' O documento informa treinamento de serviço de março de 2004.'
        if code == '54a' and '08-09' in name:
            resource['description'] += ' A capa informa 2007; o pacote identifica o arquivo como 2008–2009.'
        text_pages = 0
        for number, page in enumerate(doc, 1):
            text_page = page.get_textpage()
            raw = text_page.get_text_range()
            label = page_label(raw)
            raw = re.sub(r'(\w)-\r?\n(\w)', r'\1\2', raw)
            text = re.sub(r'\s+', ' ', raw.replace('\ufffe', '').replace('\x00', '').replace('\u00ad', '')).strip()
            if len(text) >= 25:
                text_pages += 1
                pages.append([rid, number, label, text])
            text_page.close()
            page.close()
        resource['indexedPages'] = text_pages
        resources.append(resource)
        doc.close()
    (ROOT / 'content/tr4-technical.json').write_text(json.dumps(resources, ensure_ascii=False, indent=2) + '\n', 'utf-8')
    index = {'version': 1, 'pages': pages}
    (ROOT / 'data/tr4-page-index.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
    report = {'archiveFiles': sum(len(r['sources']) for r in resources), 'uniquePdfs': len(resources),
              'duplicates': sum(len(r['sources']) - 1 for r in resources), 'totalPages': sum(r['pageCount'] for r in resources),
              'indexedPages': len(pages), 'pdfBytes': sum(r['fileSize'] for r in resources),
              'indexBytes': (ROOT / 'data/tr4-page-index.json').stat().st_size}
    (ROOT / 'content/tr4-technical-summary.json').write_text(json.dumps(report, indent=2) + '\n', 'utf-8')
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    main(parser.parse_args().archive)
