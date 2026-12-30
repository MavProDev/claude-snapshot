# Breaks the code in one place at a time and shows whether a test notices. Run: python3 eval/tools/break-hook.py  (or break-installer.py)
import subprocess,shutil,os,sys,tempfile
from concurrent.futures import ThreadPoolExecutor
import os
SRC=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
M=[("no re-check loop","round < 5","round < 1"),("note saved above","?.project || process.cwd()","?.project || projectAbove(process.cwd()) || process.cwd()"),
("page above not named","has no page of its own","is here"),("git not cleaned","oneLine(clean(line), limit)","oneLine(line, limit)"),
("invisible kept","hideSecrets(visible(shorten(text, RAW)))","hideSecrets(shorten(text, RAW))"),("prune reversed","lastTime(a) < lastTime(b) ? 1 : -1","lastTime(a) < lastTime(b) ? -1 : 1"),
("v1 owner ignored","return line ? line[1] : null;","return null;"),("v1 page hidden","(chosen.substantial || !isVersion1Page(file))","true"),("any quote ends it",r"(?:(?!\\3)[^\\n]){1,300}(?=\\3)|",""),("short ending","tail: 680","tail: 40"),
("later not defused","ended with: ${defuse(oneLine(later.text, 200))}","ended with: ${oneLine(later.text, 200)}"),("locks",'"--no-optional-locks", ',''),
("fsmonitor on",'"-c", "core.fsmonitor=false", ',''),("PEM without end kept", r"|(?:(?:\s|\\[nr])+[A-Za-z0-9+/=]{16,})+", ""),("old git kept","event, git: null","event"),
("no time merge","record[key].time > value.time","false"),("foreign record used","record && sameFolder(record.project, project)","record"),("no claim","{ take: true }","{}"),
("v1 page overwritten","!chosen.substantial && isVersion1Page(file)","false"),("asker not skipped","r.session !== session && (r.long","(r.long"),("deletes any file","note === text && comparable","comparable"),
("real path not compared","a === b || comparable(a) === comparable(b)","a === b")]
ONLY=sys.argv[1].split('|') if len(sys.argv)>1 else None
M=[m for m in M if not ONLY or m[0] in ONLY]
def go(m):
    n,a,b=m; d=tempfile.mkdtemp(); shutil.copytree(SRC+'/test',d+'/test'); s=open(SRC+'/hook.js').read()
    pass
    if a not in s: return n,'PATTERN NOT FOUND'
    open(d+'/hook.js','w').write(s.replace(a,b,1))
    r=subprocess.run(['node','--test','test/hook.test.js'],cwd=d,capture_output=True,text=True,timeout=60); shutil.rmtree(d)
    f=[l[l.index('-')+2:][:60] for l in r.stdout.splitlines() if l.startswith('not ok')]
    return n,('caught: '+f[0]+(f' +{len(f)-1}' if len(f)>1 else '')) if f else '*** SURVIVED'
with ThreadPoolExecutor(5) as ex:
    for n,r in ex.map(go,M): print(f'{n:24} {r}')
