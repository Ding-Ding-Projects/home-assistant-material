import os
from common import board, ic, TITLEBAR, TONES_JS, I

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'canvases', '57-builders') + os.sep
P = lambda n: I[n]

PANEL = """<section class="dock pnl {{%(v)s.cls}}" style="grid-area:{{%(v)s.area}}" aria-label="{{%(v)s.n}}"><div class="dtabs"><sc-for list="{{%(v)s.tabs}}" as="t" hint-placeholder-count="2"><div class="dt {{t.cls}}" draggable="true">{{t.n}}<sc-if value="{{t.on}}" hint-placeholder-val="{{ true }}"><span class="xl" aria-label="Close {{t.n}}">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></sc-if></div></sc-for><span class="grow"></span><button class="ib" aria-label="More for {{%(v)s.n}}">""" + ic('more', 's') + """</button></div><div class="dbody col" style="gap:8px"><sc-for list="{{%(v)s.rows}}" as="r" hint-placeholder-count="4"><div class="sk" style="width:{{r}}%%"></div></sc-for></div></section>"""


def dock_board():
    css = """
.ws{flex:1;display:grid;gap:8px;padding:0 12px 12px;grid-template-columns:260px 1fr 340px;grid-template-rows:1fr 220px;grid-template-areas:"a b c" "a d c";min-height:640px;position:relative}
.ws.phone{grid-template-columns:1fr;grid-template-rows:auto;grid-template-areas:"b" "a" "c" "d"}
.sk{height:14px;border-radius:7px;background:var(--sl3)}
.ib{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;color:var(--onv)}
.pnl.lifted{opacity:.4}
.zones{position:absolute;inset:0 12px 12px;pointer-events:none}
.zone{position:absolute;border-radius:20px;background:color-mix(in srgb,var(--p) 18%,transparent);border:2px solid var(--p);animation:pop .3s both}
.still .zone{animation:none}
.cross{position:absolute;left:662px;top:44%;transform:translate(-50%,-50%);display:grid;grid-template-columns:repeat(3,52px);grid-template-rows:repeat(3,52px);gap:6px}
.cross b{border-radius:14px;background:var(--sl3);box-shadow:0 4px 14px rgba(0,0,0,.18);display:grid;place-items:center;color:var(--onv);font-size:11px}
.cross b.hot{background:var(--p);color:var(--on-p)}
.cross b.none{visibility:hidden}
.drag-tab{position:absolute;left:880px;top:300px;padding:8px 14px;border-radius:12px;background:var(--sl4);box-shadow:0 10px 28px rgba(0,0,0,.25);font-weight:600;font-size:13px;transform:rotate(-2deg)}
.float{position:absolute;right:60px;top:120px;width:360px;height:260px;border-radius:24px;background:var(--sl1);box-shadow:0 18px 50px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden;animation:pop .35s both}
.still .float{animation:none}
.float .fh{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 16px;background:var(--sl3);cursor:move;font-weight:600;font-size:13px}
.ann{position:absolute;padding:8px 12px;border-radius:12px;background:var(--inv,#2f3033);color:#f1f0f4;font-size:12px;max-width:240px;box-shadow:0 6px 18px rgba(0,0,0,.2)}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + """
<header class="row" style="gap:12px;padding:4px 16px 10px;flex-wrap:wrap"><b class="tm grow">{{title}}</b><span class="bs mu">{{sub}}</span><button class="btn tonal sm">""" + ic('reset') + """Reset layout</button><button class="btn text sm">""" + ic('history') + """Layouts</button></header>
<div class="ws {{wsCls}}">
""" + PANEL % {'v': 'p1'} + PANEL % {'v': 'p2'} + PANEL % {'v': 'p3'} + PANEL % {'v': 'p4'} + """
<sc-if value="{{isDrag}}" hint-placeholder-val="{{ false }}"><div class="zones"><div class="zone" style="left:662px;top:0;width:406px;bottom:228px"></div><div class="cross" aria-hidden="true"><b class="none"></b><b>Top</b><b class="none"></b><b>Left</b><b>Tab</b><b class="hot">Right</b><b class="none"></b><b>Bottom</b><b class="none"></b></div><div class="drag-tab">Log</div><div class="ann" style="left:24px;bottom:260px">Drop on Right: the editor splits and Log takes its right half. Esc puts it back.</div></div></sc-if>
<sc-if value="{{isFloat}}" hint-placeholder-val="{{ false }}"><div class="float" role="dialog" aria-label="Log, floating"><div class="fh">Log<span class="grow"></span><button class="ib" aria-label="Dock Log again">""" + ic('pin', 's') + """</button><button class="ib" aria-label="Close Log">""" + ic('close', 's') + """</button></div><div class="logb grow" style="margin:10px;border-radius:14px"><div class="p">▸ Build every target</div><div>Inno Setup: 46.1 MB, 38 s</div><div class="m">WiX MSI: compressing · 62%</div></div></div><div class="ann" style="right:440px;top:150px">Floating panels stay inside the window and come back where they were after a restart.</div></sc-if>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">{{foot}}</span><span>Keyboard: Ctrl Alt arrows move the focused panel · Ctrl Alt Shift arrows resize it</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'normal';
    const phone=stage==='phone', drag=stage==='dragging', fl=stage==='floating';
    const mk=(n,area,tabs,rows,cls)=>({n,area,cls:cls||'',tabs:tabs.map((t,i)=>({n:t,cls:i===0?'on':'',on:i===0})),rows});
    const p1=mk('Project','a',['Project','Variants'],[70,55,80,60,45,75,50]);
    const p2=mk('Editor','b',['Product and identity','Setup pages','install.iss'],[90,70,85,60,95,40]);
    const p3=mk('Targets','c',['Targets','Toolchains'],[80,65,75,70,85]);
    const p4=mk('Log','d',fl?['Problems']:['Log','Problems'],[85,60,70],drag?'lifted':'');
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      title:'Docked panels',sub:{normal:'Installer studio layout, saved for this project',dragging:'Dragging the Log tab',floating:'Log floating over the studio',phone:'Phone width: panels stack in reading order'}[stage],
      wsCls:phone?'phone':'',p1,p2,p3,p4,isDrag:drag,isFloat:fl,
      foot:phone?'Below 700 pixels the panels stack in reading order; the layout you made returns on a wider window':'Every panel tab can be dragged to a side, into another panel, or out to float'};
  }"""
    return board('Workspaces: docked panels', css, body, logic, ['normal', 'dragging', 'floating', 'phone'])


def tabs_board():
    css = """
.strip{display:flex;align-items:flex-end;gap:2px;padding:6px 12px 0;background:var(--sl2);overflow-x:auto}
.tb2{display:flex;align-items:center;gap:8px;height:40px;padding:0 10px 0 14px;border-radius:14px 14px 0 0;font-size:13px;color:var(--onv);white-space:nowrap;position:relative}
.tb2.on{background:var(--sl0);color:var(--on);font-weight:600}
.tb2 .gdot{width:10px;height:10px;border-radius:50%}
.tb2.pinned{padding:0 12px}
.tb2 .xl{display:inline-flex;align-items:center;gap:2px;font-size:11px;white-space:nowrap}
.grpl{height:26px;padding:0 10px;border-radius:13px;font-size:12px;font-weight:700;display:flex;align-items:center;margin-bottom:7px;color:#fff}
.body{flex:1;display:grid;grid-template-columns:1fr 380px;gap:12px;padding:12px;background:var(--sl0)}
.menu{border-radius:16px;background:var(--sl2);box-shadow:0 10px 30px rgba(0,0,0,.2);padding:6px 0;width:280px;animation:pop .25s both}
.still .menu{animation:none}
.menu .mi{display:flex;align-items:center;gap:12px;height:44px;padding:0 16px;font-size:14px}
.menu .mi.hot{background:var(--sl4)}
.menu .sep{height:1px;background:var(--outv);margin:6px 0}
.menu .kb{margin-left:auto;font-size:12px;color:var(--onv)}
.catgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.catgrid .ci{display:flex;gap:10px;align-items:center;padding:12px;border-radius:14px;background:var(--sl1);font-size:13px}
.catgrid .ci.closed{box-shadow:inset 0 0 0 2px var(--p)}
mark{background:color-mix(in srgb,var(--p) 25%,transparent);color:inherit;border-radius:3px}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + """
<div class="strip" role="tablist" aria-label="Open pages">
<sc-for list="{{tabs}}" as="t" hint-placeholder-count="8"><sc-if value="{{t.grp}}" hint-placeholder-val="{{ false }}"><span class="grpl" style="background:{{t.gc}}">{{t.grp}}</span></sc-if><div class="tb2 {{t.cls}}" role="tab" aria-selected="{{t.sel}}"><sc-if value="{{t.dot}}" hint-placeholder-val="{{ false }}"><span class="gdot" style="background:{{t.dot}}"></span></sc-if><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{t.icon}}"/></svg><sc-if value="{{t.label}}" hint-placeholder-val="{{ true }}"><span>{{t.n}}</span></sc-if><sc-if value="{{t.close}}" hint-placeholder-val="{{ false }}"><span class="xl" aria-label="Close {{t.n}}">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></sc-if></div></sc-for>
<button class="ib" aria-label="New tab" style="margin:0 0 4px 6px;width:36px;height:36px;border-radius:50%;display:grid;place-items:center">""" + ic('plus', 's') + """</button>
</div>
<div class="body">
<div class="col" style="gap:12px">
<h2 class="tl">{{headline}}</h2>
<span class="bm mu">{{sub}}</span>
<sc-if value="{{isMenu}}" hint-placeholder-val="{{ false }}"><div class="menu" role="menu" aria-label="Tab Targets"><sc-for list="{{menu}}" as="m" hint-placeholder-count="9"><sc-if value="{{m.sep}}" hint-placeholder-val="{{ false }}"><div class="sep"></div></sc-if><sc-if value="{{m.n}}" hint-placeholder-val="{{ true }}"><div class="mi {{m.cls}}" role="menuitem">{{m.n}}<span class="kb">{{m.k}}</span></div></sc-if></sc-for></div></sc-if>
<sc-if value="{{isSearch}}" hint-placeholder-val="{{ false }}"><div class="col" style="gap:8px;max-width:560px"><div class="find" style="height:48px">""" + ic('search') + """<span class="grow">^(build|log)</span><span class="tag mono">.*</span><span class="tag g">Valid</span></div><sc-for list="{{results}}" as="r" hint-placeholder-count="3"><div class="vt"><span class="lead" style="background:var(--sl3)"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{r.icon}}"/></svg></span><div class="col grow"><b><mark>{{r.m}}</mark>{{r.rest}}</b><span class="bs mu">{{r.s}}</span></div><button class="btn text sm">Go to</button><button class="btn text sm">Close</button></div></sc-for><div class="row" style="gap:8px"><button class="btn tonal sm">Close all 3 matches</button><span class="bs mu">Asks first, and can be undone</span></div></div></sc-if>
<sc-if value="{{isCatalog}}" hint-placeholder-val="{{ false }}"><div class="col" style="gap:10px"><div class="row" style="gap:8px"><button class="btn fill sm">Open every tab</button><span class="bs mu">Reopens the 3 tabs you closed, in page order</span></div><div class="catgrid"><sc-for list="{{catalog}}" as="c" hint-placeholder-count="8"><div class="ci {{c.cls}}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{c.icon}}"/></svg><span class="grow">{{c.n}}</span><span class="tag {{c.tc}}">{{c.s}}</span></div></sc-for></div></div></sc-if>
</div>
<div class="col" style="gap:10px"><div class="note">""" + ic('pin') + """<span>Pinned tabs keep only their icon and never close with Close others.</span></div><div class="note">""" + ic('layers') + """<span>Groups fold to their label; drag a tab onto a label to add it.</span></div><div class="note g">""" + ic('check') + """<span>Every tab and destination is open on a fresh install. A tab you close stays closed until you reopen it.</span></div></div>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Ctrl Tab and Ctrl Shift Tab move between tabs · Ctrl W closes · Ctrl Shift T reopens</span><span>Middle-click closes a tab</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'groups';
    const ic=n=>({pkg:'""" + P('pkg') + """',grid:'""" + P('grid') + """',rocket:'""" + P('rocket') + """',server:'""" + P('server') + """',disk:'""" + P('disk') + """',code:'""" + P('code') + """',history:'""" + P('history') + """',file:'""" + P('file') + """',build:'""" + P('build') + """'})[n];
    const T=[['Home','rocket','pinned','',''],['Settings','server','pinned','',''],['Installer studio','pkg','','Weather Board','#00639b'],['Targets','build','on','','#00639b'],['Log','file','','','#00639b'],['Web app builder','grid','','Plant Swap','#1f5e3a'],['Deploy','rocket','','','#1f5e3a'],['Virtual disks','disk','','',''],['Changes','history','','','']];
    const closed=stage==='catalog';
    const tabs=T.filter(t=>!(closed&&['Log','Virtual disks','Changes'].includes(t[0]))).map(t=>({n:t[0],icon:ic(t[1]),cls:t[2],sel:String(t[2]==='on'),grp:t[3],gc:t[4],dot:t[3]?'':t[4],label:t[2]!=='pinned',close:t[2]==='on'}));
    const menu=[['Close','Ctrl W'],['Close others',''],['Close to the right',''],[null],['Pin','',''],['Add to a new group',''],['Move to group: Plant Swap','','hot'],[null],['Move to a new window',''],['Reopen closed tab','Ctrl Shift T']].map(m=>m[0]===null?{sep:true}:{n:m[0],k:m[1]||'',cls:m[2]||''});
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),tabs,
      headline:{groups:'Tabs in groups, with pins','context menu':'Everything a tab can do','tab search':'Find and close tabs by pattern',catalog:'New tab: every destination'}[stage],
      sub:{groups:'Weather Board and Plant Swap each keep their tabs together; Home and Settings are pinned.','context menu':'Right-click, Shift F10 or the Menu key opens this on the focused tab.','tab search':'The full pattern builder works here; matches update as you type.',catalog:'Closed tabs are outlined. Nothing opens twice.'}[stage],
      isMenu:stage==='context menu',isSearch:stage==='tab search',isCatalog:closed,menu,
      results:[['Build','','Installer studio · Weather Board','build'],['Log','','Installer studio · Weather Board','file'],['Build',' log','Web app builder · Plant Swap','file']].map(r=>({m:r[0],rest:r[1],s:r[2],icon:ic(r[3])})),
      catalog:[['Home','rocket','Open',''],['Settings','server','Open',''],['Installer studio','pkg','Open',''],['Web app builder','grid','Open',''],['Log','file','Closed','p'],['Virtual disks','disk','Closed','p'],['Changes','history','Closed','p'],['Extensions','code','Open','']].map(c=>({n:c[0],icon:ic(c[1]),s:c[2],tc:c[3],cls:c[2]==='Closed'?'closed':''}))};
  }"""
    return board('Workspaces: tabs', css, body, logic, ['groups', 'context menu', 'tab search', 'catalog'])


if __name__ == '__main__':
    for name, fn in [('WorkspaceDock', dock_board), ('WorkspaceTabs', tabs_board)]:
        open(OUT + name + '.dc.html', 'w', encoding='utf-8').write(fn())
        print('wrote', name)
