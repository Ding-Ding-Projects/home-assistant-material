import os
from common import board, ic, TITLEBAR, TONES_JS, I

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'canvases', '57-builders') + os.sep
P = lambda n: I[n]

HEADER = """<header class="row" style="gap:12px;padding:4px 16px 10px;flex-wrap:wrap">
<span class="sq" style="width:44px;height:44px;border-radius:14px;background:var(--pc);color:var(--on-pc)">""" + ic('grid') + """</span>
<div class="col grow" style="gap:2px;min-width:200px"><b class="tm">Web app builder</b><span class="bs mu">Plant Swap · <span class="mono">plant-swap.webapp.json</span> · {{saved}}</span></div>
<div class="seg" role="tablist" aria-label="Page"><sc-for list="{{pages}}" as="p" hint-placeholder-count="4"><button class="sgb {{p.cls}}" role="tab" aria-selected="{{p.sel}}">{{p.n}}</button></sc-for></div>
<button class="btn tonal sm" aria-label="Undo">""" + ic('undo') + """</button><button class="btn tonal sm" aria-label="Redo">""" + ic('redo') + """</button>
<button class="btn tonal sm">""" + ic('eye') + """Preview</button>
<button class="btn fill sm">""" + ic('rocket') + """Deploy</button>
</header>"""

SEG_CSS = """
.seg{display:flex;padding:4px;border-radius:999px;background:var(--sl2);gap:2px}
.sgb{height:36px;padding:0 14px;border-radius:999px;font-size:13px;font-weight:600;color:var(--onv)}
.sgb.on{background:var(--p);color:var(--on-p)}
"""


def studio_board():
    css = SEG_CSS + """
.studio{grid-template-columns:240px 8px 1fr 8px 320px}
.pal{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.pal .pi{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 6px;border-radius:16px;background:var(--sl1);font-size:12px;font-weight:600;text-align:center;cursor:grab;box-shadow:inset 0 0 0 1px var(--outv)}
.pal .pi.dragging{opacity:.35}
.stage{position:relative;display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;align-items:start;padding:20px;background:repeating-conic-gradient(var(--sl1) 0 25%,var(--sl0) 0 50%) 0 0/24px 24px;overflow:auto}
.dev{width:var(--devw);max-width:100%;background:#fff;color:#1b1c1e;border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.14);overflow:hidden;transition:width .4s cubic-bezier(.2,0,0,1)}
.still .dev{transition:none}
.app-top{display:flex;align-items:center;gap:10px;padding:14px 18px;background:#1f5e3a;color:#fff;font-weight:700}
.app-hero{padding:22px 18px;background:#e7f2ea}
.app-hero h3{margin:0 0 6px;font:700 22px/1.2 inherit}
.app-cards{display:grid;grid-template-columns:repeat(var(--cols),1fr);gap:12px;padding:16px 18px}
.app-card{border-radius:14px;background:#f4f6f4;padding:10px;font-size:13px}
.app-card .ph{height:72px;border-radius:10px;background:linear-gradient(135deg,#9cc8a6,#4f8f62);margin-bottom:8px}
.sel{outline:2px solid var(--p);outline-offset:3px;position:relative;border-radius:12px}
.sel .hd{position:absolute;bottom:-12px;right:12px;z-index:2;height:24px;padding:0 8px;border-radius:8px;background:var(--p);color:var(--on-p);font:600 11px/24px inherit;white-space:nowrap}
.dropline{height:4px;border-radius:2px;background:var(--p);margin:0 18px;box-shadow:0 0 0 4px color-mix(in srgb,var(--p) 25%,transparent)}
.ghost{position:absolute;top:210px;left:52%;padding:10px 14px;border-radius:14px;background:var(--sl3);box-shadow:0 8px 24px rgba(0,0,0,.2);font-size:12px;font-weight:600;display:flex;gap:6px;align-items:center;transform:rotate(-3deg)}
.insp .grp{margin-top:6px}
.kv{display:grid;grid-template-columns:96px 1fr;gap:8px 10px;align-items:center;font-size:13px}
.kv .field{height:40px;font-size:13px}
.empty-ca{display:grid;place-items:center;text-align:center;gap:10px;padding:60px 20px;color:#5b5f5c;font-size:14px;border:2px dashed #c9cfca;border-radius:14px;margin:18px}
@media (max-width:900px){.studio{grid-template-columns:1fr}.sash{display:none}.studio>[aria-label=Canvas]{order:-1}.dtabs{overflow-x:auto}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + HEADER + """
<div class="studio">
<section class="dock" aria-label="Add">
<div class="dtabs"><div class="dt on">Add<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Layers</div></div>
<div class="dbody col" style="gap:12px">
<div class="find" style="height:40px">""" + ic('search') + """<span class="grow bs mu">Find a part</span></div>
<sc-for list="{{palette}}" as="g" hint-placeholder-count="3"><div class="col" style="gap:8px"><span class="grp">{{g.n}}</span><div class="pal"><sc-for list="{{g.items}}" as="it" hint-placeholder-count="4"><div class="pi {{it.cls}}" draggable="true"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="{{it.icon}}"/></svg>{{it.n}}</div></sc-for></div></div></sc-for>
<div class="div"></div>
<span class="grp">Layers</span>
<div class="tree"><sc-for list="{{layers}}" as="l" hint-placeholder-count="7"><div class="ti {{l.cls}}" style="padding-left:{{l.ind}}px"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{l.icon}}"/></svg>{{l.n}}</div></sc-for></div>
</div>
</section>
<div class="sash" role="separator" aria-label="Resize"></div>
<section class="dock" aria-label="Canvas">
<div class="dtabs"><div class="dt on">Home<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Listing</div><div class="dt">Sign in</div><span class="grow"></span><div class="row" style="gap:4px;padding-right:8px"><sc-for list="{{devices}}" as="d" hint-placeholder-count="3"><button class="btn {{d.cls}} sm" aria-label="{{d.n}}" aria-pressed="{{d.on}}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{d.icon}}"/></svg>{{d.w}}</button></sc-for></div></div>
<div class="stage dbody" style="--devw:{{devw}};--cols:{{cols}}">
<div class="dev">
<div class="app-top">""" + ic('pin', 's') + """Plant Swap<span class="grow"></span><span style="font-weight:500;font-size:13px">Sign in</span></div>
<sc-if value="{{isEmpty}}" hint-placeholder-val="{{ false }}"><div class="empty-ca">""" + ic('plus', 'l') + """<b>This page is empty</b><span>Drag a part from the left, or press Ctrl Shift F and type what you need.</span></div></sc-if>
<sc-if value="{{hasContent}}" hint-placeholder-val="{{ true }}"><div>
<div class="app-hero {{heroSel}}"><sc-if value="{{heroIsSel}}" hint-placeholder-val="{{ true }}"><span class="hd">Hero · section</span></sc-if><h3>{{heroTitle}}</h3><span style="font-size:14px;color:#3f4541">Trade cuttings with growers near you.</span></div>
<sc-if value="{{isDrag}}" hint-placeholder-val="{{ false }}"><div style="padding-top:10px"><div class="dropline"></div></div></sc-if>
<div class="app-cards"><sc-for list="{{cards}}" as="c" hint-placeholder-count="3"><div class="app-card"><div class="ph"></div><b>{{c.n}}</b><div style="color:#5b5f5c">{{c.s}}</div></div></sc-for></div>
</div></sc-if>
</div>
<sc-if value="{{isDrag}}" hint-placeholder-val="{{ false }}"><div class="ghost">""" + ic('card', 's') + """Card list</div></sc-if>
</div>
</section>
<div class="sash" role="separator" aria-label="Resize"></div>
<section class="dock insp" aria-label="Inspector">
<div class="dtabs"><div class="dt on">Inspector<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Tokens</div><div class="dt">Data</div></div>
<div class="dbody col" style="gap:14px">
<sc-if value="{{isData}}" hint-placeholder-val="{{ false }}"><div class="col" style="gap:12px">
<span class="grp">Card list · data</span>
<div class="kv"><span class="ll">Source</span><span class="field">listings (SQLite in the container)</span><span class="ll">Filter</span><span class="field mono">status = 'open'</span><span class="ll">Sort</span><span class="field">Newest first</span><span class="ll">Show</span><span class="field">12 per page</span></div>
<span class="grp">Fields</span>
<div class="tree"><sc-for list="{{fields}}" as="f" hint-placeholder-count="4"><div class="ti"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{f.icon}}"/></svg>{{f.n}}<span class="cnt">{{f.t}}</span></div></sc-for></div>
<div class="note">""" + ic('data') + """<span>The canvas shows 3 sample rows. The deployed app reads the real table.</span></div>
</div></sc-if>
<sc-if value="{{isInspect}}" hint-placeholder-val="{{ true }}"><div class="col" style="gap:14px">
<span class="grp">{{inspTitle}}</span>
<div class="kv"><sc-for list="{{props}}" as="p" hint-placeholder-count="6"><span class="ll">{{p.l}}</span><span class="field">{{p.v}}</span></sc-for></div>
<span class="grp">At this width</span>
<div class="row" style="gap:8px;flex-wrap:wrap"><span class="chipx on">{{bp}}</span><span class="chipx">Override here</span></div>
<span class="grp">Accessibility</span>
<div class="note g">""" + ic('check') + """<span>Heading level 1, contrast 9.8 to 1, reads first.</span></div>
</div></sc-if>
</div>
</section>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Saved on every change · Undo keeps 200 steps</span><span>Arrow keys move the selection · Alt + arrows move it in the page</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'selected';
    const ic=n=>({text:'""" + P('text') + """',button:'""" + P('button') + """',image:'""" + P('image') + """',card:'""" + P('card') + """',form:'""" + P('form') + """',nav:'""" + P('nav') + """',grid:'""" + P('grid') + """',map:'""" + P('map') + """',chart:'""" + P('chart') + """',data:'""" + P('data') + """',layers:'""" + P('layers') + """',desktop:'""" + P('desktop') + """',tablet:'""" + P('tablet') + """',phone:'""" + P('phone') + """'})[n];
    const drag=stage==='drag';
    const palette=[['Layout',[['Section','layers'],['Columns','grid'],['Navigation','nav'],['Card list','card']]],['Content',[['Heading','text'],['Image','image'],['Button','button'],['Map','map']]],['Data',[['Form','form'],['Table','data'],['Chart','chart'],['Sign in','button']]]].map(g=>({n:g[0],items:g[1].map(i=>({n:i[0],icon:ic(i[1]),cls:drag&&i[0]==='Card list'?'dragging':''}))}));
    const empty=stage==='empty';
    const L=empty?[[0,'Home','layers','']]:[[0,'Home','layers',''],[14,'Top bar','nav',''],[14,'Hero','layers',stage==='selected'||stage==='responsive'?'on':''],[28,'Heading','text',''],[28,'Lead text','text',''],[14,'Card list','card',stage==='data'?'on':''],[28,'Card','card','']];
    const w=stage==='responsive'?'phone':'desktop';
    const devices=[['Wide','desktop','1280'],['Tablet','tablet','834'],['Phone','phone','390']].map(d=>({n:d[0],icon:ic(d[1]),w:d[2],cls:(d[1]===w)?'tonal':'text',on:String(d[1]===w)}));
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),saved:'Saved 11:06',
      pages:['Design','Data','Logic','Settings'].map((n,i)=>({n,cls:i===(stage==='data'?1:0)?'on':'',sel:String(i===(stage==='data'?1:0))})),
      palette,layers:L.map(l=>({ind:l[0]+12,n:l[1],icon:ic(l[2]),cls:l[3]})),devices,
      devw:w==='phone'?'390px':'100%',cols:w==='phone'?1:3,isEmpty:empty,hasContent:!empty,isDrag:drag,
      heroSel:stage==='selected'||stage==='responsive'?'sel':'',heroIsSel:stage==='selected'||stage==='responsive',heroTitle:'Swap a cutting, grow a friend',
      cards:[['Monstera cutting','2 km away · wants a pothos'],['String of pearls','5 km away · free'],['Fiddle leaf fig','1 km away · wants seeds']].map(c=>({n:c[0],s:c[1]})),
      isData:stage==='data',isInspect:stage!=='data',inspTitle:empty?'Page · Home':'Hero · section',
      props:(empty?[['Title','Home'],['Address','/'],['Layout','One column'],['Background','Surface']]:[['Padding','24 · 18'],['Background','Primary container'],['Corner','None'],['Gap','8'],['Align','Start'],['Shown','Always']]).map(p=>({l:p[0],v:p[1]})),
      bp:w==='phone'?'Phone · padding 16, title 20':'Every width',
      fields:[['photo','image','Image'],['title','text','Text'],['distance','map','Number'],['wants','text','Text']].map(f=>({n:f[0],icon:ic(f[1]),t:f[2]}))};
  }"""
    return board('Web app builder: the studio', css, body, logic, ['selected', 'empty', 'drag', 'responsive', 'data'], h=1195)


def deploy_board():
    css = SEG_CSS + """
.studio{grid-template-columns:1fr 8px 440px}
.tgt{display:grid;grid-template-columns:44px 1fr auto;gap:4px 14px;align-items:center;padding:14px;border-radius:20px;background:var(--sl1);cursor:pointer;box-shadow:inset 0 0 0 1px transparent}
.tgt.on{box-shadow:inset 0 0 0 2px var(--p);background:color-mix(in srgb,var(--p) 6%,var(--sl1))}
.tgt .d{grid-column:2/4;font-size:12px;color:var(--onv)}
.step{display:grid;grid-template-columns:28px 1fr auto;gap:10px;align-items:center;min-height:40px;font-size:14px}
.step .dot{width:24px;height:24px;border-radius:50%;display:grid;place-items:center}
.dot.ok{background:var(--greenc);color:var(--green)}.dot.run{background:var(--pc)}.dot.no{background:var(--errc);color:var(--on-errc)}.dot.wait{background:var(--sl3)}
.spin{width:14px;height:14px;border-radius:50%;border:2px solid transparent;border-top-color:var(--p);animation:spin 1s linear infinite}
.cb{width:20px;height:20px;border-radius:4px;border:2px solid var(--onv);display:grid;place-items:center;flex:none}.cb.on{background:var(--p);border-color:var(--p);color:var(--on-p)}
.confirm{padding:18px;border-radius:24px;background:var(--sl2);display:flex;flex-direction:column;gap:12px}
.url{display:flex;align-items:center;gap:10px;padding:14px;border-radius:16px;background:var(--greenc);color:var(--green);font-weight:600}
@media (max-width:900px){.studio{grid-template-columns:1fr}.sash{display:none}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + HEADER + """
<div class="studio">
<section class="dock" aria-label="Where to deploy">
<div class="dtabs"><div class="dt on">Deploy<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Versions</div></div>
<div class="dbody col" style="gap:10px">
<h2 class="tl">Where should Plant Swap run?</h2>
<span class="bs mu">The project builds into a container image, a Dockerfile and a Compose file. Every target below runs that same image.</span>
<sc-for list="{{targets}}" as="t" hint-placeholder-count="5"><div class="tgt {{t.cls}}" role="radio" aria-checked="{{t.on}}"><span class="lead" style="background:{{t.bg}};color:{{t.fg}}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{t.icon}}"/></svg></span><div class="col"><b>{{t.n}}</b><span class="bs mu">{{t.s}}</span></div><span class="tag {{t.tc}}">{{t.tag}}</span><span class="d">{{t.d}}</span></div></sc-for>
<div class="row" style="gap:8px;margin-top:4px"><button class="btn out sm">""" + ic('down') + """Download the zip</button><span class="bs mu">Dockerfile, compose.yaml, the built app and a README</span></div>
</div>
</section>
<div class="sash" role="separator" aria-label="Resize"></div>
<section class="dock" aria-label="Progress">
<div class="dtabs"><div class="dt on">{{rightTitle}}<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div></div>
<div class="dbody col" style="gap:12px">
<sc-if value="{{isConfirm}}" hint-placeholder-val="{{ false }}"><div class="confirm pop">
<div class="row" style="gap:10px"><span class="lead" style="background:var(--amberc);color:var(--amber)">""" + ic('warn') + """</span><b class="tm">This target costs money</b></div>
<p class="bm" style="margin:0">Fly.io bills your account for the machine while it runs: about $1.94 a month for one shared CPU and 256 MB, plus traffic. The price comes from Fly.io's page today; check it there.</p>
<label class="row" style="gap:10px;font-size:14px"><span class="cb on" aria-hidden="true">""" + ic('check', 's', 'width:14px;height:14px') + """</span>I understand Fly.io will bill me</label>
<div class="row" style="gap:8px"><button class="btn fill sm">Deploy to Fly.io</button><button class="btn text sm">Choose another target</button></div>
</div></sc-if>
<sc-if value="{{hasSteps}}" hint-placeholder-val="{{ true }}"><div class="col" style="gap:4px">
<sc-for list="{{steps}}" as="s" hint-placeholder-count="6"><div class="step"><span class="dot {{s.d}}"><sc-if value="{{s.spin}}" hint-placeholder-val="{{ false }}"><span class="spin"></span></sc-if><sc-if value="{{s.icon}}" hint-placeholder-val="{{ true }}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true" style="width:14px;height:14px"><path d="{{s.icon}}"/></svg></sc-if></span><span>{{s.t}}</span><span class="bs mu">{{s.v}}</span></div></sc-for>
</div></sc-if>
<sc-if value="{{isDone}}" hint-placeholder-val="{{ false }}"><div class="col pop" style="gap:10px"><div class="url">""" + ic('link') + """<span class="grow mono">http://localhost:8080</span><button class="btn tonal sm">Open</button></div><span class="bs mu">Health check passed at 11:09. Version 7 is running; version 6 is kept for one-click rollback.</span></div></sc-if>
<sc-if value="{{isBug}}" hint-placeholder-val="{{ false }}"><div class="note e pop">""" + ic('err') + """<span><b>The health check failed 3 times.</b> The app answered 500 on <span class="mono">/</span>: <span class="mono">no such table: listings</span>. The new version is stopped; version 6 still serves.</span></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn fill sm">Add the missing table and retry</button><button class="btn tonal sm">Show the container log</button></div></sc-if>
<sc-if value="{{isRolled}}" hint-placeholder-val="{{ false }}"><div class="note g pop">""" + ic('history') + """<span><b>Rolled back to version 6</b> at 11:14. Version 7 is kept, stopped, if you want to look at it.</span></div></sc-if>
<div class="logb grow"><sc-for list="{{log}}" as="l" hint-placeholder-count="6"><div class="{{l.c}}">{{l.t}}</div></sc-for></div>
</div>
</section>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Every deploy is a numbered version; any version can be restored</span><span>Credentials for a target are kept in Windows Credential Manager</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'deploying';
    const CH='""" + P('check') + """',ER='""" + P('err') + """',HI='""" + P('history') + """',SV='""" + P('server') + """',CL='""" + P('cloud') + """',DE='""" + P('desktop') + """',CO='""" + P('code') + """';
    const sel=stage==='billable'?1:0;
    const T=[['This computer (Docker)','Docker Desktop 4.37 is running','Free','g',DE,'http://localhost:8080 · stops when Docker stops'],['Fly.io','Signed in','Billed','a',CL,'About $1.94 a month · your Fly.io account'],['A server over SSH','pi@garden.local · Docker 27','Free','g',SV,'Your own machine; reached on your network'],['Home Assistant app','Home Assistant 2026.12 on this network','Free','g',SV,'Runs beside Home Assistant as an app'],['GitHub Container Registry','Image only, pushed to your account','Free','g',CO,'For deploying it somewhere else later']];
    const COL={g:['var(--greenc)','var(--green)'],a:['var(--amberc)','var(--amber)']};
    const targets=T.map((t,i)=>({n:t[0],s:t[1],tag:t[2],tc:t[3],icon:t[4],d:t[5],bg:COL[t[3]][0],fg:COL[t[3]][1],cls:i===sel?'on':'',on:String(i===sel)}));
    const S=[['Check the project','0 problems'],['Build the app','4.1 s'],['Build the container image','plant-swap:7 · 88 MB'],['Start version 7','port 8080'],['Health check','GET / → 200'],['Switch traffic to version 7','']];
    const at={deploying:3,deployed:6,'failed':4,'rolled back':6}[stage]??0;
    const steps=S.map((s,i)=>{let d=i<at?'ok':i===at?'run':'wait';if(stage==='failed'&&i===4)d='no';return {t:s[0],v:i<at?s[1]:'',d,spin:d==='run',icon:d==='ok'?CH:d==='no'?ER:''};});
    if(stage==='rolled back'){steps[5]={t:'Rolled back to version 6',v:'11:14',d:'ok',spin:false,icon:HI};}
    const L={deploying:[['p','▸ Deploy version 7 to This computer (Docker)'],['','docker build -t plant-swap:7 .'],['m',' => [3/5] COPY dist/ /srv/app'],['m',' => exporting layers 88 MB'],['','docker compose up -d app'],['m','Container plant-swap-app-7 Started']],deployed:[['p','▸ Version 7 is live'],['','GET http://localhost:8080/ → 200 in 41 ms'],['','Stopped version 6 (kept for rollback)']],'failed':[['p','▸ Health check'],['e','GET / → 500 (1 of 3)'],['e','GET / → 500 (2 of 3)'],['e','GET / → 500 (3 of 3)'],['e','sqlite3.OperationalError: no such table: listings'],['','Stopped version 7; version 6 still serves']],'rolled back':[['p','▸ Roll back to version 6'],['','docker compose up -d app (plant-swap:6)'],['','GET / → 200 in 38 ms']],billable:[['m','Waiting for you to confirm the cost']],targets:[['m','Pick a target, then Deploy']]}[stage]||[];
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),saved:'Saved 11:06',
      pages:['Design','Data','Logic','Settings'].map((n,i)=>({n,cls:'',sel:'false'})),targets,
      rightTitle:stage==='billable'?'Confirm':'Version 7',isConfirm:stage==='billable',hasSteps:!['billable','targets'].includes(stage),steps,
      isDone:stage==='deployed',isBug:stage==='failed',isRolled:stage==='rolled back',log:L.map(x=>({c:x[0],t:x[1]}))};
  }"""
    return board('Web app builder: deploying', css, body, logic, ['deploying', 'targets', 'billable', 'deployed', 'failed', 'rolled back'])


def preview_board():
    css = SEG_CSS + """
.pv{display:grid;grid-template-columns:repeat(3,auto);gap:24px;justify-content:safe center;align-items:start;padding:24px;overflow:auto}
.frame{display:flex;flex-direction:column;gap:8px;align-items:center}
.scr{background:#fff;color:#1b1c1e;border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.14);overflow:hidden;font-size:12px}
.scr .atb{background:#1f5e3a;color:#fff;padding:10px 12px;font-weight:700}
.scr .hero{background:#e7f2ea;padding:14px 12px}
.scr .hero b{font-size:16px;display:block}
.scr .cards{display:grid;gap:8px;padding:10px 12px}
.scr .c{border-radius:10px;background:#f4f6f4;padding:8px}
.scr .c i{display:block;height:44px;border-radius:8px;background:linear-gradient(135deg,#9cc8a6,#4f8f62);margin-bottom:6px}
.diff{outline:3px solid #ba1a1a;outline-offset:-3px}
.cmp{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:20px}
@media (max-width:900px){.pv{grid-template-columns:1fr}.cmp{grid-template-columns:1fr}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + HEADER + """
<section class="dock" style="margin:0 12px 12px;flex:1" aria-label="Preview">
<div class="dtabs"><div class="dt on">{{tabTitle}}<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><span class="grow"></span><span class="bs mu" style="padding-right:12px">{{hint}}</span></div>
<sc-if value="{{isPreview}}" hint-placeholder-val="{{ true }}"><div class="pv">
<sc-for list="{{frames}}" as="f" hint-placeholder-count="3"><div class="frame"><div class="scr" style="width:{{f.w}}px"><div class="atb">Plant Swap</div><div class="hero"><b>Swap a cutting, grow a friend</b>Trade cuttings with growers near you.</div><div class="cards" style="grid-template-columns:repeat({{f.cols}},1fr)"><div class="c"><i></i>Monstera cutting</div><div class="c"><i></i>String of pearls</div><div class="c"><i></i>Fiddle leaf fig</div></div></div><span class="ll">{{f.n}} · {{f.w}} px</span></div></sc-for>
</div></sc-if>
<sc-if value="{{isCompare}}" hint-placeholder-val="{{ false }}"><div class="cmp">
<sc-for list="{{versions}}" as="v" hint-placeholder-count="2"><div class="col" style="gap:8px"><span class="ll">{{v.n}}</span><div class="scr"><div class="atb">Plant Swap</div><div class="hero {{v.diff}}"><b>{{v.title}}</b>Trade cuttings with growers near you.</div><div class="cards" style="grid-template-columns:repeat(3,1fr)"><div class="c"><i></i>Monstera cutting</div><div class="c"><i></i>String of pearls</div><div class="c"><i></i>Fiddle leaf fig</div></div></div></div></sc-for>
<div class="note" style="grid-column:1/-1">""" + ic('history') + """<span><b>1 change between version 6 and the draft:</b> the hero heading. <a href="#">Restore version 6's heading</a> · <a href="#">Restore all of version 6</a></span></div>
</div></sc-if>
<sc-if value="{{isRestored}}" hint-placeholder-val="{{ false }}"><div class="col" style="padding:24px;gap:12px;max-width:720px">
<div class="note g pop">""" + ic('check') + """<span><b>Version 6's heading is back.</b> The draft is now the same as version 6. Undo puts the new heading back.</span></div>
<div class="tree"><sc-for list="{{history}}" as="h" hint-placeholder-count="5"><div class="ti">""" + ic('history', 's') + """<span class="grow">{{h.t}}</span><span class="bs mu">{{h.w}}</span></div></sc-for></div>
</div></sc-if>
</section>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Previews run the real built app with sample data, not a drawing of it</span><span>Ctrl Shift F, then “Preview at”, picks any width</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'preview';
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),saved:'Saved 11:06',
      pages:['Design','Data','Logic','Settings'].map(n=>({n,cls:'',sel:'false'})),
      tabTitle:{preview:'Preview at every width',compare:'Compare with version 6',restored:'History'}[stage],
      hint:{preview:'Click inside a preview to use the app',compare:'Changed parts are outlined',restored:'Every change, newest first'}[stage],
      isPreview:stage==='preview',isCompare:stage==='compare',isRestored:stage==='restored',
      frames:[['Phone',280,1],['Tablet',420,2],['Wide',600,3]].map(f=>({n:f[0],w:f[1],cols:f[2]})),
      versions:[['Version 6 · live','Swap a cutting, grow a friend',''],['Draft','Free plant cuttings near you','diff']].map(v=>({n:v[0],title:v[1],diff:v[2]})),
      history:[['Restored the hero heading from version 6','11:12'],['Changed the hero heading','11:08'],['Deployed version 6','Yesterday 18:40'],['Added a Card list bound to listings','Yesterday 18:31'],['Created the project from a template','Yesterday 17:02']].map(h=>({t:h[0],w:h[1]}))};
  }"""
    return board('Web app builder: preview, compare and history', css, body, logic, ['preview', 'compare', 'restored'])


def manager_board():
    css = SEG_CSS + """
.grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding:20px}
.proj{border-radius:24px;background:var(--sl1);overflow:hidden;display:flex;flex-direction:column}
.proj .th{height:120px;background:linear-gradient(135deg,var(--a),var(--b));position:relative}
.proj .th .tag{position:absolute;top:10px;left:10px}
.proj .bd{padding:14px;display:flex;flex-direction:column;gap:6px}
.imp{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:20px}
.chk{display:flex;gap:10px;align-items:center;font-size:13px;min-height:32px}
@media (max-width:900px){.grid3,.imp{grid-template-columns:1fr}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + """
<header class="row" style="gap:12px;padding:4px 16px 10px;flex-wrap:wrap"><span class="sq" style="width:44px;height:44px;border-radius:14px;background:var(--pc);color:var(--on-pc)">""" + ic('grid') + """</span><div class="col grow"><b class="tm">Web apps</b><span class="bs mu">4 projects · 2 running</span></div><div class="find" style="width:280px;height:44px">""" + ic('search') + """<span class="grow bs mu">Search projects</span><span class="tag mono">.*</span></div><button class="btn tonal sm">""" + ic('code') + """Import HTML</button><button class="btn fill sm">""" + ic('plus') + """New web app</button></header>
<section class="dock" style="margin:0 12px 12px;flex:1">
<div class="dtabs"><div class="dt on">{{tabTitle}}<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div></div>
<sc-if value="{{isList}}" hint-placeholder-val="{{ true }}"><div class="grid3">
<sc-for list="{{projects}}" as="p" hint-placeholder-count="4"><div class="proj" style="--a:{{p.a}};--b:{{p.b}}"><div class="th"><span class="tag {{p.tc}}">{{p.state}}</span></div><div class="bd"><b>{{p.n}}</b><span class="bs mu">{{p.s}}</span><div class="row" style="gap:6px;margin-top:6px"><button class="btn tonal sm">Open</button><button class="btn text sm">{{p.act}}</button></div></div></div></sc-for>
</div></sc-if>
<sc-if value="{{isImport}}" hint-placeholder-val="{{ false }}"><div class="imp">
<div class="col" style="gap:10px"><h2 class="tl">Imported landing.html</h2><span class="bs mu">Read as a page of parts you can edit. Nothing from the page is run while importing.</span>
<sc-for list="{{found}}" as="f" hint-placeholder-count="6"><div class="chk"><span class="tag {{f.c}}">{{f.v}}</span>{{f.t}}</div></sc-for></div>
<div class="col" style="gap:10px"><div class="note a">""" + ic('warn') + """<span><b>Kept as a code block, listed by name:</b> one inline script (a countdown) and one iframe. They run in the preview inside a sandbox; edit them as code.</span></div><div class="note">""" + ic('image') + """<span>6 images were copied into the project from the folder beside the file. 1 image on another website is linked, not copied.</span></div><div class="row" style="gap:8px"><button class="btn fill sm">Open in the builder</button><button class="btn text sm">Import a different file</button></div></div>
</div></sc-if>
</section>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">The same project file opens here, on the website and in Deploy Assistant</span><span>Each project is a folder with its own git history</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'projects';
    const P=[['Plant Swap','Version 7 · This computer (Docker)','Running','g','#9cc8a6','#1f5e3a','Stop'],['Bake Sale Sign-ups','Version 3 · pi@garden.local','Running','g','#ffd8a8','#b3541e','Stop'],['Book Club','Draft · never deployed','Draft','','#c6d4ff','#3c55a5','Deploy'],['landing.html','Imported 11:20 · not deployed','Imported','p','#e3c8ff','#6b3fa0','Deploy']];
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      tabTitle:stage==='import'?'Import HTML':'All projects',isList:stage==='projects',isImport:stage==='import',
      projects:P.map(p=>({n:p[0],s:p[1],state:p[2],tc:p[3],a:p[4],b:p[5],act:p[6]})),
      found:[['Read','g','4 sections, 2 headings, 9 text blocks'],['Read','g','1 navigation bar with 5 links'],['Read','g','1 sign-up form with 3 fields'],['Read','g','Colours and fonts as tokens (7 colours, 2 fonts)'],['Code','a','1 inline script'],['Code','a','1 iframe']].map(f=>({v:f[0],c:f[1],t:f[2]}))};
  }"""
    return board('Web app builder: projects and HTML import', css, body, logic, ['projects', 'import'])


if __name__ == '__main__':
    for name, fn in [('BuilderStudio', studio_board), ('BuilderPreview', preview_board), ('BuilderDeploy', deploy_board), ('BuilderProjects', manager_board)]:
        open(OUT + name + '.dc.html', 'w', encoding='utf-8').write(fn())
        print('wrote', name)
