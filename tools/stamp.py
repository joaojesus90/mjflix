# Marca a versão e muda o endereço dos ficheiros, para nenhum browser ficar preso à versão antiga.
import datetime, json, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
now = datetime.datetime.now(datetime.timezone.utc)
iso, v = now.strftime('%Y-%m-%dT%H:%M:%SZ'), now.strftime('%Y%m%d%H%M%S')
p = root / 'index.html'
h = p.read_text()
mods = ['config.js'] + sorted(f'js/{f.name}' for f in (root / 'js').glob('*.js') if f.name != 'app.js')
h = re.sub(r'(<meta name="version" content=")[^"]*', lambda m: m[1] + iso, h)
h = re.sub(r'(<script type="importmap">).*?(</script>)', lambda m: m[1] + json.dumps({'imports': {'./' + x: f'./{x}?v={v}' for x in mods}}) + m[2], h, flags=re.S)
h = re.sub(r'(styles\.css|js/app\.js)(\?v=\d+)?"', lambda m: f'{m[1]}?v={v}"', h)
p.write_text(h)
(root / 'version.json').write_text(json.dumps({'version': iso}) + '\n')
print(iso)
