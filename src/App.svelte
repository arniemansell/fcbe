<script>
  import { onDestroy } from "svelte";
  import { parseDataflashFile } from "./lib/dataflash/parseLog.js";
  import { loadConfig, saveConfig } from "./lib/fcbe/config.js";
  import {
    calculateGpsAccuracy,
    calculateMessageRates,
    extractBox,
    serializeF3aBox,
  } from "./lib/fcbe/extract.js";
  import { pythonFloatString, pythonRound } from "./lib/fcbe/geometry.js";
  import { createLog, hasBlackBoxLoggerParameter } from "./lib/fcbe/logModel.js";

  let config = loadConfig();
  let extractionMode = config.extraction_mode;
  let rcChannel = config.find_rc_switch_times.rc_switch_channel;
  let isHelpPage = window.location.hash === "#help";

  let fileInput;
  let log = null;
  let extraction = null;
  let selectedPilotIndex = null;
  let selectedCentreIndex = null;
  let detailsOpen = false;
  let gpsAccuracy = null;
  let messageRates = [];
  let busy = false;
  let progress = { stage: "", percentage: null };
  let notice = "";
  let warning = "";
  let error = "";
  let parseAbortController;
  let loadSequence = 0;

  function syncPageFromHash() {
    isHelpPage = window.location.hash === "#help";
  }

  window.addEventListener("hashchange", syncPageFromHash);
  onDestroy(() => {
    parseAbortController?.abort();
    window.removeEventListener("hashchange", syncPageFromHash);
  });

  function persistSettings() {
    config = {
      ...config,
      extraction_mode: extractionMode,
      find_rc_switch_times: {
        ...config.find_rc_switch_times,
        rc_switch_channel: Number(rcChannel),
      },
    };
    try {
      saveConfig(config);
      error = "";
    } catch (reason) {
      error = `Settings could not be saved in this browser: ${reason.message}`;
    }
  }

  async function loadFile(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".bin")) {
      error = "Choose an ArduPilot .BIN log file.";
      return;
    }

    parseAbortController?.abort();
    parseAbortController = new AbortController();
    const { signal } = parseAbortController;
    const requestId = ++loadSequence;
    log = null;
    extraction = null;
    selectedPilotIndex = null;
    selectedCentreIndex = null;
    detailsOpen = false;
    gpsAccuracy = null;
    messageRates = [];
    busy = true;
    error = "";
    warning = "";
    notice = `Reading ${file.name} locally...`;

    try {
      const messages = await parseDataflashFile(file, (nextProgress) => {
        if (requestId !== loadSequence) return;
        progress = nextProgress;
        if (nextProgress.stage) notice = nextProgress.stage;
      }, signal);
      if (requestId !== loadSequence) return;
      const parsedLog = createLog(messages, file.name);
      log = parsedLog;
      warning = hasBlackBoxLoggerParameter(parsedLog.messages)
        ? "FC Box Extractor will not work if the logger is in Black Box mode."
        : "";
      if (!parsedLog.valid) {
        error = parsedLog.error;
        notice = `${file.name} could not be analysed.`;
      } else {
        notice = "Log loaded.";
      }
    } catch (reason) {
      if (requestId === loadSequence && reason.name !== "AbortError") {
        error = `Unable to parse ${file.name}: ${reason.message}`;
        notice = "";
      }
    } finally {
      if (requestId === loadSequence) {
        busy = false;
        progress = { stage: "", percentage: null };
      }
    }
  }

  function onFileChange(event) {
    loadFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = "";
  }

  function onDrop(event) {
    event.preventDefault();
    loadFile(event.dataTransfer.files?.[0]);
  }

  function runExtraction() {
    persistSettings();
    extraction = extractBox(log, config);
    selectedPilotIndex = null;
    selectedCentreIndex = null;
    detailsOpen = false;
    if (extraction.error) {
      error = extraction.error;
      notice = "";
    } else {
      error = "";
      notice = "";
    }
  }

  function showGpsAccuracy() {
    gpsAccuracy = calculateGpsAccuracy(log);
    if (!gpsAccuracy) {
      error = "Log is missing GPS or GPA entries.";
      return;
    }
    error = "";
  }

  function showMessageRates() {
    messageRates = calculateMessageRates(
      log,
      config.open_file.message_types,
    );
    error = "";
  }

  function clearLog() {
    loadSequence += 1;
    parseAbortController?.abort();
    log = null;
    extraction = null;
    selectedPilotIndex = null;
    selectedCentreIndex = null;
    detailsOpen = false;
    gpsAccuracy = null;
    messageRates = [];
    notice = "";
    warning = "";
    error = "";
    busy = false;
    progress = { stage: "", percentage: null };
  }

  function displayNumber(value, digits) {
    return pythonFloatString(pythonRound(value, digits));
  }

  function displayTime(timeUs) {
    return `${displayNumber(timeUs / 1_000_000, 1)}s`;
  }

  function candidateIndexFor(entry) {
    return (
      extraction?.candidates?.findIndex(
        (candidate) =>
          candidate.index === entry.position.index &&
          candidate.TimeUS === entry.position.TimeUS,
      ) ?? -1
    );
  }

  function selectPosition(role, index) {
    if (role === "pilot") {
      selectedPilotIndex = index;
    } else {
      selectedCentreIndex = index;
    }
    updateBoxSelection();
  }

  function updateBoxSelection() {
    if (
      selectedPilotIndex === null ||
      selectedCentreIndex === null ||
      selectedPilotIndex === selectedCentreIndex
    ) {
      extraction = { ...extraction, box: null };
      return;
    }

    extraction = {
      ...extraction,
      box: {
        pilot: extraction.candidates[selectedPilotIndex],
        centre: extraction.candidates[selectedCentreIndex],
      },
    };
  }

  function copyCoordinates(position) {
    navigator.clipboard
      .writeText(`${displayNumber(position.Lat, 7)}, ${displayNumber(position.Lng, 7)}`)
      .then(() => {
        notice = "Coordinates copied.";
        error = "";
      })
      .catch((reason) => {
        error = `Could not copy coordinates: ${reason.message}`;
      });
  }

  function downloadBox() {
    try {
      const content = serializeF3aBox(extraction?.box);
      const url = URL.createObjectURL(
        new Blob([content], { type: "text/plain;charset=utf-8" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${log.filename.split(".")[0]}.f3a`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      notice = "F3A Zone file downloaded.";
      error = "";
    } catch (reason) {
      error = `Could not create the F3A file: ${reason.message}`;
    }
  }
</script>

<svelte:head>
  <title>{isHelpPage ? "Help | FC Box Extractor" : "FC Box Extractor"}</title>
</svelte:head>

<main class="page-shell">
  <header class="topbar">
    <h1>FC Box Extractor</h1>
    <nav aria-label="Main navigation">
      {#if isHelpPage}
        <a class="button button-quiet button-small" href="#app">Back to extractor</a>
      {:else}
        <a class="button button-quiet button-small" href="#help">Help</a>
      {/if}
    </nav>
  </header>

  {#if isHelpPage}
    <section class="panel help-panel" aria-labelledby="help-title">
      <div class="section-heading">
        <div>
          <p class="eyebrow">HELP</p>
          <h2 id="help-title">Using FC Box Extractor</h2>
        </div>
      </div>

      <p class="help-warning">
        The box extractor will not work if your FC logger is configured in
        <a
          href="https://ardupilot.org/plane/docs/common-blackboxlogger.html"
          target="_blank"
          rel="noreferrer"
        >Black Box mode</a>.
        Black Box mode truncates the log before takeoff and after landing, so it
        will not contain the box positions you recorded.
      </p>

      <div class="help-grid">
        <article>
          <h3>Preparing logs without an RC connection</h3>
          <p>
            If your flight controller does not log RC channels, use stationary
            periods to record the positions.
          </p>
          <ol>
            <li>Wait for the GPS to lock.</li>
            <li>Place the model at the pilot's position and leave it stationary for 10 seconds.</li>
            <li>
              Place it at your centreline reference position, typically at least
              25 metres from the pilot, and leave it stationary for 10 seconds.
            </li>
            <li>Move it to the runway, wait 10 seconds, then fly.</li>
          </ol>
        </article>

        <article>
          <h3>Preparing logs with an RC connection</h3>
          <p>
            If your flight controller logs RC channels, use a spare switch to
            mark the positions.
          </p>
          <ol>
            <li>Wait for the GPS to lock.</li>
            <li>Place the model at the pilot's position and flick the switch.</li>
            <li>
              Place it at your centreline reference position, typically at least
              25 metres from the pilot, and flick the switch back.
            </li>
            <li>Fly.</li>
          </ol>
        </article>
      </div>

      <div class="help-analysis">
        <h3>Analysing your log</h3>
        <ol>
          <li>Choose or drop an ArduPilot <code>.BIN</code> log.</li>
          <li>
            Select stationary-period or RC-switch position detection. Set the RC
            channel when using the switch method.
          </li>
          <li>
            Extract the box, use the radio buttons to choose the pilot and centre
            positions, then download the <code>.f3a</code> file.
          </li>
          <li>Use the GPS accuracy and message-rate panels for diagnostics.</li>
        </ol>
      </div>
    </section>
  {:else}
  <section
    class="upload-panel panel"
    aria-label="BIN file drop zone"
    ondragover={(event) => event.preventDefault()}
    ondrop={onDrop}
  >
    {#if log || busy}
      <div class="section-heading">
        {#if log}
          <button class="button button-quiet" onclick={clearLog}>Clear log</button>
        {:else if busy}
          <button class="button button-quiet" onclick={clearLog}>Cancel parsing</button>
        {/if}
      </div>
    {/if}
    <p class="muted">Choose an ArduPilot <code>.BIN</code> file or drop it here. Parsing happens locally in your browser.</p>
    <div class="upload-row">
      <button class="button button-primary" onclick={() => fileInput?.click()} disabled={busy}>
        {busy ? "Parsing log…" : "Choose BIN file"}
      </button>
      <input
        bind:this={fileInput}
        class="visually-hidden"
        type="file"
        accept=".bin,.BIN"
        onchange={onFileChange}
      />
    </div>
    {#if busy}
      <div class="progress-track" aria-label="Parsing log">
        <div class:indeterminate={progress.percentage === null} style={`width: ${progress.percentage ?? 35}%`}></div>
      </div>
    {/if}
    {#if notice}<p class="notice" role="status">{notice}</p>{/if}
    {#if warning}<p class="warning" role="alert">{warning}</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>

  {#if log?.valid}
    <section class="summary-grid" aria-label="Log summary">
      <article class="summary-card panel">
        <span class="summary-label">FILE</span>
        <strong class="file-name">{log.filename}</strong>
      </article>
      <article class="summary-card panel">
        <span class="summary-label">POSITION SOURCE</span>
        <strong>{log.positionMessage}</strong>
      </article>
      <article class="summary-card panel">
        <span class="summary-label">ORIGIN</span>
        <strong>{displayNumber(log.origin.Lat, 7)}, {displayNumber(log.origin.Lng, 7)}</strong>
        <span class="summary-sub">{displayTime(log.origin.TimeUS)} · {displayNumber(log.origin.Alt, 2)} m altitude</span>
      </article>
    </section>

    <section class="panel settings-panel">
      <p class="eyebrow">EXTRACTION</p>
      <div class="settings-grid">
        <fieldset class="mode-switch" aria-label="Detection method">
          <label>
            <input
              type="radio"
              name="extraction-mode"
              value="stationary"
              bind:group={extractionMode}
              onchange={persistSettings}
            />
            Stationary period
          </label>
          <label>
            <input
              type="radio"
              name="extraction-mode"
              value="rc_switch"
              bind:group={extractionMode}
              onchange={persistSettings}
            />
            RC switch
          </label>
        </fieldset>
        {#if extractionMode === "rc_switch"}
          <label>
            RC switch channel
            <input type="number" min="1" max="24" step="1" bind:value={rcChannel} onchange={persistSettings} />
          </label>
        {/if}
      </div>
      <button class="button button-primary extract-button" onclick={runExtraction}>Extract box</button>
    </section>
  {/if}

  {#if extraction}
    <section class="panel results-panel" aria-label="Extraction results">
      <div class="section-heading">
        <div>
          <p class="eyebrow">EXTRACTION RESULTS</p>
          {#if extraction.error}
            <h2>No box extracted</h2>
          {:else if !extraction.box}
            <h2>Choose pilot and centre positions</h2>
          {/if}
        </div>
        <div class="result-actions">
          {#if extraction.messages?.length}
            <button
              class="button button-quiet"
              aria-expanded={detailsOpen}
              aria-controls="extraction-details"
              onclick={() => (detailsOpen = !detailsOpen)}
            >{detailsOpen ? "Hide detail" : "Detail"}</button>
          {/if}
          {#if extraction.box}
            <button class="button button-primary" onclick={downloadBox}>Download .f3a</button>
          {/if}
        </div>
      </div>

      {#if extraction.entries?.length}
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Distance from origin</th>
                <th scope="col">Latitude</th>
                <th scope="col">Longitude</th>
                <th scope="col" class="position-choice">Pilot</th>
                <th scope="col" class="position-choice">Centre</th>
              </tr>
            </thead>
            <tbody>
              {#each extraction.entries as entry}
                {@const candidateIndex = candidateIndexFor(entry)}
                <tr>
                  <td>{displayTime(entry.timeUs)}</td>
                  <td>{displayNumber(entry.distanceFromOrigin, 1)} m</td>
                  <td class="mono">{displayNumber(entry.position.Lat, 7)}</td>
                  <td class="mono">{displayNumber(entry.position.Lng, 7)}</td>
                  <td class="position-choice">
                    {#if candidateIndex >= 0}
                      <input
                        type="radio"
                        name="pilot-position"
                        aria-label={`Choose pilot position at ${displayTime(entry.timeUs)}`}
                        checked={selectedPilotIndex === candidateIndex}
                        disabled={selectedCentreIndex === candidateIndex}
                        onchange={() => selectPosition("pilot", candidateIndex)}
                      />
                    {/if}
                  </td>
                  <td class="position-choice">
                    {#if candidateIndex >= 0}
                      <input
                        type="radio"
                        name="centre-position"
                        aria-label={`Choose centre position at ${displayTime(entry.timeUs)}`}
                        checked={selectedCentreIndex === candidateIndex}
                        disabled={selectedPilotIndex === candidateIndex}
                        onchange={() => selectPosition("centre", candidateIndex)}
                      />
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}

      {#if extraction.box}
        <div class="box-cards">
          {#each [["Pilot", extraction.box.pilot], ["Centre", extraction.box.centre]] as [label, position]}
            <article class="coordinate-card">
              <div class="coordinate-heading">
                <h3>{label}</h3>
                <button class="button button-small button-quiet" onclick={() => copyCoordinates(position)}>Copy</button>
              </div>
              <dl>
                <div><dt>Latitude</dt><dd>{displayNumber(position.Lat, 7)}</dd></div>
                <div><dt>Longitude</dt><dd>{displayNumber(position.Lng, 7)}</dd></div>
                <div><dt>Altitude</dt><dd>{displayNumber(position.Alt, 2)} m</dd></div>
              </dl>
            </article>
          {/each}
        </div>
      {/if}
      {#if extraction.error}<p class="error">{extraction.error}</p>{/if}
      {#if extraction.messages?.length}
        <ul id="extraction-details" class="log-messages" hidden={!detailsOpen}>
          {#each extraction.messages as message}<li>{message}</li>{/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if log?.valid}
    <section class="diagnostics-grid">
      <article class="panel diagnostic-panel">
        <div class="section-heading">
          <div><h2 class="eyebrow">GPS Performance</h2></div>
          <button class="button button-quiet button-small" onclick={showGpsAccuracy}>Calculate</button>
        </div>
        {#if gpsAccuracy}
          <div class="table-wrap">
            <table>
              <thead><tr><th>Metric</th><th>Min</th><th>Average</th><th>Max</th></tr></thead>
              <tbody>
                <tr><td>Horizontal accuracy (m)</td>{#each gpsAccuracy.horizontal as value}<td>{displayNumber(value, 1)}</td>{/each}</tr>
                <tr><td>Vertical accuracy (m)</td>{#each gpsAccuracy.vertical as value}<td>{displayNumber(value, 1)}</td>{/each}</tr>
                <tr><td>Satellites</td>{#each gpsAccuracy.satellites as value}<td>{displayNumber(value, 1)}</td>{/each}</tr>
              </tbody>
            </table>
          </div>
        {/if}
      </article>

      <article class="panel diagnostic-panel">
        <div class="section-heading">
          <div><h2 class="eyebrow">Log Message Rates</h2></div>
          <button class="button button-quiet button-small" onclick={showMessageRates}>Calculate</button>
        </div>
        {#if messageRates.length}
          <div class="table-wrap">
            <table>
              <thead><tr><th>Message</th><th>Count</th><th>Rate</th><th>Period</th></tr></thead>
              <tbody>
                {#each messageRates as row}
                  <tr>
                    <td>{row.type}</td>
                    {#if row.missing}
                      <td colspan="3" class="muted">not found in the log</td>
                    {:else}
                      <td>{row.count}</td><td>{displayNumber(row.frequencyHz, 1)} Hz</td><td>{displayNumber(row.periodMs, 1)} ms</td>
                    {/if}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </article>
    </section>
  {/if}
  {/if}

  <footer>
    <span>FC Box Extractor</span>
    <span>
      DataFlash parsing by
      <a href="https://github.com/ThomasDavid0/JsDataflashParser" target="_blank" rel="noreferrer">JsDataflashParser</a>
      · <a href="./THIRD_PARTY_NOTICES.txt">Third-party notices</a>
    </span>
  </footer>
</main>
