# README #

## What is FCBE? ##
Flight-Coach Box Extractor (FCBE) is a Python application for extracting the F3A box coordinates from a flight-coach/ardupilot .bin file.

The repository also contains a static Svelte web app. It parses selected BIN files locally in the browser with [JsDataflashParser](https://github.com/ThomasDavid0/JsDataflashParser) and does not upload log data.

## Run and build the web app ##

Install Node.js 22 or newer, then run:

~~~powershell
npm ci
npm run dev
~~~

Run the parity-focused JavaScript tests and create the static site:

~~~powershell
npm test
npm run build
~~~

To publish on GitHub Pages, set the repository's Pages source to **GitHub Actions**. The workflow at `.github/workflows/pages.yml` builds and deploys the site on pushes to `main`.

The web app lets you choose stationary-period or RC-switch position detection; the RC channel and selected method are saved in the current browser. Stationary detection parameters are fixed in `STATIC_POSITION_CONSTANTS` in `src/lib/fcbe/config.js`. The uploaded BIN remains local to the browser session. The vendored Dataflash parser is pinned to commit `d8967f6e4b4415492ea7d9b1adb1a6dc026f2b75`; its GPL license is included with its source.

## How to Install and Run ##
* Download the latest release zip file (see _Assets_ [here](https://github.com/arniemansell/fcbe/releases)) to a suitable folder e.g., My Documents\fcbe
* Right click the zip file and do Extract All
* Browse to the extracted folder
* Double click fcbe.exe to run it
* If the FCBE window does not appear, it could be because Windows has blocked it. See [here](https://www.technewstoday.com/this-file-came-from-another-computer-and-might-be-blocked/) to unblock it.

## How to use it ##
### Preparing logs __without__ an RC connection to your FC hardware ###
Most people do not have their FC hardware connected to their RX so do not have the RC channels in their logs.  In this case, FCBE allows you to determine the box coordinates by placing the model and leaving it stationary.

* Fire up your model and wait for the GPS to be locked
* Place the model on the pilot's position
  * Leave it stationary for __20s__
* Place the model on your centreline reference position, typically at least 25m from the pilot's position
  * Leave it stationary for __20s__
* Go ahead and fly

### Preparing logs __with__ an RC connection to your FC hardware ###
If you have your FC hardware logging your RC channels, you can use a spare switch/channel to tell FCBE when it should report the position.

* Fire up your model and wait for the GPS to be locked
* Place the model on the pilot's position
  * Flick your switch
* Place the model on your centreline reference position, typically at least 25m from the pilot's position
  * Flick your switch back
* Go ahead and fly

### Analysing your logs to extract box positions ###
* Run FCBE
* If you are using an RC switch channel for positioning, set RC Ch: to the correct channel number.  If not, leave it set to RC Ch: 0.
* Click _Open .bin File_ and choose the log file.  FCBE will parse the file:
~~~
Opening E:/APM/LOGS/00000086.BIN...
Using POS messages for position info.
Position message type: POS
Origin: (19.5s):  Lat: 51.6417779  Lng: -2.5262046  Alt: 3.58
~~~
* Click _Extract Box_.
* If you are using the stationary model method, FCBE will give you the locations of when it thinks the model was stationary:
~~~
Stationary between 31.5s and 71.0s
Stationary between 87.0s and 115.5s
Stationary between 122.0s and 299.5s
Stationary between 828.5s and 850.0s

Position at time 51.2s, 10.4m from origin:
51.6417982
-2.5260783

Position at time 101.2s, 26.6m from origin:
51.641643
-2.5258948

Position at time 210.7s, 21.8m from origin:
51.6417084
-2.5259194

Position at time 839.2s, 23.4m from origin:
51.641578
-2.5261281
~~~
  * If you are using an RC switch channel, FCBE will give you the positions for when you moved the switch:
~~~
Found 3 switch transitions of channel C6
Skippng time 7.8s as it occurs before the origin time (60.4)

Position at time 91.9s, 5.1m from origin:
51.4047592
-2.8190973

Position at time 123.8s, 37.4m from origin:
51.4045127
-2.8187682
~~~
* You can now select (double-click) and copy (ctrl-c) the relevant Lattitudes and Longitudes and paste them (ctrl-v) into FlightCoach Plotter

### Analysing your logs for GPS accuracy and message rates ###
These are two extra functions which can be useful for debugging Flight Coach issues.

If your FC is logging GPS messages, FCBE can calculate the minimum/average/maximum Horizontal and Vertical accuracy estimates and the satellite counts. It does this for the middle 70% of the log. Having loaded a log, click _GPS Accuracy_:
~~~
Accuracy  (min,avg,max):  H [0.2 0.3 0.6]m   V [0.4 0.5 1.1]m
Sat Count (min,avg,max):  [19 26.3 30]
~~~

To check the rates at which your FC is logging various messages, click on _Msg. Rates_:
~~~
XKF1:  43837 messages at 50.0Hz (20.0ms)
POS:  21708 messages at 25.0Hz (40.0ms)
ATT:  21943 messages at 25.0Hz (40.0ms)
GPS:  7917 messages at 9.1Hz (109.9ms)
GPA:  7917 messages at 9.1Hz (109.9ms)
MAG:  8778 messages at 10.0Hz (100.0ms)
RCIN:  21942 messages at 25.0Hz (40.0ms)
~~~
Note that XKF1 includes messages relating to multiple IMUs if you have them.

## How do I get set up to contribute? ##
### Setup for Dev ###
* Clone the repository
* In Visual Studio Code, install UV
* uv venv
* Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
* .venv\Scripts\activate
* uv sync
* You can now run fcbe
~~~
python fcbe.py
~~~

### Create a distributable ZIP ###
~~~
build.bat
~~~
This will use pyinstaller to create a standalone windows executable and _internal directory, and then zip it into a single archive file.


### Who do I talk to? ###

arnie@spoonwibble.com