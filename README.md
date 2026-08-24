# London Transit Command — Browser Edition

This version runs as a static webpage.

## Run

The easiest option is to open `index.html` in a modern browser.

For full browser security/CORS compatibility, serve this folder with any static web server, for example:

`python3 -m http.server 8000`

Then open:

`http://localhost:8000`

## TfL API key

The page can call the TfL Unified API directly. For reliable use, create a TfL API key and add it in browser local storage as `TFL_APP_KEY`, or use the browser console:

`localStorage.setItem("TFL_APP_KEY", "YOUR_KEY")`

The key is stored only in this browser. Do not use a browser-direct API key for a public production deployment; put API calls behind your own backend.

## Note

This is a browser/static conversion of the earlier prototype. A production deployment should use a backend proxy/cache for TfL API calls, plus proper live vehicle feeds and National Rail Darwin integration.
