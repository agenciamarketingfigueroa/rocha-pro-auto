#!/usr/bin/env python3
"""Convert the private Prospecção sheet to an import CSV, retaining hyperlinks."""

import argparse
import csv
import os
import posixpath
from pathlib import Path
import re
from urllib.parse import urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile


SHEET = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
REL_ID = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
GENERIC_LINK_LABELS = {'abrir mapa', 'abrir site', 'abrir fonte'}


def read_xml(archive, path):
    entry = archive.getinfo(path)
    if entry.file_size > 8_000_000:
        raise ValueError('Arquivo muito grande')
    return ElementTree.fromstring(archive.read(entry))


def relationships(archive, part):
    folder, name = posixpath.split(part)
    path = posixpath.join(folder, '_rels', name + '.rels')
    if path not in archive.namelist():
        return {}
    return {element.attrib['Id']: element.attrib for element in read_xml(archive, path)}


def cell_text(cell, shared):
    value = cell.findtext(SHEET + 'v', '')
    match cell.get('t'):
        case 's':
            return shared[int(value)]
        case 'b':
            return 'TRUE' if value == '1' else 'FALSE'
        case 'inlineStr':
            return ''.join(segment.text or '' for segment in cell.iter(SHEET + 't'))
        case 'e':
            raise ValueError('A aba contém uma célula com erro')
        case _:
            return value


def rows_from_workbook(source):
    with ZipFile(source) as archive:
        book_path = 'xl/workbook.xml'
        workbook = read_xml(archive, book_path)
        sheet = next(element for element in workbook.iter(SHEET + 'sheet')
                     if element.get('name') == 'Prospecção')
        part = relationships(archive, book_path)[sheet.attrib[REL_ID]]['Target']
        path = posixpath.normpath(part.lstrip('/') if part.startswith('/') else posixpath.join('xl', part))
        xml = read_xml(archive, path)
        shared = []
        if 'xl/sharedStrings.xml' in archive.namelist():
            shared = [''.join(text.text or '' for text in item.iter(SHEET + 't'))
                      for item in read_xml(archive, 'xl/sharedStrings.xml').iter(SHEET + 'si')]
        sheet_rels = relationships(archive, path)
        links = {}
        for link in xml.iter(SHEET + 'hyperlink'):
            target = sheet_rels.get(link.get(REL_ID), {})
            if target.get('TargetMode') != 'External':
                continue
            url = urlsplit(target['Target'])
            if url.scheme not in ('https', 'http') or not url.hostname or url.username or url.password:
                raise ValueError('A aba contém um link externo inválido')
            links[link.attrib['ref']] = target['Target']

        output = []
        columns = tuple('ABCDEFGHIJKLM')
        for row in xml.iter(SHEET + 'row'):
            values = {}
            for cell in row.iter(SHEET + 'c'):
                ref = cell.attrib['r']
                col = re.sub(r'\d+$', '', ref)
                value = cell_text(cell, shared)
                link = links.get(ref)
                if link and (not value or value.strip().lower() in GENERIC_LINK_LABELS):
                    value = link
                elif link and link != value:
                    value = f'{value}\n{link}'
                elif value.strip().lower() in GENERIC_LINK_LABELS:
                    raise ValueError('A cópia não preservou todos os hiperlinks')
                if col not in columns and value.strip():
                    raise ValueError('A aba tem dados além das 13 colunas esperadas')
                values[col] = value
            if any(value.strip() for value in values.values()):
                output.append([values.get(col, '') for col in columns])
        if len(output) < 2 or 'Prioridade' not in output[0] or 'Município' not in output[0]:
            raise ValueError('Cabeçalhos da aba Prospecção ausentes')
        return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('xlsx', type=Path)
    parser.add_argument('csv', type=Path)
    args = parser.parse_args()
    try:
        rows = rows_from_workbook(args.xlsx)
        handle = os.open(args.csv, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(handle, 'w', encoding='utf-8-sig', newline='') as file:
            csv.writer(file).writerows(rows)
    except (OSError, BadZipFile, ElementTree.ParseError, ValueError, IndexError, KeyError, StopIteration):
        parser.exit(1, 'Conversão interrompida. Confira a aba Prospecção, os hiperlinks e se o destino é novo.\n')
    print(f'CSV privado preparado com {len(rows) - 1} registros.')


if __name__ == '__main__':
    main()
