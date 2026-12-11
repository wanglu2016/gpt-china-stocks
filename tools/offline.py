"""Write the self-contained edition outside the source directory."""
from pathlib import Path
import sys
import re

base=Path(__file__).resolve().parents[1]
page=(base/'index.html').read_text(encoding='utf-8')
css=(base/'style.css').read_text(encoding='utf-8')
page=page.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>')
def inline(match):
    content=(base/match[1]).read_text(encoding='utf-8')
    assert '</script>' not in content.lower()
    return '<script>'+content+'</script>'
page=re.sub(r'<script src="([^"]+)"></script>',inline,page)
assert '<script src=' not in page
Path(sys.argv[1]).write_text(page,encoding='utf-8')
