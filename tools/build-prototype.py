from pathlib import Path
import base64
root=Path(__file__).resolve().parent.parent
p=root/'public'
index=(p/'index.html').read_text()
for name in ['favicon.png','apple-touch-icon.png']:
    data=base64.b64encode((p/name).read_bytes()).decode('ascii')
    index=index.replace('./'+name,'data:image/png;base64,'+data)
style='\n'.join((p/name).read_text() for name in ['style.css','garden.css','studio.css'])
utils=(p/'state-utils.js').read_text().replace('export const ', 'const ').replace('export function ', 'function ')
demo=(root/'tools'/'demo-backend.js').read_text()
app=(p/'app.js').read_text()
for old,new in [('bloom.tracker.view.v5','bloom.launch.demo.view.v1'),('bloom.sidebar.v1','bloom.launch.demo.sidebar.v1'),('bloom.motion.v1','bloom.launch.demo.motion.v1'),('bloom.theme.v3','bloom.launch.demo.theme.v1'),('bloom.studio.explored','bloom.launch.demo.explored')]:
    app=app.replace(old,new)
index=index.replace('<link rel="stylesheet" href="./style.css">\n<link rel="stylesheet" href="./garden.css">\n<link rel="stylesheet" href="./studio.css">','<style>\n'+style+'\n</style>')
def build(first):
    rendered=index.replace('<script type="module" src="./bootstrap.js"></script>', '<script>\n'+utils+'\n'+demo+'\nwindow.BloomBackend.landingFirst = '+('true' if first else 'false')+';\n</script>\n<script>\n'+app.replace('</script','<\\/script')+'\n</script>')
    return rendered.replace('<title>Bloom — Life, at your own pace</title>','<title>Bloom — Interactive preview</title>\n<meta name="robots" content="noindex, nofollow">')
out=root.parent/'Bloom-Launch-Interactive.html'
out.write_text(build(True),encoding='utf-8')
(p/'demo.html').write_text(build(False),encoding='utf-8')
print(out)
print(p/'demo.html')
