# Builder boards

Sources for `design/canvases/57-builders`: the installer studio, the web app builder, and the docked
panels and tabs both of them use.

    python3 installer.py && python3 webbuilder.py && python3 workspaces.py && python3 canvas.py

`common.py` holds the shared window, dock and Tweaks parts; `base-helmet.html` is the shared stylesheet
taken from `canvases/56-whole-app-polished`. Each board has a `stage` Tweak for its states, plus accent,
dark and motion. Board heights in `$preview` were measured from a render at 1440 pixels.
