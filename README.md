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
The box extractor will not work if your FC logger is configured in [Black Box](https://ardupilot.org/plane/docs/common-blackboxlogger.html) mode.  Black Box mode truncates the log before takeoff and after landing, so your log will not contain the box positions you have recorded.

### Preparing logs __without__ an RC connection to your FC hardware ###
Most people do not have their FC hardware connected to their RX so do not have the RC channels in their logs.  In this case, FCBE allows you to determine the box coordinates by placing the model and leaving it stationary.

* Fire up your model and wait for the GPS to be locked
* Place the model on the pilot's position
  * Leave it stationary for __10s__
* Place the model on your centreline reference position, typically at least 25m from the pilot's position
  * Leave it stationary for __10s__
* Move the model to the runway ready for take off.  Wait __10s__ the go ahead and fly

### Preparing logs __with__ an RC connection to your FC hardware ###
If you have your FC hardware logging your RC channels, you can use a spare switch/channel to tell FCBE when it should report the position.

* Fire up your model and wait for the GPS to be locked
* Place the model on the pilot's position
  * Flick your switch
* Place the model on your centreline reference position, typically at least 25m from the pilot's position
  * Flick your switch back
* Go ahead and fly

### Analysing your logs
1. Choose or drop an ArduPilot `.BIN` log.
2. Select stationary-period or RC-switch position detection. Set the RC channel when using the switch method.
3. Extract the box, use the radio buttons to choose the pilot and centre positions, and download the `.f3a` file.
4. Use the GPS accuracy and message-rate panels for diagnostics.

## Configuration
The selected detection method and RC channel are saved in the current browser. Stationary detection parameters are code constants in `src/lib/fcbe/config.js`. Message rates include the supported log types, including IMU. The vendored JsDataflashParser is pinned to commit `d8967f6e4b4415492ea7d9b1adb1a6dc026f2b75`; third-party licenses are listed in `public/THIRD_PARTY_NOTICES.txt`.

## Contact

arnie@spoonwibble.com

## License

FC Box Extractor is licensed under the GNU General Public License, version 3.
See [LICENSE](./LICENSE) for the full license text.
