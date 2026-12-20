import os, sqlite3, json
db = sqlite3.connect(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'RKStorage.db'))
rows = db.execute("select key, value from catalystLocalStorage where key like 'kissmobile:captions:v2:%'").fetchall()
for key, value in rows:
    data = json.loads(value)
    cues = data.get('value', {}).get('cues', [])
    print(key, len(cues), data.get('value', {}).get('trackKey'))
