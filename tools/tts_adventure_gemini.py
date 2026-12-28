#!/usr/bin/env python3
"""小安的紀錄大冒險：用 Gemini API 語音（可指定台灣腔與情緒）產生台詞音檔。

GEMINI_KEY=<AI Studio 金鑰> python3 tools/tts_adventure_gemini.py lines.json [只做前 N 句]
lines.json 由 adventure/index.html 的 __voiceLines() 匯出。需要 ffmpeg。金鑰不要寫進檔案。
"""
import base64, json, os, subprocess, sys, time, urllib.request, urllib.error

KEY = os.environ.get('GEMINI_KEY') or sys.exit('請設定 GEMINI_KEY')
MODEL = os.environ.get('GEMINI_TTS_MODEL', 'gemini-2.5-flash-preview-tts')
OUT = os.environ.get('TTS_OUT') or os.path.join(os.path.dirname(__file__), '..', 'adventure', 'audio')
BASE = '請用台灣國語口音（台灣腔，不要大陸腔、不要兒化音），自然地說出下面這段話，不要唸出任何說明。'
ROLE = {
 'b': ('Aoede', '你是小安，22 歲的台灣女生，語言治療實習生，溫柔、認真、有點緊張。'),
 'o': ('Orus', '你是阿梟督導，40 多歲的台灣男性語言治療師，沉穩、溫和、帶著鼓勵。'),
 'd': ('Sulafat', '你是鹿鹿老師，生活輔導老師，台灣女性，聲音溫暖、慢慢地、讓人安心。'),
 'g': ('Aoede', '你是長大後的小安，已經是成熟、有自信的台灣女性語言治療師，溫柔而堅定。'),
}
SAD = ('中風', '說不出話', '紅字', '哭', '懷疑', '抖', '害怕', '睡不著', '平安符', '撐不住', '愣在', '霧')

def mood(t):
    if any(w in t for w in SAD): return '語氣感性、帶一點難過和哽咽，語速稍慢，句子間自然停頓。'
    if any(w in t for w in ('！', '太好', '很好', '完成', '出發')): return '語氣明亮、開心、有精神。'
    return '語氣自然，像在跟朋友說話。'

def tts(text, who):
    voice, persona = ROLE.get(who, ROLE['b'])
    prompt = f'{BASE}{persona}{mood(text)}\n\n{text}'
    body = {'contents': [{'parts': [{'text': prompt}]}],
            'generationConfig': {'responseModalities': ['AUDIO'],
                                 'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': voice}}}}}
    url = f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent'
    for i in range(5):
        try:
            req = urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json', 'x-goog-api-key': KEY})
            with urllib.request.urlopen(req, timeout=120) as r:
                d = json.load(r)
            return base64.b64decode(d['candidates'][0]['content']['parts'][0]['inlineData']['data'])
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 503): time.sleep(20 * (i + 1)); continue
            raise SystemExit(f'{e.code} {e.read()[:300]}')
    raise SystemExit('重試多次仍失敗')

def main():
    lines = json.load(open(sys.argv[1], encoding='utf-8'))
    if len(sys.argv) > 2: lines = lines[:int(sys.argv[2])]
    os.makedirs(OUT, exist_ok=True)
    idx_path = os.path.join(OUT, 'index.json')
    idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {}
    for ln in lines:
        pcm = tts(ln['text'], ln['who'])
        f = ln['key'] + '.mp3'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', '-',
                        '-b:a', '64k', os.path.join(OUT, f)], input=pcm, check=True)
        idx[ln['key']] = f
        print(ln['who'], ln['text'][:20])
    json.dump(idx, open(idx_path, 'w'), ensure_ascii=False, indent=0)
    print('完成', len(lines), '句')

main()
