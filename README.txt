Heaven Bounce - Build
Files included:
- index.html
- gameConfig.js
- ballRenderer.js
- ballPhysics.js
- platformPhysics.js
- main.js

How to run:
1. Put all files and your assets (BG.jpg, 1.png,2.png,6.png,7.png,9.png) in the same folder.
2. Run a local server (recommended: VSCode Live Server or `python -m http.server`).
3. Open index.html in the browser.

Notes:
- Platforms are downscaled to 10% of original size globally.
- P = dribble (adds bounce energy). There is no W (no jump button).
- Collisions use full mask sampling and the top outline is forced solid so ball won't slip through.
