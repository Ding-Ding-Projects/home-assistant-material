import os
import json, re, os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'canvases', '57-builders') + os.sep
PAGES = [
    ('installer', 'Installer studio'),
    ('webbuilder', 'Web app builder'),
    ('workspaces', 'Docked panels and tabs'),
]
B = [
    ('installer', 'InstallerProject', 'Installer studio: the project', 'blue',
     "Shows: one installer project (Weather Board) with every section on the left, the Product and identity editor in the middle and every installer type on the right, each with its pinned toolchain.\n\nTry: Tweaks > stage (editing, empty, toolchain missing), accent, dark, motion. Click a section on the left.\n\nStands for: the installer studio inside Deploy Assistant, written for this project alone; it shares no code with any other installer studio.\n\nNot built yet: everything here. MSIX stays off until MakeAppx is present."),
    ('installer', 'InstallerFiles', 'Installer studio: files and the virtual disk', 'blue',
     "Shows: the files an installer carries, with the main program marked; filling the list from a virtual disk opened in File Explorer; and two sources that would land on the same path.\n\nTry: Tweaks > stage (files, dragging in, virtual disk attached, clash).\n\nStands for: the payload editor. Attaching a VHDX needs Windows' own approval once; a staging folder needs none.\n\nNot built yet: the editor. Virtual disks already work in Deploy Assistant's Quick pack."),
    ('installer', 'InstallerBuild', 'Installer studio: building every target', 'blue',
     "Shows: six installers built from one project, each with its size, time and SHA-256, the live log, a toolchain refused because its hash did not match, and builds sent to GitHub Actions.\n\nTry: Tweaks > stage (building, done, failed, remote).\n\nStands for: Build every target. Outputs are unsigned unless a certificate is chosen, and each says so from a real check.\n\nNot built yet: all of it."),
    ('installer', 'InstallerTest', 'Installer studio: install test and conversion', 'blue',
     "Shows: an installer installed, checked and uninstalled for the current user; a failed test naming its two failed checks; and an MSI turned into a project, listing what could not be read back.\n\nTry: Tweaks > stage (install test, test failed, converted).\n\nStands for: proof that each output really installs and removes itself, and the converters.\n\nNot built yet: all of it."),
    ('webbuilder', 'BuilderStudio', 'Web app builder: the studio', 'green',
     "Shows: parts to add, the layers, a live canvas with the selected section, its inspector, and a list bound to a table.\n\nTry: Tweaks > stage (selected, empty, drag, responsive, data). The width buttons switch the canvas between 1280, 834 and 390.\n\nStands for: the web app builder in Deploy Assistant and on the website, opening the same project file.\n\nNot built yet: all of it."),
    ('webbuilder', 'BuilderPreview', 'Web app builder: preview, compare and history', 'green',
     "Shows: the built app at three widths, the draft compared with the live version with the change outlined, and the history after restoring one change.\n\nTry: Tweaks > stage (preview, compare, restored).\n\nStands for: previews of the real built app, and versions you can restore part by part.\n\nNot built yet: all of it."),
    ('webbuilder', 'BuilderDeploy', 'Web app builder: deploying', 'green',
     "Shows: the targets for one container image, the confirmation a paid target needs first, each deploy step, a failed health check that leaves the old version serving, and a rollback.\n\nTry: Tweaks > stage (deploying, targets, billable, deployed, failed, rolled back).\n\nStands for: Deploy, which always builds a Dockerfile and Compose file and keeps every version.\n\nNot built yet: all of it. The Fly.io price is an example; the app reads it at the time."),
    ('webbuilder', 'BuilderProjects', 'Web app builder: projects and HTML import', 'green',
     "Shows: every web app project with what is running where, and an HTML page imported as editable parts, with the parts kept as code listed by name.\n\nTry: Tweaks > stage (projects, import).\n\nStands for: the project list and Import HTML. Nothing from an imported page runs while importing.\n\nNot built yet: all of it."),
    ('workspaces', 'WorkspaceDock', 'Workspaces: docked panels', 'yellow',
     "Shows: the installer studio's panels docked in a saved layout; dragging a tab with the drop targets shown; a panel floating; and the same panels stacked at phone width.\n\nTry: Tweaks > stage (normal, dragging, floating, phone).\n\nStands for: the dockview layer every builder uses, themed with the app's own colours, with Reset layout and keyboard moves.\n\nNot built yet: all of it. dockview comes from the project's public fork, pinned by commit."),
    ('workspaces', 'WorkspaceTabs', 'Workspaces: tabs', 'yellow',
     "Shows: tabs in groups with pinned tabs, the tab menu, finding and closing tabs by pattern, and the New tab list that reopens closed tabs.\n\nTry: Tweaks > stage (groups, context menu, tab search, catalog).\n\nStands for: the tab rules every part of the app follows: everything opens on a fresh install, and a closed tab stays closed.\n\nNot built yet: groups and the context menu in Deploy Assistant; the rest is partly built."),
]

idx = {'v': 3, 'createdOnFiles': {'v': 1, 'at': '2026-12-11T11:40:00Z'}, 'title': 'Home Assistant Material: the builders',
       'launch': {'view': 'canvas', 'page': 'installer'}, 'pages': [{'id': i, 'name': n} for i, n in PAGES],
       'boards': {}, 'notes': {}, 'order': [], 'designSystems': []}
for pid, pname in PAGES:
    idx['notes']['t-' + pid] = {'x': 0, 'y': -300, 'text': pname, 'kind': 'title1', 'maxW': 4000, 'page': pid}
col = {}
for pid, name, title, fill, text in B:
    src = open(OUT + name + '.dc.html').read()
    m = re.search(r'"\$preview": \{"width": (\d+), "height": (\d+)\}', src)
    w, h = int(m[1]), int(m[2])
    y = col.get(pid, 0)
    idx['boards'][name + '.dc.html'] = {'x': 0, 'y': y, 'w': w, 'h': h, 'title': title, 'page': pid, 'expand': 'fill', 'is_interactive': True}
    idx['notes']['n-' + name] = {'x': w + 80, 'y': y, 'w': 360, 'page': pid, 'fill': fill, 'text': text}
    idx['order'].append(name + '.dc.html')
    col[pid] = y + h + 240
json.dump(idx, open(OUT + 'canvas.json', 'w'), indent=1)
print('canvas.json', len(B), 'boards')
