import os
"""Shared pieces for the 57-builders Designer boards."""
import json

BASE = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'base-helmet.html'), encoding='utf-8').read()
BASE_STYLE = BASE.split('<style>', 1)[1].rsplit('</style>', 1)[0]

# Material Design icon paths (Apache-2.0, pictogrammers).
I = {
    'pkg': 'M5.5 3h13l2.5 3v12.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5V6zm1 1L5 6h14l-1.5-2zM5 8v10.5c0 .28.22.5.5.5h13a.5.5 0 0 0 .5-.5V8zm7 1.5 4 4h-2.5v4h-3v-4H8z',
    'file': 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm-1 7V3.5L18.5 9z',
    'folder': 'M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z',
    'exe': 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m0 4v10h16V8zm2 2h5v2H6zm0 3h8v2H6z',
    'check': 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
    'warn': 'M1 21h22L12 2zm12-3h-2v-2h2zm0-4h-2v-4h2z',
    'err': 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m1 15h-2v-2h2zm0-4h-2V7h2z',
    'down': 'M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z',
    'play': 'M8 5v14l11-7z',
    'stop': 'M6 6h12v12H6z',
    'build': 'M22.7 19 13.6 9.9c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4',
    'disk': 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m6 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12m0 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4M7 18v2h2v-2z',
    'shortcut': 'M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3m-2 16H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2z',
    'reg': 'M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm13-2h-2v3h-3v2h3v3h2v-3h3v-2h-3z',
    'path': 'M3 5h18v2H3zm0 6h12v2H3zm0 6h18v2H3z',
    'svc': 'M12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7m7.43-2.53c.04-.32.07-.64.07-.97s-.03-.66-.07-1l2.11-1.63c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.31-.61-.22l-2.49 1c-.52-.39-1.06-.73-1.69-.98l-.37-2.65A.506.506 0 0 0 14 2h-4c-.25 0-.46.18-.5.42l-.37 2.65c-.63.25-1.17.59-1.69.98l-2.49-1c-.22-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64L4.57 11c-.04.34-.07.67-.07 1s.03.65.07.97l-2.11 1.66c-.19.15-.25.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.06.74 1.69.99l.37 2.65c.04.24.25.42.5.42h4c.25 0 .46-.18.5-.42l.37-2.65c.63-.26 1.17-.59 1.69-.99l2.49 1.01c.22.08.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64z',
    'lang': 'M12.87 15.07 10.33 12.56l.03-.03A17.5 17.5 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2zm-2.62 7 1.62-4.33L19.12 17z',
    'lock': 'M18 8h-1V6A5 5 0 0 0 7 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2m-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4m3.1-9H8.9V6a3.1 3.1 0 0 1 6.2 0z',
    'cloud': 'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14a6 6 0 0 0 6 6h13a5 5 0 0 0 5-5c0-2.64-2.05-4.78-4.65-4.96',
    'dialog': 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2m0 16H5V7h14z',
    'search': 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14',
    'plus': 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z',
    'close': 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    'more': 'M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4m0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4m0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
    'convert': 'M12 6v3l4-4-4-4v3a8 8 0 0 0-6.76 12.26l1.46-1.46A5.87 5.87 0 0 1 6 12c0-3.31 2.69-6 6-6m6.76 1.74L17.3 9.2c.44.84.7 1.79.7 2.8 0 3.31-2.69 6-6 6v-3l-4 4 4 4v-3a8 8 0 0 0 6.76-12.26',
    'copy': 'M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2m0 16H8V7h11z',
    'tree': 'M3 3h6v4H3zm0 7h6v4H3zm0 7h6v4H3zm9-11h9v2h-9zm0 7h9v2h-9zm0 7h9v2h-9z',
    'undo': 'M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8',
    'redo': 'M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16a8 8 0 0 1 7.6-5.5c1.95 0 3.73.72 5.12 1.88L13 16h9V7z',
    'desktop': 'M21 2H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7v2H8v2h8v-2h-2v-2h7a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2m0 14H3V4h18z',
    'tablet': 'M19 1H5a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2m-7 21a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m7-4H5V4h14z',
    'phone': 'M17 1H7a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2m0 18H7V5h10z',
    'eye': 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5M12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10m0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
    'code': 'M9.4 16.6 4.8 12l4.6-4.6L8 6l-6 6 6 6zm5.2 0 4.6-4.6-4.6-4.6L16 6l6 6-6 6z',
    'data': 'M12 3C7.58 3 4 4.79 4 7v10c0 2.21 3.59 4 8 4s8-1.79 8-4V7c0-2.21-3.58-4-8-4m6 14c0 .5-2.13 2-6 2s-6-1.5-6-2v-2.23c1.61.78 3.72 1.23 6 1.23s4.39-.45 6-1.23zm0-4.5c0 .5-2.13 2-6 2s-6-1.5-6-2v-2.23c1.61.78 3.72 1.23 6 1.23s4.39-.45 6-1.23zM12 9C8.13 9 6 7.5 6 7s2.13-2 6-2 6 1.5 6 2-2.13 2-6 2',
    'rocket': 'M9.19 6.35c-2.04 2.29-3.44 5.58-3.57 5.89L2 10.69l4.05-4.05c.47-.47 1.15-.68 1.81-.55zM11.17 17s3.74-1.55 5.89-3.7c5.4-5.4 4.5-9.62 4.21-10.57-.95-.3-5.17-1.19-10.57 4.21C8.55 9.09 7 12.83 7 12.83zm6.48-2.19c-2.29 2.04-5.58 3.44-5.89 3.57L13.31 22l4.05-4.05c.47-.47.68-1.15.55-1.81zM9 18a3 3 0 0 1-.88 2.12C6.94 21.3 2 22 2 22s.7-4.94 1.88-6.12A3 3 0 0 1 9 18',
    'history': 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.95 8.95 0 0 0 13 21a9 9 0 0 0 0-18m-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8z',
    'grid': 'M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z',
    'text': 'M5 4v3h5.5v12h3V7H19V4z',
    'image': 'M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2M8.5 13.5l2.5 3.01L14.5 12l4.5 6H5z',
    'button': 'M19 7H5a3 3 0 0 0-3 3v4a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3v-4a3 3 0 0 0-3-3m0 8H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1',
    'form': 'M3 5h18v4H3zm0 6h18v4H3zm0 6h10v4H3z',
    'nav': 'M3 4h18v4H3zm0 6h7v10H3zm9 0h9v10h-9z',
    'card': 'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2m0 14H4v-6h16zm0-10H4V6h16z',
    'chart': 'M5 9.2h3V19H5zM10.6 5h2.8v14h-2.8zm5.6 8H19v6h-2.8z',
    'map': 'M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9a.5.5 0 0 0-.36.48V20.5a.5.5 0 0 0 .5.5l.16-.03L9 18.9l6 2.1 5.64-1.9a.5.5 0 0 0 .36-.48V3.5a.5.5 0 0 0-.5-.5M15 19l-6-2.11V5l6 2.11z',
    'drag': 'M9 3h2v2H9zm4 0h2v2h-2zM9 7h2v2H9zm4 0h2v2h-2zm-4 4h2v2H9zm4 0h2v2h-2zm-4 4h2v2H9zm4 0h2v2h-2zm-4 4h2v2H9zm4 0h2v2h-2z',
    'pin': 'M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2z',
    'float': 'M19 7h-8v6h8zm2-4H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2m0 16H3V5h18z',
    'split': 'M3 3h8v18H3zm10 0h8v18h-8z',
    'reset': 'M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8',
    'layers': 'M11.99 18.54 4.62 12.81 3 14.07l9 7 9-7-1.63-1.27zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27z',
    'palette': 'M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8m-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3',
    'link': 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1M8 13h8v-2H8zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4a5 5 0 0 0 0-10',
    'server': 'M4 1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1m0 10h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1m5-6h1V3H9zm0 10h1v-2H9zM5 3v2h2V3zm0 10v2h2v-2z',
}

def ic(name, cls='s', style=''):
    st = f' style="{style}"' if style else ''
    return f'<svg class="ic {cls}" viewBox="0 0 24 24" aria-hidden="true"{st}><path d="{I[name]}"/></svg>'

TONES_JS = "const TONES={'#00639B':['#CEE5FF','#004A76','#98CBFF','#003354','#004A76','#CEE5FF'],'#6750A4':['#EADDFF','#21005D','#D0BCFF','#381E72','#4F378B','#EADDFF'],'#006A60':['#9EF2E4','#00201C','#53DBC9','#003731','#005048','#74F8E5'],'#8C4A00':['#FFDCC2','#2E1500','#FFB77C','#4A2800','#6A3800','#FFDCC2']};\nconst tone=(a,dark)=>{const t=TONES[String(a).toUpperCase()];if(!t)return{accent:a,onp:'#FFFFFF',pc:dark?'#2B3440':'#E3E8F2',onpc:dark?'#E0E2E8':'#181C20'};return dark?{accent:t[2],onp:t[3],pc:t[4],onpc:t[5]}:{accent:a,onp:'#FFFFFF',pc:t[0],onpc:t[1]};};"

def props(stages, extra=None, w=1440, h=900):
    p = {
        'accent': {'editor': 'color', 'default': '#00639B', 'options': ['#00639B', '#6750A4', '#006A60', '#8C4A00']},
        'dark': {'editor': 'boolean', 'default': False},
        'motion': {'editor': 'boolean', 'default': True},
        'stage': {'editor': 'enum', 'options': stages, 'default': stages[0]},
    }
    if extra:
        p.update(extra)
    p['$preview'] = {'width': w, 'height': h}
    return json.dumps(p).replace("'", '&#39;')

WIN_CSS = """
.win{display:flex;flex-direction:column;min-height:900px;background:var(--surf)}
.tbar{display:flex;align-items:center;gap:10px;height:40px;padding-left:16px;background:var(--surf);color:var(--onv);font-size:12px}
.studio{flex:1;display:grid;gap:8px;padding:0 8px 8px;min-height:0}
.dock{background:var(--sl0);border-radius:20px;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--outv) 50%,transparent)}
.dtabs{display:flex;align-items:center;gap:2px;height:44px;padding:0 6px;background:var(--sl2);border-radius:20px 20px 0 0;flex:none}
.dt{display:flex;align-items:center;gap:6px;height:34px;padding:0 6px 0 12px;border-radius:12px;font-size:13px;font-weight:600;color:var(--onv);white-space:nowrap}
.dt.on{background:var(--sl0);color:var(--on);box-shadow:var(--e1)}
.dt .xl{display:inline-flex;align-items:center;gap:2px;height:26px;padding:0 6px;border-radius:9px;font-size:11px;font-weight:500;color:var(--onv)}
.dt .xl:hover{background:var(--sl3)}
.dbody{flex:1;min-height:0;overflow:auto;padding:14px;align-items:stretch}
.sash{width:8px;border-radius:4px;align-self:stretch;background:transparent;position:relative}
.sash::after{content:'';position:absolute;inset:40% 3px;border-radius:2px;background:var(--outv)}
.tree .ti{display:flex;align-items:center;gap:10px;min-height:40px;padding:0 10px;border-radius:12px;font-size:13px}
.tree .ti.on{background:var(--pc);color:var(--on-pc);font-weight:600}
.tree .ti .cnt{margin-left:auto;font-size:11px;color:var(--onv)}
.tree .ti.on .cnt{color:inherit}
.tree .grp{font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:var(--onv);padding:14px 10px 6px}
.fgrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.fld{display:flex;flex-direction:column;gap:6px}
.fld .field{height:52px}
.vt{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:16px;background:var(--sl1)}
.vt.off{opacity:.62}
.prog{height:6px;border-radius:3px;background:var(--sl3);overflow:hidden}
.prog b{display:block;height:100%;border-radius:3px;background:var(--p);animation:fill 1.6s cubic-bezier(.2,0,0,1) both}
.logb{font-family:'Roboto Mono',ui-monospace,monospace;font-size:12px;line-height:19px;background:var(--inv);color:var(--on-inv);border-radius:14px;padding:12px 14px;overflow:hidden}
.logb .p{color:#9BD6A4}.logb .e{color:#FFB4AB}.logb .m{opacity:.7}
.chipx{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:10px;box-shadow:inset 0 0 0 1px var(--outv);font-size:13px;font-weight:500}
.chipx.on{background:var(--sc);color:var(--on-sc);box-shadow:none}
.note{display:flex;gap:12px;padding:12px 14px;border-radius:16px;background:var(--sl2);font-size:13px;line-height:19px}
.note.a{background:var(--amberc);color:var(--amber)}.note.e{background:var(--errc);color:var(--on-errc)}.note.g{background:var(--greenc);color:var(--green)}
.sha{font-family:'Roboto Mono',ui-monospace,monospace;font-size:11px;color:var(--onv);overflow-wrap:anywhere}
.k{font-family:'Roboto Mono',ui-monospace,monospace;font-size:12px}
.pop{animation:pop .45s cubic-bezier(.34,1.56,.64,1) both}
@keyframes pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
.enter{animation:enter .5s cubic-bezier(.2,0,0,1) both}
@keyframes enter{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
"""

def board(title, extra_css, body, logic, stages, extra_props=None, w=1440, h=900):
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>{BASE_STYLE}
{WIN_CSS}
{extra_css}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{props(stages, extra_props, w, h)}'>
class Component extends DCLogic {{
{logic}
}}
</script>
</body>
</html>
"""

TITLEBAR = """<div class="tbar">""" + ic('rocket', 's', 'color:var(--p)') + """<span class="grow">Deploy Assistant</span><button class="wb" aria-label="Minimise"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11.5h12v1H6z"/></svg></button><button class="wb" aria-label="Maximise"><svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h12v12H6zm1 1v10h10V7z"/></svg></button><button class="wb cl" aria-label="Close window">""" + ic('close') + """</button></div>"""
