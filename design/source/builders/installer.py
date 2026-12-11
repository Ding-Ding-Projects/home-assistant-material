import os
from common import board, ic, TITLEBAR, TONES_JS

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'canvases', '57-builders') + os.sep

HEADER = """<header class="row" style="gap:12px;padding:4px 16px 10px">
<span class="sq" style="width:44px;height:44px;border-radius:14px;background:var(--pc);color:var(--on-pc)">""" + ic('pkg') + """</span>
<div class="col grow" style="gap:2px"><b class="tm">Installer studio</b><span class="bs mu">{{projName}} · <span class="mono">{{projFile}}</span> · {{saved}}</span></div>
<div class="find" style="width:300px;height:44px">""" + ic('search') + """<span class="grow bs mu">Search the project</span><span class="kbd">Ctrl Shift F</span></div>
<button class="btn tonal sm" aria-label="Undo">""" + ic('undo') + """</button>
<button class="btn tonal sm">""" + ic('convert') + """Open an installer</button>
<button class="btn fill sm" onClick="{{buildAll}}">""" + ic('build') + """Build every target</button>
</header>"""


def project_board():
    css = """
.studio{grid-template-columns:260px 8px 1fr 8px 360px}
.secs .ti{cursor:pointer}
.vendor .nm{font-weight:600;font-size:14px}
.empty{display:grid;place-items:center;text-align:center;padding:48px 24px;gap:16px}
.startc{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;width:100%;max-width:760px}
.startc .c{padding:18px;border-radius:20px;background:var(--sl1);text-align:left;display:flex;flex-direction:column;gap:8px;box-shadow:inset 0 0 0 1px var(--outv)}
.startc .c:hover{background:var(--sl2)}
@media (max-width:900px){.studio{grid-template-columns:1fr}.sash{display:none}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + HEADER + """
<div class="studio">
<section class="dock" aria-label="Project">
<div class="dtabs"><div class="dt on">Project<span class="xl" aria-label="Close Project panel">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Variants</div></div>
<div class="dbody tree secs">
<sc-for list="{{groups}}" as="g" hint-placeholder-count="4"><div class="grp">{{g.n}}</div><sc-for list="{{g.items}}" as="it" hint-placeholder-count="4"><div class="ti {{it.cls}}" onClick="{{it.pick}}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{it.icon}}"/></svg>{{it.n}}<span class="cnt">{{it.c}}</span></div></sc-for></sc-for>
</div>
</section>
<div class="sash" role="separator" aria-label="Resize Project panel"></div>
<section class="dock" aria-label="Editor">
<div class="dtabs"><div class="dt on">{{secTitle}}<span class="xl" aria-label="Close editor tab">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Setup pages</div><div class="dt">install.iss <span class="tag" style="height:20px;font-size:11px">generated</span></div></div>
<sc-if value="{{isEmpty}}" hint-placeholder-val="{{ false }}"><div class="dbody empty enter">
<span class="sq" style="width:72px;height:72px;border-radius:24px;background:var(--pc);color:var(--on-pc)">""" + ic('pkg', 'l') + """</span>
<div class="col" style="gap:6px;max-width:560px"><h1 class="hs">Start an installer project</h1><p class="bm mu">One project builds every installer type below. Nothing is signed unless you ask; an unsigned installer is a full, normal installer.</p></div>
<div class="startc">
<button class="c">""" + ic('folder') + """<b>From a folder</b><span class="bs mu">An app with many files beside its program. The program is found and marked.</span></button>
<button class="c">""" + ic('exe') + """<b>From one program</b><span class="bs mu">A single .exe, packaged with its shortcut and uninstaller.</span></button>
<button class="c">""" + ic('convert') + """<b>From an existing installer</b><span class="bs mu">MSI, Inno Setup, NSIS, Squirrel, 7-Zip, zip or MSIX, turned into a project.</span></button>
</div>
<span class="bs mu">Or drop a folder, a program or an installer anywhere on this window.</span>
</div></sc-if>
<sc-if value="{{isEditing}}" hint-placeholder-val="{{ true }}"><div class="dbody col enter" style="gap:16px">
<div class="row" style="gap:12px"><div class="col grow" style="gap:2px"><h2 class="tl">{{secTitle}}</h2><span class="bs mu">{{secSub}}</span></div><span class="tag g">Every value set</span></div>
<div class="fgrid">
<sc-for list="{{fields}}" as="f" hint-placeholder-count="8"><label class="fld"><span class="ll">{{f.l}}</span><span class="field"><input value="{{f.v}}" aria-label="{{f.l}}" class="{{f.cls}}" style="border:0;background:none;outline:0;width:100%"></span><span class="bs mu">{{f.h}}</span></label></sc-for>
</div>
<div class="col" style="gap:8px"><span class="ll">Install for</span><div class="row" style="gap:8px;flex-wrap:wrap"><span class="chipx on">""" + ic('check', 's', 'width:16px;height:16px') + """This user, no administrator prompt</span><span class="chipx">Everyone on this computer</span><span class="chipx">Let the person choose</span></div></div>
<div class="col" style="gap:8px"><span class="ll">Install folder</span><div class="field" style="height:52px"><span class="k grow">{LocalAppData}\\Programs\\{{projName}}</span><span class="tag">Inno: {localappdata}</span><span class="tag">NSIS: $LOCALAPPDATA</span><span class="tag">WiX: LocalAppDataFolder</span></div><span class="bs mu">Folder constants are written for each installer type; the preview shows how each one spells it.</span></div>
<div class="note">""" + ic('lock') + """<span><b>Signing: Unsigned</b> (the default). Every target builds and installs unsigned; each output says whether it is signed from a real check. <a href="#">Choose a certificate</a></span></div>
</div></sc-if>
</section>
<div class="sash" role="separator" aria-label="Resize Targets panel"></div>
<section class="dock" aria-label="Targets">
<div class="dtabs"><div class="dt on">Targets<span class="xl" aria-label="Close Targets panel">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Toolchains</div></div>
<div class="dbody col" style="gap:8px">
<sc-for list="{{vendors}}" as="v" hint-placeholder-count="7"><div class="vt vendor {{v.cls}}"><span class="lead" style="background:{{v.bg}};color:{{v.fg}}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{v.icon}}"/></svg></span><div class="col grow" style="gap:2px"><span class="nm">{{v.n}}</span><span class="bs mu">{{v.s}}</span></div><sc-if value="{{v.get}}" hint-placeholder-val="{{ false }}"><button class="btn tonal sm">""" + ic('down') + """Get</button></sc-if><sc-if value="{{v.toggle}}" hint-placeholder-val="{{ true }}"><span class="sw {{v.sw}}" role="switch" aria-checked="{{v.on}}" aria-label="Build {{v.n}}"><i></i></span></sc-if></div></sc-for>
<div class="note a" style="margin-top:6px">""" + ic('warn') + """<span>MSIX stays visible but off: it needs the Windows SDK's MakeAppx, which this computer does not have.</span></div>
<div class="div" style="margin:6px 0"></div>
<span class="ll">Where to build</span><div class="row" style="gap:8px;flex-wrap:wrap"><span class="chipx on">This computer</span><span class="chipx">GitHub Actions</span><span class="chipx">A build machine</span></div>
</div>
</section>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Installer studio · project format 1 · <span class="mono">{{projFile}}</span></span><span>Drag panels by their tab to dock them anywhere · Reset layout in the View menu</span></footer>
</div>"""
    logic = """  constructor(p){super(p);this.state={sec:'product'};}
  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'editing';
    const I={pkg:'""" + _p('pkg') + """',file:'""" + _p('file') + """',sc:'""" + _p('shortcut') + """',reg:'""" + _p('reg') + """',path:'""" + _p('path') + """',svc:'""" + _p('svc') + """',lang:'""" + _p('lang') + """',lock:'""" + _p('lock') + """',cloud:'""" + _p('cloud') + """',dlg:'""" + _p('dialog') + """',check:'""" + _p('check') + """',warn:'""" + _p('warn') + """',down:'""" + _p('down') + """',build:'""" + _p('build') + """'};
    const s=this.state;
    const G=[['Product',[['product','Product and identity',I.pkg,''],['upgrade','Upgrades',I.convert||I.pkg,'']]],['Contents',[['files','Files and folders',I.file,'214'],['shortcuts','Shortcuts',I.sc,'2'],['path','PATH and environment',I.path,'1'],['registry','Registry',I.reg,'6'],['assoc','File associations',I.file,'1'],['services','Services',I.svc,'0']]],['Setup',[['prereq','Prerequisites and checks',I.check,'2'],['dialogs','Setup pages and dialogs',I.dlg,'6'],['langs','Languages',I.lang,'2'],['license','License and icon',I.file,'']]],['Build',[['signing','Signing',I.lock,'Off'],['feed','Update feed',I.cloud,''],['cli','Silent and command line',I.path,''],['variants','Build variants',I.build,'2']]]];
    const groups=G.map(g=>({n:g[0],items:g[1].map(it=>({n:it[1],icon:it[2],c:it[3],cls:s.sec===it[0]?'on':'',pick:()=>this.setState({sec:it[0]})}))}));
    const F={product:{t:'Product and identity',sub:'Shown in Apps and Features and in every setup page.',f:[['Product name','Weather Board',''],['Version','2.4.0','Read from WeatherBoard.exe'],['Publisher','Ding Ding Projects',''],['Product code','{3F2A8C41-7B0E-4D2A-9C61-5E0B7D19A2F4}','Made once; kept for upgrades'],['Upgrade code','{B19D4E77-0C55-41F8-8A3E-2D6C90F1E3B8}','Never changes between versions'],['Main program','WeatherBoard.exe','Marked in Files'],['Support link','https://example.org/weather-board',''],['Icon','WeatherBoard.ico','256, 64, 48, 32 and 16 px']]}};
    const sec=F[s.sec]||{t:G.flatMap(g=>g[1]).find(x=>x[0]===s.sec)[1],sub:'Every setting of this section, with a reset beside each value.',f:[['Name','',''],['Value','',''],['Applies to','Every installer type',''],['Condition','Always','']]};
    const toolsMissing=stage==='toolchain missing';
    const V=[['Inno Setup 6.4.3','Ready · pinned, SHA-256 checked','g',I.check],['NSIS 3.11','Ready · pinned, SHA-256 checked','g',I.check],['WiX MSI 5.0.2',toolsMissing?'Not on this computer · 41 MB from the official release':'Ready · pinned, SHA-256 checked',toolsMissing?'a':'g',toolsMissing?I.down:I.check],['Squirrel.Windows 2.0.1','Ready · Setup.exe, RELEASES, full .nupkg','g',I.check],['7-Zip self-extractor 24.09','Ready · pinned, SHA-256 checked','g',I.check],['Portable zip','Built in · nothing to fetch','g',I.check],['MSIX','Needs MakeAppx from the Windows SDK','x',I.warn]];
    const COL={g:['var(--greenc)','var(--green)'],a:['var(--amberc)','var(--amber)'],x:['var(--sl3)','var(--onv)']};
    const vendors=V.map(v=>({n:v[0],s:v[1],icon:v[3],bg:COL[v[2]][0],fg:COL[v[2]][1],cls:v[2]==='x'?'off':'',get:v[2]==='a',toggle:v[2]!=='a',sw:v[2]==='g'?'on':'',on:v[2]==='g'?'true':'false'}));
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      projName:'Weather Board',projFile:'WeatherBoard.isproj.json',saved:'Saved 10:42',
      groups,secTitle:sec.t,secSub:sec.sub,fields:sec.f.map(f=>({l:f[0],v:f[1],h:f[2],cls:''})),
      isEmpty:stage==='empty',isEditing:stage!=='empty',vendors,buildAll:()=>{}};
  }"""
    return board('Installer studio: the project', css, body, logic, ['editing', 'empty', 'toolchain missing'], h=1026)


def _p(name):
    from common import I
    return I[name]


def payload_board():
    css = """
.studio{grid-template-columns:1fr 8px 420px}
.ftree .ti{min-height:36px;font-size:13px;gap:8px}
.ftree .ind{display:inline-block;width:18px;flex:none}
.ftree .main{background:var(--pc);color:var(--on-pc);font-weight:600}
.ftree .clash{background:var(--errc);color:var(--on-errc)}
.drop{border:2px dashed var(--outv);border-radius:20px;display:grid;place-items:center;padding:20px;text-align:center;color:var(--onv);font-size:13px}
.drop.on{border-color:var(--p);background:color-mix(in srgb,var(--p) 8%,transparent);color:var(--p)}
.vdisk{display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:20px;background:var(--sl1)}
@media (max-width:900px){.studio{grid-template-columns:1fr}.sash{display:none}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + HEADER + """
<div class="studio">
<section class="dock" aria-label="Files and folders">
<div class="dtabs"><div class="dt on">Files and folders<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">This computer</div></div>
<div class="dbody col" style="gap:12px">
<div class="row" style="gap:8px;flex-wrap:wrap"><div class="find" style="flex:1;min-width:220px;height:44px">""" + ic('search') + """<span class="grow bs mu">Filter files</span><span class="tag mono">.*</span></div><button class="btn tonal sm">""" + ic('plus') + """Add files</button><button class="btn tonal sm">""" + ic('folder') + """Add a folder</button><button class="btn out sm">""" + ic('disk') + """Fill from a virtual disk</button></div>
<div class="row bs mu" style="gap:16px"><span>{{fileCount}} files · {{folderCount}} folders · {{size}}</span><span class="grow"></span><span>Destination: <span class="mono">{app}</span></span></div>
<div class="tree ftree">
<sc-for list="{{rows}}" as="r" hint-placeholder-count="14"><div class="ti {{r.cls}}"><span class="ind" style="width:{{r.ind}}px"></span><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{r.icon}}"/></svg><span class="grow" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{{r.n}}</span><sc-if value="{{r.tag}}" hint-placeholder-val="{{ false }}"><span class="tag {{r.tc}}">{{r.tag}}</span></sc-if><span class="bs mu" style="width:72px;text-align:right">{{r.sz}}</span></div></sc-for>
</div>
<div class="drop {{dropCls}}">""" + ic('down') + """<span>{{dropText}}</span></div>
</div>
</section>
<div class="sash" role="separator" aria-label="Resize"></div>
<section class="dock" aria-label="Selected entry">
<div class="dtabs"><div class="dt on">{{panelTitle}}<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div></div>
<div class="dbody col" style="gap:14px">
<sc-if value="{{isDisk}}" hint-placeholder-val="{{ false }}"><div class="vdisk pop">
<div class="row" style="gap:12px"><span class="lead" style="background:var(--greenc);color:var(--green)">""" + ic('disk') + """</span><div class="col grow"><b>Virtual disk attached as W:</b><span class="bs mu">WeatherBoard-payload.vhdx · 2 GB, grows as needed</span></div></div>
<p class="bm">File Explorer is open on W:. Copy the app's files there the way you always do; the list on the left follows what you put on the disk.</p>
<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn fill sm">""" + ic('check') + """Copy into the project</button><button class="btn tonal sm">Open W: again</button><button class="btn text sm">Detach without copying</button></div>
<span class="bs mu">Attaching needed your approval once in Windows' own prompt. A staging folder does the same with no prompt.</span>
</div></sc-if>
<sc-if value="{{isClash}}" hint-placeholder-val="{{ false }}"><div class="note e pop">""" + ic('err') + """<span><b>Two entries go to the same place.</b> <span class="mono">{app}\\config\\settings.json</span> comes from both <span class="mono">build\\settings.json</span> and <span class="mono">defaults\\settings.json</span>. Keep one, rename one, or send one to a different folder.</span></div>
<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn tonal sm">Keep build\\settings.json</button><button class="btn tonal sm">Rename the other</button><button class="btn text sm">Change its folder</button></div></sc-if>
<div class="col" style="gap:10px">
<sc-for list="{{props}}" as="p" hint-placeholder-count="6"><div class="row" style="gap:12px;min-height:36px"><span class="ll" style="width:130px">{{p.l}}</span><span class="grow bm {{p.cls}}" style="overflow-wrap:anywhere">{{p.v}}</span></div></sc-for>
</div>
<div class="note">""" + ic('check') + """<span>The main program is marked; shortcuts, the PATH entry and the version read from it.</span></div>
</div>
</section>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Slow drives never freeze this list: folders load as you open them.</span><span>Drop files from File Explorer onto the list</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'files';
    const FO='""" + _p('folder') + """', FI='""" + _p('file') + """', EX='""" + _p('exe') + """', DI='""" + _p('disk') + """';
    const R=[[0,FO,'{app}','','','',''],[18,EX,'WeatherBoard.exe','Main program','p','4.2 MB','main'],[18,FI,'WeatherBoard.dll','','','12.8 MB',''],[18,FI,'Microsoft.Data.Sqlite.dll','','','1.1 MB',''],[18,FO,'runtimes','','','',''],[36,FO,'win-x64','','','',''],[54,FI,'e_sqlite3.dll','','','1.7 MB',''],[18,FO,'assets','','','',''],[36,FI,'radar-tiles.pak','','','88.4 MB',''],[36,FI,'icons.pak','','','2.3 MB',''],[18,FO,'config','','','',''],[36,FI,'settings.json',stage==='clash'?'Two sources':'',stage==='clash'?'e':'','2 KB',stage==='clash'?'clash':''],[18,FI,'LICENSE.txt','License page','','11 KB',''],[0,FO,'{userappdata}\\\\Weather Board','Created on first run','','','']];
    const rows=R.map(r=>({ind:r[0],icon:r[1],n:r[2],tag:r[3],tc:r[4],sz:r[5],cls:r[6]}));
    const isDisk=stage==='virtual disk attached', isClash=stage==='clash';
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      projName:'Weather Board',projFile:'WeatherBoard.isproj.json',saved:'Saved 10:42',buildAll:()=>{},
      rows,fileCount:214,folderCount:23,size:'131.6 MB',isDisk,isClash,
      dropCls:stage==='dragging in'?'on':'',dropText:stage==='dragging in'?'Drop 3 folders to add them to {app}':'Drop files or folders here, or onto any folder above',
      panelTitle:isDisk?'Virtual disk':isClash?'Collision':'WeatherBoard.exe',
      props:(isDisk?[['Source','W:\\\\ (WeatherBoard-payload.vhdx)'],['Files on the disk','214 files, 131.6 MB'],['Destination','{app}'],['After copying','The disk is detached and kept']]:[['Source','C:\\\\src\\\\weather-board\\\\publish\\\\WeatherBoard.exe'],['Destination','{app}\\\\WeatherBoard.exe'],['Version','2.4.0.1187'],['Size','4.2 MB'],['SHA-256','9f4c…e2a1 (checked on build)'],['Attributes','Read-only off · keep on upgrade off']]).map(x=>({l:x[0],v:x[1],cls:x[0]==='SHA-256'?'mono':''}))};
  }"""
    return board('Installer studio: files and the virtual disk', css, body, logic, ['files', 'dragging in', 'virtual disk attached', 'clash'], h=910)


def build_board():
    css = """
.studio{grid-template-columns:1fr 8px 460px}
.out{display:grid;grid-template-columns:40px 1fr auto;gap:4px 14px;align-items:center;padding:12px 14px;border-radius:18px;background:var(--sl1)}
.out .meta{grid-column:2/4;display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--onv)}
.spin{width:20px;height:20px;border-radius:50%;border:3px solid var(--pc);border-top-color:var(--p);animation:spin 1s linear infinite}
@media (max-width:900px){.studio{grid-template-columns:1fr}.sash{display:none}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + HEADER + """
<div class="studio">
<section class="dock" aria-label="Build">
<div class="dtabs"><div class="dt on">Build<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Remote builds <span class="tag" style="height:20px;font-size:11px">{{remoteCount}}</span></div></div>
<div class="dbody col" style="gap:10px">
<div class="row" style="gap:12px"><div class="col grow"><h2 class="tl">{{headline}}</h2><span class="bs mu">{{sub}}</span></div><sc-if value="{{running}}" hint-placeholder-val="{{ true }}"><button class="btn tonal sm">""" + ic('stop') + """Stop</button></sc-if><sc-if value="{{done}}" hint-placeholder-val="{{ false }}"><button class="btn fill sm">""" + ic('play') + """Test installing every output</button></sc-if></div>
<sc-for list="{{outs}}" as="o" hint-placeholder-count="6"><div class="out {{o.anim}}"><span class="lead" style="background:{{o.bg}};color:{{o.fg}}"><sc-if value="{{o.spin}}" hint-placeholder-val="{{ false }}"><span class="spin"></span></sc-if><sc-if value="{{o.still}}" hint-placeholder-val="{{ true }}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{o.icon}}"/></svg></sc-if></span><div class="col" style="gap:2px"><b>{{o.n}}</b><span class="bs mu">{{o.s}}</span></div><span class="tag {{o.tc}}">{{o.state}}</span><div class="meta"><span class="mono">{{o.file}}</span><span>{{o.size}}</span><span>{{o.time}}</span><span class="sha">{{o.sha}}</span></div></div></sc-for>
</div>
</section>
<div class="sash" role="separator" aria-label="Resize"></div>
<section class="dock" aria-label="Build log">
<div class="dtabs"><div class="dt on">Log<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div><div class="dt">Generated scripts</div></div>
<div class="dbody col" style="gap:10px">
<sc-if value="{{failed}}" hint-placeholder-val="{{ false }}"><div class="note e pop">""" + ic('err') + """<span><b>WiX was not used.</b> The downloaded wix-5.0.2.zip measured <span class="mono">71d3…09c4</span>, not the pinned <span class="mono">a04e…5b17</span>. Nothing was installed from it and the file was deleted. <a href="#">Download it again</a></span></div></sc-if>
<div class="logb grow"><sc-for list="{{log}}" as="l" hint-placeholder-count="14"><div class="{{l.c}}">{{l.t}}</div></sc-for></div>
<div class="row" style="gap:8px"><button class="btn tonal sm">""" + ic('copy') + """Copy log</button><button class="btn text sm">Save as a file</button></div>
</div>
</section>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Outputs go to <span class="mono">C:\\src\\weather-board\\installers\\2.4.0</span> · nothing is ever overwritten</span><span>Remote builds keep going if you close this app</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'building';
    const CH='""" + _p('check') + """', ER='""" + _p('err') + """', CL='""" + _p('cloud') + """', WA='""" + _p('warn') + """', HI='""" + _p('history') + """';
    const GREEN=['var(--greenc)','var(--green)'], RUN=['var(--pc)','var(--on-pc)'], BAD=['var(--errc)','var(--on-errc)'], WAIT=['var(--sl3)','var(--onv)'];
    const run=stage==='building', failed=stage==='failed', remote=stage==='remote';
    const O=[
      ['Inno Setup','Per user, no prompt','WeatherBoard-2.4.0-setup.exe','46.1 MB','38 s','SHA-256 6e1b…c40a','done'],
      ['NSIS','Per user, no prompt','WeatherBoard-2.4.0-nsis.exe','45.7 MB','31 s','SHA-256 0a9f…7d22','done'],
      ['WiX MSI','Per user, Windows Installer','WeatherBoard-2.4.0.msi','47.9 MB',failed||run?'':'52 s',failed||run?'':'SHA-256 d81c…1e5f',failed?'fail':run?'run':remote?'remote':'done'],
      ['Squirrel.Windows','Setup.exe, RELEASES, full .nupkg','Setup.exe','48.3 MB',run?'':'44 s',run?'':'SHA-256 77ae…90b3',run?'wait':remote?'remote':'done'],
      ['7-Zip self-extractor','Unpacks and runs','WeatherBoard-2.4.0-sfx.exe','41.2 MB',run?'':'19 s',run?'':'SHA-256 3c55…aa18',run?'wait':'done'],
      ['Portable zip','No installer','WeatherBoard-2.4.0-portable.zip','43.8 MB','6 s','SHA-256 e2f0…41bd','done']];
    const ST={done:['Built, unsigned','g',GREEN,CH],run:['Building · 62%','p',RUN,CH],wait:['Waiting','',WAIT,HI],fail:['Toolchain refused','e',BAD,ER],remote:['On GitHub Actions · 3 min','p',RUN,CL]};
    const outs=O.map(o=>{const st=ST[o[6]];return {n:o[0],s:o[1],file:o[2],size:o[6]==='done'?o[3]:'',time:o[4],sha:o[5],state:st[0],tc:st[1],bg:st[2][0],fg:st[2][1],icon:st[3],spin:o[6]==='run',still:o[6]!=='run',anim:'enter'};});
    const L=run?[['p','▸ Build every target (6) for Weather Board 2.4.0'],['','Checked Inno Setup 6.4.3: SHA-256 matches the pinned release'],['','ISCC.exe install.iss → WeatherBoard-2.4.0-setup.exe (46.1 MB, 38 s)'],['','makensis install.nsi → WeatherBoard-2.4.0-nsis.exe (45.7 MB, 31 s)'],['p','▸ WiX MSI'],['','wix build Product.wxs -arch x64 -o WeatherBoard-2.4.0.msi'],['m','  harvesting 214 files from {app}'],['m','  linking 23 directories, 2 shortcuts, 1 environment entry'],['m','  compressing cab1.cab · 62%']]:failed?[['p','▸ WiX MSI'],['','Downloading wix-5.0.2.zip from github.com/wixtoolset/wix/releases (41 MB)'],['e','SHA-256 71d3…09c4 does not match the pinned a04e…5b17'],['e','Refused: the file was deleted and nothing was run'],['p','▸ Squirrel.Windows'],['','Squirrel --releasify WeatherBoard.2.4.0.nupkg → Setup.exe, RELEASES'],['','Signature check: not signed (as chosen)']]:[['p','▸ Build every target (6) for Weather Board 2.4.0'],['','6 outputs, 272.9 MB, 3 min 10 s'],['','Every output checked: unsigned, as chosen'],['','SHA-256 of each output written to SHA256SUMS.txt'],['p','▸ Ready to test installing']];
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      projName:'Weather Board',projFile:'WeatherBoard.isproj.json',saved:'Saved 10:42',buildAll:()=>{},
      headline:run?'Building 6 targets':failed?'5 built, 1 refused':remote?'2 targets building on GitHub Actions':'6 installers built',
      sub:run?'2 done · 1 building · 2 waiting · about 1 minute left':failed?'WiX stopped before anything ran; the others finished.':remote?'They download here and are checked when they finish, even if you close the app.':'Unsigned, as chosen · 272.9 MB · 3 min 10 s',
      running:run,done:stage==='done',failed,outs,remoteCount:remote?2:0,log:L.map(x=>({c:x[0],t:x[1]}))};
  }"""
    return board('Installer studio: building every target', css, body, logic, ['building', 'done', 'failed', 'remote'])


def test_board():
    css = """
.studio{grid-template-columns:1fr 8px 1fr}
.chk{display:flex;align-items:center;gap:10px;min-height:36px;font-size:13px}
.chk .d{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;flex:none}
.chk .d.ok{background:var(--greenc);color:var(--green)}.chk .d.no{background:var(--errc);color:var(--on-errc)}.chk .d.sk{background:var(--sl3);color:var(--onv)}
.conv{display:grid;grid-template-columns:1fr auto;gap:8px 12px;font-size:13px}
@media (max-width:900px){.studio{grid-template-columns:1fr}.sash{display:none}}
"""
    body = """<div class="m3 win {{shellClass}}" style="--p:{{accent}};--on-p:{{onp}};--pc:{{pc}};--on-pc:{{onpc}}">
""" + TITLEBAR + HEADER + """
<div class="studio">
<section class="dock" aria-label="{{leftTitle}}">
<div class="dtabs"><div class="dt on">{{leftTitle}}<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div></div>
<div class="dbody col" style="gap:12px">
<sc-if value="{{isTest}}" hint-placeholder-val="{{ true }}"><div class="col" style="gap:12px">
<div class="row" style="gap:12px"><div class="col grow"><h2 class="tl">Install test: {{target}}</h2><span class="bs mu">Installed for this user, checked, uninstalled, checked again.</span></div><span class="tag {{verdictTag}}">{{verdict}}</span></div>
<sc-for list="{{checks}}" as="c" hint-placeholder-count="10"><div class="chk"><span class="d {{c.d}}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true" style="width:14px;height:14px"><path d="{{c.icon}}"/></svg></span><span class="grow">{{c.t}}</span><span class="bs mu">{{c.v}}</span></div></sc-for>
</div></sc-if>
<sc-if value="{{isConv}}" hint-placeholder-val="{{ false }}"><div class="col" style="gap:12px">
<div class="row" style="gap:12px"><span class="lead" style="background:var(--pc);color:var(--on-pc)">""" + ic('convert') + """</span><div class="col grow"><h2 class="tl">Converted from an MSI</h2><span class="bs mu">OldWeather-1.9.msi · read with the pinned lessmsi 2.10 · never run</span></div></div>
<div class="conv"><sc-for list="{{read}}" as="r" hint-placeholder-count="8"><span>{{r.t}}</span><span class="tag {{r.c}}">{{r.v}}</span></sc-for></div>
<div class="note a">""" + ic('warn') + """<span><b>Not read back, listed by name:</b> two custom actions (CA_RegisterTask, CA_MigrateSettings) and one launch condition written as a script. Add them by hand in Setup if you need them.</span></div>
<div class="note g">""" + ic('check') + """<span>All 188 extracted files match the files inside the MSI by SHA-256.</span></div>
</div></sc-if>
</div>
</section>
<div class="sash" role="separator" aria-label="Resize"></div>
<section class="dock" aria-label="Every target">
<div class="dtabs"><div class="dt on">Every target<span class="xl">""" + ic('close', 's', 'width:14px;height:14px') + """Close</span></div></div>
<div class="dbody col" style="gap:8px">
<sc-for list="{{targets}}" as="t" hint-placeholder-count="6"><div class="vt"><span class="lead" style="background:{{t.bg}};color:{{t.fg}}"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="{{t.icon}}"/></svg></span><div class="col grow"><b>{{t.n}}</b><span class="bs mu">{{t.s}}</span></div><span class="tag {{t.tc}}">{{t.v}}</span></div></sc-for>
<div class="note">""" + ic('warn') + """<span>A target whose test cannot run here says why (for example, Windows Installer busy with another install) and is never shown as passed.</span></div>
</div>
</section>
</div>
<footer class="foot row" style="gap:16px;flex-wrap:wrap"><span class="grow">Your PATH is put back exactly as it was after every test</span><span>Tests run as you, never as an administrator unless the target needs it</span></footer>
</div>"""
    logic = """  renderVals(){
""" + TONES_JS + """
    const dark=this.props.dark??false, motion=this.props.motion??true, stage=this.props.stage??'install test';
    const CH='""" + _p('check') + """', ER='""" + _p('err') + """', WA='""" + _p('warn') + """';
    const bad=stage==='test failed';
    const C=[['Installed without a prompt','9 s','ok'],['214 files in %LocalAppData%\\\\Programs\\\\Weather Board','131.6 MB','ok'],['Start menu shortcut opens WeatherBoard.exe','','ok'],['PATH entry added once','','ok'],['Listed in Apps and Features as Weather Board 2.4.0','Ding Ding Projects','ok'],['File association .wxb opens the app','',bad?'no':'ok'],['Uninstalled from Apps and Features','6 s','ok'],['Every installed file removed','',bad?'no':'ok'],['PATH exactly as before the test','','ok'],['Registry keys removed','6 of 6','ok']];
    const D={ok:['ok',CH],no:['no',ER],sk:['sk',WA]};
    const checks=C.map(c=>({t:c[0],v:c[1],d:D[c[2]][0],icon:D[c[2]][1]}));
    const T=[['Inno Setup','Installed, checked, uninstalled','Passed','g'],['NSIS','Installed, checked, uninstalled','Passed','g'],['WiX MSI',bad?'2 checks failed: association, leftover file':'Installed, checked, uninstalled',bad?'Failed':'Passed',bad?'e':'g'],['Squirrel.Windows','Installed, updated to 2.4.1, uninstalled','Passed','g'],['7-Zip self-extractor','Unpacks and runs; nothing to uninstall','Passed','g'],['Portable zip','Unpacks and runs','Passed','g']];
    const col={g:['var(--greenc)','var(--green)',CH],e:['var(--errc)','var(--on-errc)',ER]};
    const R=[['Product name, version, publisher','Read','g'],['Product and upgrade codes','Read','g'],['Shortcuts (2)','Read','g'],['Registry values (6)','Read','g'],['Install folder','Read','g'],['Files (188)','Extracted','g'],['Custom actions (2)','Not read','a'],['Launch condition (1)','Not read','a']];
    return {...tone(this.props.accent??'#00639B',dark),shellClass:[dark?'dark':'',motion?'':'still'].join(' '),
      projName:'Weather Board',projFile:'WeatherBoard.isproj.json',saved:'Saved 10:42',buildAll:()=>{},
      isTest:stage!=='converted',isConv:stage==='converted',leftTitle:stage==='converted'?'Conversion report':'Install test',
      target:bad?'WiX MSI':'Inno Setup',verdict:bad?'2 failed':'Passed',verdictTag:bad?'e':'g',checks,
      targets:T.map(t=>({n:t[0],s:t[1],v:t[2],tc:t[3],bg:col[t[3]][0],fg:col[t[3]][1],icon:col[t[3]][2]})),
      read:R.map(r=>({t:r[0],v:r[1],c:r[2]}))};
  }"""
    return board('Installer studio: install test and conversion', css, body, logic, ['install test', 'test failed', 'converted'])


if __name__ == '__main__':
    for name, fn in [('InstallerProject', project_board), ('InstallerFiles', payload_board), ('InstallerBuild', build_board), ('InstallerTest', test_board)]:
        open(OUT + name + '.dc.html', 'w', encoding='utf-8').write(fn())
        print('wrote', name)
