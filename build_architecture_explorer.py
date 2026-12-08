"""Build a standalone offline explorer from maintained architecture data."""
from pathlib import Path
import json
ROOT = Path(__file__).resolve().parent
DOC = ROOT / 'docs' / 'architecture'
def build():
    template = (DOC / 'explorer.template.html').read_text(encoding='utf-8')
    for name, token in [('catalog', '__CATALOG__'), ('journeys', '__JOURNEYS__')]:
        assert template.count(token) == 1
        value = json.loads((DOC / (name + '.json')).read_text(encoding='utf-8'))
        template = template.replace(token, json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c'))
    return template
if __name__ == '__main__':
    (ROOT / 'architecture-explorer.html').write_text(build(), encoding='utf-8')
