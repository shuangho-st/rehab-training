"""產生 teacher/index.html：課程與課表資料取自 adventure/index.html，與小安 App 保持一致。"""
import re, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
g = (root / 'adventure/index.html').read_text(encoding='utf-8')
grab = lambda name: re.search(r'const %s=(.*?);\n(?=\S)' % name, g, re.S).group(1)
api = re.search(r"const API_URL\s*=\s*'([^']+)'", g).group(1)
worlds = json.loads(grab('WORLDS'))
cname = {}
for d in (root).iterdir():
    f = d / 'index.html'
    if f.is_file():
        m = re.search(r"const COURSE_NAME = '([^']+)'", f.read_text(encoding='utf-8'))
        if m: cname[d.name] = m.group(1)
t = (root / 'tools/teacher_template.html').read_text(encoding='utf-8')
t = (t.replace('__API__', api).replace('__COURSES__', grab('COURSES')).replace('__LES__', grab('LES'))
      .replace('__PLAN__', grab('PLAN')).replace('__STAGEWEEK__', grab('STAGE_WEEK')).replace('__CNAME__', json.dumps(cname, ensure_ascii=False))
      .replace('__WORLDS__', json.dumps([[w['name'], [[s['id'], s['title']] for s in w['stages']]] for w in worlds], ensure_ascii=False)))
(root / 'teacher/index.html').write_text(t, encoding='utf-8')
print('ok', len(cname), 'courses')
