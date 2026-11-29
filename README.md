# FC Box Extractor

FC Box Extractor is a static Svelte web app for extracting F3A box coordinates and checking DataFlash log diagnostics. BIN files are parsed locally in the browser and are not uploaded.

## Run and build

Install Node.js 22 or newer, then run:

~~~powershell
npm ci
npm run dev
~~~

Run the JavaScript tests and create the static site:

~~~powershell
npm test
npm run build
~~~

To publish on GitHub Pages, set the repository's Pages source to **GitHub Actions**. The workflow at `.github/workflows/pages.yml` builds and deploys the site on pushes to `main`.

## Use

1. Choose or drop an ArduPilot `.BIN` log.
2. Select stationary-period or RC-switch position detection. Set the RC channel when using the switch method.
3. Extract the box, review the positions, and download the `.f3a` file.
4. Use the GPS accuracy and message-rate panels for diagnostics.

The selected detection method and RC channel are saved in the current browser. Stationary detection parameters are code constants in `src/lib/fcbe/config.js`. Message rates include the supported log types, including IMU. The vendored JsDataflashParser is pinned to commit `d8967f6e4b4415492ea7d9b1adb1a6dc026f2b75`; third-party licenses are listed in `public/THIRD_PARTY_NOTICES.txt`.

## Contact

arnie@spoonwibble.com
