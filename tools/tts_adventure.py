#!/usr/bin/env python3
"""小安的紀錄大冒險：用 Google Cloud Text-to-Speech 產生全部台詞的音檔。

步驟
1. 匯出台詞：用瀏覽器打開 adventure/index.html，在主控台執行
   copy(JSON.stringify(__voiceLines()))，存成 lines.json（或由 Claude 用 Playwright 匯出）。
2. GOOGLE_TTS_KEY=<API 金鑰> python3 tools/tts_adventure.py lines.json
   會寫入 adventure/audio/<key>.mp3 與 adventure/audio/index.json；已存在的音檔會跳過。
3. 改台詞後重做 1、2，再把 adventure/sw.js 的 VERSION 加 1。
金鑰不要寫進任何檔案或 commit。
"""
import base64, json, os, sys, urllib.request

KEY = os.environ.get('GOOGLE_TTS_KEY') or sys.exit('請設定 GOOGLE_TTS_KEY')
API = 'https://texttospeech.googleapis.com/v1/'
OUT = os.path.join(os.path.dirname(__file__), '..', 'adventure', 'audio')
# 角色：b 小安、o 阿梟督導、d 鹿鹿老師、g 長大的我（聲音名稱、語速）
# 2026-12-28 使用者選 Chirp3-HD（較自然；目前只有 cmn-CN，沒有 cmn-TW）
LANG = 'cmn-CN'
ROLE = {'b': ('cmn-CN-Chirp3-HD-Leda', 1.0), 'o': ('cmn-CN-Chirp3-HD-Orus', 0.95),
        'd': ('cmn-CN-Chirp3-HD-Aoede', 0.93), 'g': ('cmn-CN-Chirp3-HD-Leda', 0.95)}
# 感性、難過的台詞放慢
SAD = ('中風', '說不出話', '紅字', '哭', '懷疑', '抖', '害怕', '睡不著', '離家', '平安符', '撐不住', '愣在')

def call(path, body=None):
    req = urllib.request.Request(API + path + ('&' if '?' in path else '?') + 'key=' + KEY,
                                 data=json.dumps(body).encode() if body else None,
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)

def pick_voices():
    vs = call('voices?languageCode=cmn-TW')['voices']
    rank = lambda v: (0 if 'Chirp3-HD' in v['name'] else 1 if 'Wavenet' in v['name'] else 2, v['name'])
    by = {'F': sorted([v for v in vs if v['ssmlGender'] == 'FEMALE'], key=rank),
          'M': sorted([v for v in vs if v['ssmlGender'] == 'MALE'], key=rank)}
    return by

def main():
    lines = json.load(open(sys.argv[1], encoding='utf-8'))
    os.makedirs(OUT, exist_ok=True)
    idx_path = os.path.join(OUT, 'index.json')
    idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {}
    keep = {}
    for ln in lines:
        k, f = ln['key'], ln['key'] + '.mp3'
        keep[k] = f
        if os.path.exists(os.path.join(OUT, f)):
            continue
        name, rate = ROLE.get(ln['who'], ROLE['b'])
        if any(w in ln['text'] for w in SAD):
            rate = round(rate * 0.9, 2)
        cfg = {'audioEncoding': 'MP3', 'speakingRate': rate}
        r = call('text:synthesize', {'input': {'text': ln['text']},
                                     'voice': {'languageCode': LANG, 'name': name}, 'audioConfig': cfg})
        v = {'name': name}
        open(os.path.join(OUT, f), 'wb').write(base64.b64decode(r['audioContent']))
        print(ln['who'], v['name'], ln['text'][:20])
    json.dump(keep, open(idx_path, 'w'), ensure_ascii=False, indent=0)
    for f in os.listdir(OUT):
        if f.endswith('.mp3') and f not in keep.values():
            os.remove(os.path.join(OUT, f))
    print('完成', len(keep), '句')

main()
