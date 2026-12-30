# Breaks the code in one place at a time and shows whether a test notices. Run: python3 eval/tools/break-hook.py  (or break-installer.py)
import subprocess,shutil,tempfile
from concurrent.futures import ThreadPoolExecutor
import os
SRC=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','..'))
M=[("tmp not cleaned","  } finally {\n    fs.rmSync(temporary, { force: true });\n  }\n}\n\nfunction writePlugin","  } finally {}\n}\n\nfunction writePlugin"),
("written in place","replaceFile(target, next, mode, () =>","((t,c,m,k)=>{k();fs.writeFileSync(t,c)})(target, next, mode, () =>"),("no changed check",'throw new Error("it changed while this ran")',"return"),
("exit code ignored","done(code === 0 ? text : null)","done(text)"),("args ignored"," || item.args",""),("case sensitive","file.toLowerCase() === wanted.toLowerCase()","file === wanted"),
("node.exe not matched",r"node(?:\.exe)?)\s+",r"node)\s+"),("only usual settings","[claudeFolder, configFolder].map","[claudeFolder].map"),("only config settings","[claudeFolder, configFolder].map","[configFolder].map"),
("missing hook.js ok",'if (!fs.existsSync(path.join(FOLDER, "hook.js"))) throw','if (false) throw'),("failure exits 0","process.exitCode = 1","process.exitCode = 0"),
("wrong script name",'${CLAUDE_PLUGIN_ROOT}/hook.js"], timeout','${CLAUDE_PLUGIN_ROOT}/hok.js"], timeout'),("timeout 500","timeout: 5 }","timeout: 500 }"),
("goes on after config message","run install-hook.js in the copy.`);\n    return;","run install-hook.js in the copy.`);"),("null group","group?.hooks","group.hooks"),("non-array event","if (!Array.isArray(groups)) continue;",""),
("version ignored","numbers[differs] < OLDEST[differs]","false"),("half backup kept","} finally { fs.rmSync(temporary, { force: true }); }","} finally {}"),("not from home","cwd: os.homedir(), windowsHide","windowsHide")]
def go(m):
    n,a,b=m; s=open(SRC+'/install-hook.js').read()
    if a not in s: return n,'PATTERN NOT FOUND'
    d=tempfile.mkdtemp(); 
    for x in ('test','eval'): 
        try: shutil.copytree(SRC+'/'+x,d+'/'+x)
        except FileNotFoundError: pass
    for x in ('hook.js','SKILL.md'): shutil.copy(SRC+'/'+x,d)
    open(d+'/install-hook.js','w').write(s.replace(a,b,1))
    r=subprocess.run(['node','--test','test/install.test.js'],cwd=d,capture_output=True,text=True,timeout=90); shutil.rmtree(d)
    f=[l[l.index('-')+2:][:62] for l in r.stdout.splitlines() if l.startswith('not ok')]
    return n,('caught: '+f[0]) if f else '*** SURVIVED'
with ThreadPoolExecutor(5) as ex:
    for n,r in ex.map(go,M): print(f'{n:28} {r}',flush=True)
