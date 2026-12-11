import os
from common import board, ic, TONES_JS, I

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'canvases', '58-frontend-beside') + os.sep
P = lambda n: I[n]

CHROME_CSS = """
.ha{display:grid;grid-template-columns:72px 1fr;height:100%;min-height:860px;background:var(--sl1)}
.rail{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 0;background:var(--sl2)}
.rail .ri{width:48px;height:40px;border-radius:20px;display:grid;place-items:center;color:var(--onv)}
.rail .ri.on{background:var(--sc);color:var(--on-sc)}
.top{display:flex;align-items:flex-end;gap:2px;padding:8px 12px 0;background:var(--sl1)}
.pt{display:flex;align-items:center;gap:8px;height:40px;padding:0 12px;border-radius:14px 14px 0 0;font-size:13px;color:var(--onv);white-space:nowrap}
.pt.on{background:var(--sl0);color:var(--on);font-weight:600}
.work{display:grid;grid-template-columns:1fr 8px var(--side,0px);gap:0;height:calc(100% - 48px);background:var(--sl0)}
.pagec{padding:20px 24px;overflow:hidden}
.sash{background:var(--sl2);cursor:col-resize;display:grid;place-items:center}
.sash::after{content:'';width:3px;height:36px;border-radius:2px;background:var(--outv)}
.side{display:flex;flex-direction:column;background:var(--sl1);border-left:1px solid var(--outv);min-width:0}
.sidehd{display:flex;align-items:center;gap:6px;padding:6px 8px 0;background:var(--sl2)}
.sidehd .dt{display:flex;align-items:center;gap:8px;height:38px;padding:0 10px;border-radius:12px 12px 0 0;font-size:13px;color:var(--onv);white-space:nowrap}
.sidehd .dt.on{background:var(--sl0);color:var(--on);font-weight:600}
.frame{flex:1;margin:0;background:var(--sl0);padding:16px;overflow:hidden;position:relative}
.frame.split{display:grid;grid-template-rows:1fr 8px 1fr;padding:0}
.frame.split > div{padding:14px;overflow:hidden}
.rowc{display:flex;align-items:center;gap:12px;min-height:52px;padding:0 14px;border-radius:16px;background:var(--sl1);margin-bottom:8px;font-size:14px}
.rowc .dotc{width:28px;height:28px;border-radius:50%;background:var(--pc)}
.card2{border-radius:20px;background:var(--sl1);padding:14px;margin-bottom:10px}
.float{position:absolute;right:32px;top:120px;width:380px;height:300px;border-radius:24px;background:var(--sl1);box-shadow:0 18px 50px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden;animation:pop .35s both}
.still .float{animation:none}
.menu{position:absolute;left:300px;top:96px;width:300px;border-radius:16px;background:var(--sl2);box-shadow:0 10px 30px rgba(0,0,0,.2);padding:6px 0;animation:pop .25s both}
.still .menu{animation:none}
.menu .mi{display:flex;align-items:center;gap:12px;height:44px;padding:0 16px;font-size:14px}
.menu .mi.hot{background:var(--sl4);font-weight:600}
.menu .sep{height:1px;background:var(--outv);margin:6px 0}
.menu .kb{margin-left:auto;font-size:12px;color:var(--onv)}
.sheet{position:absolute;inset:auto 0 0 0;height:72%;border-radius:28px 28px 0 0;background:var(--sl1);box-shadow:0 -10px 40px rgba(0,0,0,.25);display:flex;flex-direction:column;animation:pop .3s both}
.still .sheet{animation:none}
.grab{width:36px;height:4px;border-radius:2px;background:var(--outv);margin:10px auto}
.ann{position:absolute;padding:8px 12px;border-radius:12px;background:#2f3033;color:#f1f0f4;font-size:12px;max-width:260px;box-shadow:0 6px 18px rgba(0,0,0,.2)}
"""


def page_devices():
    return """<h2 class="tl" style="margin:0 0 12px">Devices</h2><sc-for list="{{devices}}" as="d" hint-placeholder-count="5"><div class="rowc"><span class="dotc"></span><span class="grow">{{d.n}}</span><span class="bs mu">{{d.a}}</span></div></sc-for>"""


def beside_board():
    body = """<div class="m3 {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}};position:relative;height:100%">
<div class="ha" style="{{haStyle}}">
<sc-if value="{{notPhone}}" hint-placeholder-val="{{ true }}"><nav class="rail" aria-label="Rail"><span class="ri">""" + ic('grid') + """</span><span class="ri on">""" + ic('server') + """</span><span class="ri">""" + ic('history') + """</span><span class="ri">""" + ic('data') + """</span></nav></sc-if>
<div style="min-width:0">
<div class="top" role="tablist" aria-label="Open pages"><sc-for list="{{tabs}}" as="t" hint-placeholder-count="5"><div class="pt {{t.cls}}" role="tab">{{t.n}}</div></sc-for></div>
<div class="work" style="--side:{{side}}">
<div class="pagec">""" + page_devices() + """</div>
<sc-if value="{{hasSide}}" hint-placeholder-val="{{ true }}"><div class="sash" role="separator" aria-label="Resize the side pages"></div></sc-if>
<sc-if value="{{hasSide}}" hint-placeholder-val="{{ true }}"><aside class="side" aria-label="Pages beside">
<div class="sidehd"><sc-for list="{{sideTabs}}" as="s" hint-placeholder-count="2"><div class="dt {{s.cls}}">{{s.n}}<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div></sc-for><span class="grow"></span><button class="btn text sm">Close beside</button></div>
<sc-if value="{{oneBeside}}" hint-placeholder-val="{{ true }}"><div class="frame"><h3 class="tm" style="margin:0 0 10px">Automations</h3><sc-for list="{{autos}}" as="a" hint-placeholder-count="4"><div class="rowc"><span class="dotc" style="background:var(--sc)"></span><span class="grow">{{a}}</span></div></sc-for></div></sc-if>
<sc-if value="{{twoBeside}}" hint-placeholder-val="{{ false }}"><div class="frame split"><div><h3 class="tm" style="margin:0 0 10px">Automations</h3><sc-for list="{{autos}}" as="a" hint-placeholder-count="3"><div class="rowc"><span class="grow">{{a}}</span></div></sc-for></div><div class="sash" style="cursor:row-resize"></div><div><h3 class="tm" style="margin:0 0 10px">Logs</h3><div class="logb" style="height:180px"><div>12:01 Automation triggered: Porch light at sunset</div><div class="m">12:01 light.porch turned on</div></div></div></div></sc-if>
</aside></sc-if>
</div>
</div>
</div>
<sc-if value="{{isFloat}}" hint-placeholder-val="{{ false }}"><div class="float" role="dialog" aria-label="Automations, floating"><div class="sidehd"><div class="dt on">Automations</div><span class="grow"></span><button class="btn text sm">Dock again</button></div><div class="frame"><sc-for list="{{autos}}" as="a" hint-placeholder-count="3"><div class="rowc"><span class="grow">{{a}}</span></div></sc-for></div></div><div class="ann" style="left:120px;bottom:40px">A floating page stays inside the window and comes back where it was after a reload.</div></sc-if>
<sc-if value="{{isPhone}}" hint-placeholder-val="{{ false }}"><div class="sheet" role="dialog" aria-label="Automations"><div class="grab"></div><div class="sidehd" style="background:none"><div class="dt on">Automations</div><span class="grow"></span><button class="btn text sm">Close</button></div><div class="frame"><sc-for list="{{autos}}" as="a" hint-placeholder-count="3"><div class="rowc"><span class="grow">{{a}}</span></div></sc-for></div></div></sc-if>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'one beside';
    const phone=stage==='phone';
    const tabs=['Overview','Devices','Automations','Logs','Settings'].map((n,i)=>({n,cls:i===1?'on':''}));
    const two=stage==='two pages';
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      tabs:phone?tabs.slice(1,2):tabs, notPhone:!phone, haStyle:phone?'grid-template-columns:1fr':'',
      side:stage==='one beside'?'42%':two?'46%':'0px', hasSide:stage==='one beside'||two, oneBeside:stage==='one beside', twoBeside:two,
      sideTabs:(two?['Automations','Logs']:['Automations']).map((n,i)=>({n,cls:i===0?'on':''})),
      isFloat:stage==='floating', isPhone:phone,
      devices:[['Porch light','Front of house'],['Kitchen sensor','Kitchen'],['Thermostat','Hall'],['Doorbell','Front of house'],['Garage door','Garage']].map(d=>({n:d[0],a:d[1]})),
      autos:['Porch light at sunset','Heating schedule','Doorbell notification','Garage left open']};
  }"""
    return board('Frontend: a page beside the page', CHROME_CSS, body, logic, ['one beside', 'two pages', 'floating', 'phone'], h=860)


def menu_board():
    body = """<div class="m3 {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}};position:relative;height:100%">
<div class="ha"><nav class="rail"><span class="ri">""" + ic('grid') + """</span><span class="ri on">""" + ic('server') + """</span><span class="ri">""" + ic('history') + """</span></nav>
<div style="min-width:0"><div class="top"><sc-for list="{{tabs}}" as="t" hint-placeholder-count="5"><div class="pt {{t.cls}}">{{t.n}}</div></sc-for></div>
<div class="work"><div class="pagec">""" + page_devices() + """</div></div></div></div>
<sc-if value="{{isMenu}}" hint-placeholder-val="{{ true }}"><div class="menu" role="menu" aria-label="Tab Automations"><sc-for list="{{menu}}" as="m" hint-placeholder-count="8"><sc-if value="{{m.sep}}" hint-placeholder-val="{{ false }}"><div class="sep"></div></sc-if><sc-if value="{{m.n}}" hint-placeholder-val="{{ true }}"><div class="mi {{m.cls}}" role="menuitem">{{m.n}}<span class="kb">{{m.k}}</span></div></sc-if></sc-for></div><div class="ann" style="left:620px;top:200px">Open beside keeps this page and opens the tab on the right. Ctrl Alt Right does the same for the focused tab.</div></sc-if>
<sc-if value="{{isSetting}}" hint-placeholder-val="{{ false }}"><div class="card2" style="position:absolute;left:320px;top:120px;width:520px;box-shadow:0 10px 30px rgba(0,0,0,.18)"><b class="tm">Pages beside</b><p class="bs mu">Profile &gt; Tabs. Open a page beside the one you are on; the pages beside can sit as tabs, one above the other, or float. Each is the same page, without the rail and tab strip.</p><div class="setting"><span class="col grow"><span class="ll">Open beside from the tab menu</span><span class="bs mu">On by default on wide windows</span></span><span class="sw on" role="switch" aria-checked="true"><i></i></span></div><div class="setting"><span class="col grow"><span class="ll">Reset the pages beside</span><span class="bs mu">Closes them and forgets their layout</span></span><button class="btn tonal sm">Reset</button></div></div></sc-if>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'tab menu';
    const menu=[['Close','Ctrl W'],['Close others',''],[null],['Pin',''],['Add to a group',''],[null],['Open beside','Ctrl Alt Right','hot'],['Open in a new window','']].map(m=>m[0]===null?{sep:true}:{n:m[0],k:m[1]||'',cls:m[2]||''});
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      tabs:['Overview','Devices','Automations','Logs','Settings'].map((n,i)=>({n,cls:i===1?'on':''})),menu,isMenu:stage==='tab menu',isSetting:stage==='setting',
      devices:[['Porch light','Front of house'],['Kitchen sensor','Kitchen'],['Thermostat','Hall']].map(d=>({n:d[0],a:d[1]}))};
  }"""
    return board('Frontend: opening a page beside', CHROME_CSS, body, logic, ['tab menu', 'setting'], h=860)


if __name__ == '__main__':
    import json, re
    os.makedirs(OUT, exist_ok=True)
    B = [('FrontendBeside', beside_board, 'Frontend: a page beside the page', "Shows: a page opened beside the current one in a side workspace with its own tabs, two pages stacked beside, a page floating, and a phone, where a page beside opens as a sheet.\n\nTry: Tweaks > stage (one beside, two pages, floating, phone).\n\nStands for: Open beside. The side workspace is a dock (dockview); each page in it is the same frontend without the rail and tab strip (kiosk mode), so it is the real page.\n\nNot built yet: all of it."),
         ('FrontendBesideMenu', menu_board, 'Frontend: opening a page beside', "Shows: Open beside in a tab's menu, with its shortcut, and the profile setting that turns it off or resets the pages beside.\n\nTry: Tweaks > stage (tab menu, setting).\n\nNot built yet: all of it.")]
    idx = {'v': 3, 'createdOnFiles': {'v': 1, 'at': '2026-12-11T18:00:00Z'}, 'title': 'Home Assistant Material: pages beside', 'launch': {'view': 'canvas', 'page': 'beside'}, 'pages': [{'id': 'beside', 'name': 'Pages beside'}], 'boards': {}, 'notes': {'t-beside': {'x': 0, 'y': -300, 'text': 'Pages beside', 'kind': 'title1', 'maxW': 4000, 'page': 'beside'}}, 'order': [], 'designSystems': []}
    y = 0
    for name, fn, title, note in B:
        src = fn(); open(OUT + name + '.dc.html', 'w', encoding='utf-8').write(src)
        idx['boards'][name + '.dc.html'] = {'x': 0, 'y': y, 'w': 1440, 'h': 860, 'title': title, 'page': 'beside', 'expand': 'fill', 'is_interactive': True}
        idx['notes']['n-' + name] = {'x': 1520, 'y': y, 'w': 360, 'page': 'beside', 'fill': 'blue', 'text': note}
        idx['order'].append(name + '.dc.html'); y += 860 + 240
        print('wrote', name)
    json.dump(idx, open(OUT + 'canvas.json', 'w'), indent=1)
