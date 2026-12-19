"""Build assets/js/fitment-data.js from the two vehicle fitment spreadsheets.

Both spreadsheets are opened read-only and never modified. Run again after either
spreadsheet is updated:

    python3 tools/build_fitment_data.py \
        "../DUBSHOP_Philippine_Stock_Wheel_Tire_Research.xlsx" \
        "../PH_Car_PCD_Fitment_2000-2026.xlsx"

Main file (research): baseline stock tire sizes, each with its source and source class.
Supplementary file (PCD guide): generation years, PCD, centre bore, thread, stock rim,
offset and tire sizes. The website uses it only to fill gaps, and shows every
disagreement between the two files instead of choosing one silently.
Nothing is invented: a value that is not in a spreadsheet is left out.
"""
import hashlib, json, os, re, sys
from datetime import date
import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'js', 'fitment-data.js')
TIRE = re.compile(r'(?:LT)?(\d{3})\s*/\s*(\d{2})\s*Z?R\s*(\d{2})(?:\s*(\d{2,3})([A-Z]))?', re.I)
COMMERCIAL = re.compile(r'(\d{3})\s*R\s*(\d{2})\s*C\b', re.I)


def sha(path):
    return hashlib.sha256(open(path, 'rb').read()).hexdigest()


def parse_tires(text):
    """'185/55 R16 87H; 185/60 R15' -> list of tire dicts. Unreadable parts are kept as text."""
    out = []
    for part in re.split(r'[;,]', str(text or '')):
        part = part.strip()
        if not part:
            continue
        note = None
        m = re.search(r'\(([^)]*)\)', part)
        if m:
            note = m.group(1).strip(); part = part[:m.start()].strip()
        t = TIRE.search(part)
        if t:
            d = {'size': f'{t.group(1)}/{t.group(2)}R{t.group(3)}', 'w': int(t.group(1)), 'a': int(t.group(2)), 'r': int(t.group(3))}
            if t.group(4):
                d['load'] = int(t.group(4)); d['speed'] = t.group(5).upper()
        else:
            c = COMMERCIAL.search(part)
            d = {'size': f'{c.group(1)}R{c.group(2)}C', 'w': int(c.group(1)), 'r': int(c.group(2)), 'commercial': True} if c else {'size': part, 'unparsed': True}
        if note:
            d['note'] = note
        out.append(d)
    return out


def research_years(text):
    """Only years written in the cell are used. 'Various years' -> no year."""
    s = str(text or '')
    m = re.search(r'\b(19|20)(\d{2})\s*\+', s)
    if m:
        return int(m.group(1) + m.group(2)), None          # open-ended, e.g. 2024+
    ys = [int(y) for y in re.findall(r'\b(?:19|20)\d{2}\b', s)]
    if ys:
        return min(ys), max(ys)
    return None, None


def source_class(text):
    t = str(text or '').lower()
    if 'official' in t:
        return 'official'
    if 'aggregator' in t or 'retailer' in t:
        return 'common'
    if 'procurement' in t:
        return 'fleet'
    return 'other'


def read_research(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb['Vehicle Fitment']
    rows = list(ws.iter_rows(values_only=True))
    head = [str(h).strip() for h in rows[0]]
    idx = {h: i for i, h in enumerate(head)}
    out = []
    for n, r in enumerate(rows[1:], start=2):
        if not r or not r[0]:
            continue
        g = lambda k: r[idx[k]] if idx.get(k) is not None and idx[k] < len(r) else None
        y0, y1 = research_years(g('Model year / generation'))
        out.append({
            'row': n, 'make': str(g('Brand')).strip(), 'model': str(g('Model')).strip(),
            'yearText': g('Model year / generation'), 'yearFrom': y0, 'yearTo': y1,
            'variant': g('Variant / trim'), 'tires': parse_tires(g('Tire size reported')),
            'wheel': g('Wheel diameter / wheel spec'), 'notes': g('Evidence notes'),
            'sourceClass': source_class(g('Source class / confidence')), 'sourceLabel': g('Source class / confidence'),
            'url': g('Source URL'),
        })
    sources = []
    if 'Sources' in wb.sheetnames:
        s = list(wb['Sources'].iter_rows(values_only=True))
        for r in s[1:]:
            if r and r[0]:
                sources.append({'name': r[0], 'type': r[1], 'scope': r[2], 'url': r[3]})
    return out, sources


def nums(text):
    return [float(x) for x in re.findall(r'-?\d+(?:\.\d+)?', str(text or ''))]


def read_supplement(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb['PCD List']
    rows = list(ws.iter_rows(values_only=True))
    hi = next(i for i, r in enumerate(rows) if r and r[0] == 'Brand')
    head = [str(h).strip() if h else '' for h in rows[hi]]
    idx = {h: i for i, h in enumerate(head)}
    out = []
    for n, r in enumerate(rows[hi + 1:], start=hi + 2):
        if not r or not r[0]:
            continue
        g = lambda k: r[idx[k]] if k in idx and idx[k] < len(r) else None
        pcd = str(g('PCD (Bolt Pattern)') or '').replace(' ', '')
        pm = re.fullmatch(r'(\d)x(\d{3}(?:\.\d)?)', pcd)
        # 'ET39' or 'ET39-45' (a range, not a negative number); a leading minus is kept: 'ET-10'
        m_et = re.fullmatch(r'ET\s*(-?\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?', str(g('Stock Offset (ET)') or '').strip())
        et = [float(m_et.group(1))] + ([float(m_et.group(2))] if m_et and m_et.group(2) else []) if m_et else []
        rims = []
        for part in re.split(r'/', str(g('Stock Rim Size') or '')):
            m = re.search(r'(\d{2})\s*x\s*(\d{1,2}(?:\.\d)?)', part)
            if m:
                rims.append({'d': int(m.group(1)), 'w': float(m.group(2))})
        cb = nums(g('Center Bore (mm)'))
        out.append({
            'row': n, 'make': str(g('Brand')).strip(), 'model': str(g('Model')).strip(),
            'gen': g('Generation / Code'), 'yearFrom': g('Year From'), 'yearTo': g('Year To'),
            'body': g('Body Type'), 'pcd': pcd or None,
            'holes': int(pm.group(1)) if pm else None, 'pcdMm': float(pm.group(2)) if pm else None,
            'cb': cb[0] if cb else None, 'thread': g('Thread / Fastener'),
            'rims': rims, 'rimText': g('Stock Rim Size'),
            'et': [min(et), max(et)] if et else None, 'etText': g('Stock Offset (ET)'),
            'tires': parse_tires(g('Stock Tire Size')), 'confidence': g('Confidence'), 'notes': g('Notes'),
        })
    return out


SUP_COLS = ['row', 'make', 'model', 'gen', 'yearFrom', 'yearTo', 'pcd', 'holes', 'pcdMm', 'cb', 'thread',
            'rims', 'rimText', 'et', 'etText', 'tires', 'confidence', 'notes']


def main(research_path, supplement_path):
    research, sources = read_research(research_path)
    supplement = read_supplement(supplement_path)
    data = {
        'generated': date.today().isoformat(),
        'files': {
            'research': {'name': os.path.basename(research_path), 'sha256': sha(research_path), 'rows': len(research)},
            'supplement': {'name': os.path.basename(supplement_path), 'sha256': sha(supplement_path), 'rows': len(supplement)},
        },
        'sources': sources, 'research': research,
        # 280 rows: sent as column list + value rows (about half the size); fitment.js expands them
        'supplementCols': SUP_COLS,
        'supplementRows': [[r.get(c) for c in SUP_COLS] for r in supplement],
    }
    js = ('// Generated by tools/build_fitment_data.py — do not edit by hand; edit the spreadsheets and re-run.\n'
          '// research = main reference (baseline stock tire sizes); supplement = PCD guide (fills gaps, conflicts shown).\n'
          'window.DUB_FITMENT = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':'), default=str) + ';\n')
    open(OUT, 'w').write(js)
    unparsed = [(r['row'], t['size']) for r in research + supplement for t in r['tires'] if t.get('unparsed')]
    print(f'research {len(research)} rows, supplement {len(supplement)} rows, sources {len(sources)}; {os.path.getsize(OUT)//1024} KB -> {os.path.relpath(OUT, ROOT)}')
    if unparsed:
        print('tire sizes kept as text (not used for calculations):', unparsed)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
