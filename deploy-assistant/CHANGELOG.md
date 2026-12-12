# Deploy Assistant changes

## 1.6

- Quick pack, in Virtual disks: drop or pick files and folders to make one new VHDX beside them. It is sized for you, grows by itself if it runs short, and checks every file by SHA-256. Express mode starts at once; turn it off to see the plan first. Your files are only read, and nothing is overwritten.
- Quick pack can also add files to a disk already in the library (files on it are kept), copy permissions, and fit the disk tightly afterwards.
- A Types and JSON tab runs quicktype Studio: paste JSON, JSON Schema or GraphQL and get typed models in 27 languages with every option, or edit JSON in tree, code, split and table views with undo, find, JSONPath and schema validation. Everything stays on your computer.
- Installing on Windows puts `ham-deploy-assistant` on your PATH, so a new terminal can start it. Updates keep the same single entry, every other PATH entry stays as it was, and uninstalling removes only its own.
- Every file and folder path box has a drop helper beside it: drop one file or folder on it to fill the box. A wrong kind, a missing path, several items or a wrong file type are refused with the reason, and the box keeps its value. Choose and typing still work.
- An Installer studio tab: one project file (.isproj.json) describes an app's installer, and the studio writes the script for each installer type from it: Inno Setup, NSIS, WiX MSI, Squirrel.Windows, a 7-Zip self-extractor and a portable zip. It installs per user without an administrator prompt by default, adds PATH entries once and removes them on uninstall, and finds problems such as two files going to the same place. Nothing is signed.
- Build every type, in Installer studio, fetches each toolchain the first time (Inno Setup 6.4.3, NSIS 3.11, WiX 5.0.2, Squirrel.Windows 2.0.1 with NuGet 6.11.1, and 7-Zip 24.09), each pinned to one official download and checked by SHA-256 before anything in it runs. The installers go into a folder you choose, are never overwritten, and are listed with their hashes in SHA256SUMS.txt.
- A Web app builder tab: make a small web app from pages of parts (sections, columns, navigation, headings, text, images, buttons, card lists, tables and forms), colours and data tables, on a canvas that shows the real page at wide, tablet and phone widths, with undo and redo. Lists, tables and forms read and write the app's own tables.
- The web app builder deploys to Docker on this computer: the build has the pages, a dependency-free Node server, a Dockerfile and compose.yaml. Each deploy is a numbered version that replaces the live one only after its health check passes; if it fails, the previous version keeps serving. Earlier versions can be restored, and data is kept across versions. Save the build to a folder to run it anywhere Docker runs.
- The web app builder also works on the project page: the same project files open and save there, and the build downloads as a zip that runs anywhere Docker runs. Deploying needs the app.
- Test install, beside each built Inno Setup, NSIS and MSI installer: installs it for you, checks every file, the PATH entries and the Apps and Features entry, uninstalls it, and checks everything is gone and PATH is as it was. It refuses to run if the app is already installed, so it never touches an install you use.
- Web app builder: Import HTML turns a page into parts on a new page (headings, text, images, links, buttons, navigation, sections, column rows and forms) and lists by name what it did not import, such as scripts, embedded pages and tables; nothing from the page is run.
- Web app builder: a Preview panel shows the page at phone, tablet and wide widths side by side, and Compare lists every part added, removed, changed or moved since a deployed version (or, on the project page, since you opened or saved it), each with Put back.
- Web app builder: the start screen lists recent projects and every web app deployed from this computer.
- Open an installer, in Installer studio: turns an existing MSI, NSIS, Squirrel, 7-Zip self-extractor or zip installer into a project. It is unpacked with pinned tools (lessmsi 2.10.3 and 7-Zip 24.09), never run; product details, shortcuts and files are read back, and what is not (custom actions, launch conditions, script commands) is listed by name. Inno Setup 6.4 installers are refused with the reason, because no pinned tool can unpack them.
- Web app builder: deploy to a server over SSH as well as to this computer. The build files are copied to the host, Docker builds and runs it there, and the health check is made from this computer; the host's key must already be approved, and a changed key stops the deploy before anything is sent. Each target keeps its own versions, rollback and stop.
- Web app builder: Push sends a version built here to a container registry, using this computer's own docker login.
- Web app builder: every save is also kept as a version in a git history of its own, in this app's data folder (never in your project's folder). Compare lists the saved versions; compare with any of them or restore one, with undo. Without git installed, saving still works and says history is not kept.
- Installer studio can also build an MSIX package (off until you turn it on). It needs MakeAppx from the Windows SDK, which is found on this computer and named in the log. The package is unsigned, so Windows installs it only with Add-AppxPackage -AllowUnsigned, where that is supported.
- Docked layout, in Settings > The tab strip (off until you turn it on): every page opens as a panel you can put beside another, stack or float, and both stay live; the tab strip still switches pages, and Reset layout puts them back in one row.
- Installer studio's panels dock, split, float and come back where you left them, with Reset layout, and fold into one group on a narrow window. They use dockview-core, pinned by commit with its licence and hashes.
- Installer studio: Fill from a virtual disk picks an ISO, VHD or VHDX and copies its files into a staging folder you choose, then lists them in the installer. ISO images are read on any system without attaching them; VHD and VHDX are attached read-only through one administrator prompt on Windows and detached again. Two entries that go to the same place are shown with Keep, Keep the other and Change its folder, and the file list has its own filter.
- Installer studio: Remote builds writes the Inno Setup, NSIS, WiX and zip scripts and a GitHub Actions workflow into a repository folder you choose, then, after you push, starts the build with a GitHub token you give and shows each job, its outputs and SHA-256 sums. Downloads are checked against their sizes. The app never pushes, and the token stays on this computer (kept encrypted only if you ask).
- Web app builder: Fly.io is offered as a deploy target that costs money. It shows an estimate of the monthly cost and a link to Fly.io's prices, and nothing that could cost money runs until you tick "I understand Fly.io will bill me" and press Deploy to Fly.io; each confirmation is used once and lasts 15 minutes. Versions, Restore and Stop work as for the other targets; Stop asks no confirmation because it lowers the bill.
- Tabs: group tabs (named, coloured, folding to their label; drag a tab onto a label to add it), pin and unpin, and a tab menu on right-click, Shift F10 or the Menu key with Close, Close others, Close to the right, Add to a new group, Move to group, Reopen closed tab and the tab's appearance and locks.
- Tabs: Find and close tabs by pattern, with the pattern workbench in its search box; Go to or Close each match, or Close all matches, which asks first and can be undone. Ctrl Tab and Ctrl Shift Tab move between tabs, Ctrl W closes the tab, Ctrl Shift T reopens the last one closed, and middle-click closes a tab.

## 1.5

- With your wording file in use, a new deployment's container, Compose project or virtual machine is named with your file's word for that kind of deployment, in lower case with dashes. Without a file, and for deployments made earlier, the name is unchanged.
- A small terminal shows every running job as it happens: deploys, Raspberry Pi cards, Minecraft consoles, the world generator and Chocolatey. Coloured lines, it follows new output unless you scroll up, and you can filter it, copy it, unwrap long lines or fill the window with it.
- The Minecraft overview is a dashboard: who is playing (with message and kick), ticks per second, processor and memory, world size, backups, a live load chart, quick actions, the last console lines with a command line, and the address as a QR code.
- Every tab has a header with an icon and its key facts.
- A polish pass: the Name, Port and Image fields line up, the current wizard step is a rounded pill with its name kept on a phone, drop-down lists match the text fields, long status tags wrap inside their card, page actions sit under the title on a phone, and the live chart centres its waiting message.

## 1.4

- Minecraft servers: create Vanilla, Paper, Purpur, Fabric, Quilt, Forge, NeoForge or Bedrock servers from the official catalogues (every Mojang version, with channel filters), on Java or Docker, here or on an SSH host. Start, stop, restart, a live console with history, every server setting with its own control, game rules, operators, allowlist and bans, plugins and mods from Modrinth checked by SHA-512, backups and restore, version changes with a backup first, a daily schedule, and a world generator with a chunk grid you draw on, writing to a folder or a ZIP.
- AI models: install Ollama from its official release (checked by SHA-256) or with Chocolatey, start and stop it, the full ollama.com library with every variant, a careful fit verdict for this computer, a pull list with progress and cancel, model details, copy, unload, delete, and a local chat.
- Virtual disks (Windows): VHD, VHDX, VHD Set and ISO. A library with formats, sizes, partitions and attach state; create (with partitioning and formatting), attach and detach (also at every sign-in), grow and shrink, compact in every mode, convert, merge, child disks, online and read-only, and VHD Set checkpoints. Every operation shows its PowerShell and DiskPart script first and runs through one administrator prompt.
- Chocolatey: anything missing (Docker Desktop, VirtualBox, VMware, Java, Git, Python, Node.js, Ollama, VS Code) installs in one click, and Chocolatey itself is installed first when needed. build.bat does the same for building.
- Convert, Base64 and Draw tabs, QR codes, ZIP exports, a shared School mode with a PIN, the unlock ladder, Windows Snap layouts, and a fuller extension manager.

## 1.3

- ADHD modes, each off by default: Focus, Low stimulation, Time awareness, One thing at a time and Momentum.
- A narrator for what happens, off by default, in English, Cantonese or both, with a voice picker per language, speed and pitch.
- Schedule rules: change the theme, language, density, motion or colour by days, times and dates, or while a Home Assistant switch is on; your own settings come back afterwards.
- The dim sum surprise shows a photo from the public dim sum catalog, 1 time in 10 at start; its switch stays on. Each release has a dim sum code name.
- Deleting now takes two keys and a slider, with an emergency exit.
- The accessibility button gains read-aloud pause and stop, keyboard help, reset and a way to hide it.
- Your own logo from a picture, export in eleven text formats with Open in VS Code, bulk actions on backups and hosts, a history of your records with restore, a clear button in every text box, a live processor chart, and changelog links to each commit.
- FEATURES.md lists every feature the interface contract asks for and where the app stands.

## 1.2

- New tabs that work offline: Run it, Features, Articles, Status, and Design, which shows every board of this app's design full size.
- Tools, Authenticator: scan a one-time code's QR code from an image, a pasted screenshot or the camera.
- Settings, Updates: an update self-test walks the releases, the feed, the package and its checksums, the installer, and whether an update was seen applied after a restart, and lets you copy the result.
- After an update is applied, the app says so on its next start and keeps a record.
- Only the camera and clipboard writing are allowed to the window; every other permission is refused.

## 1.1

- The Deploy tab is a two-pane app: pick where it runs on the left, see and change everything it will do on the right, and deploy with one button or Ctrl Enter.
- New tabs: Extensions, Tools, Support and Changes.
- Extensions: add small helpers in their own folder. Each one says what it may see, asks before it starts and again when that changes, runs in its own process, and never receives passwords or keys. Health report and Link sheet come built in.
- Updates: on Windows the app updates itself in the background and asks you to restart. The update is not code-signed, and the banner says so. On macOS and Linux it tells you a new version is out.
- Settings: school mode, a reading voice, a dark theme on a schedule, your own name and logo, and the dim sum surprise (names only).
- The version and build time show on the first screen and in About.
- Open an instance's Compose file in VS Code, or its folder, from its menu.
- The filters and totals on Instances fold away.

## 1.0

- One-click deploys to Docker on this computer, an SSH host, VirtualBox and VMware, with a free port and name chosen for you and the link at the end.
- Raspberry Pi card writer for the Pi 3, 4 and 5, with a read-back check.
- Instance manager with start, stop, restart, update, logs, live processor use and backups on a schedule.
- Every image downloaded and checked automatically, here and on your SSH hosts.
