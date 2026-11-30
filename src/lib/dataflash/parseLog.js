const PARSER_MESSAGES = [
  "XKF1",
  "POS",
  "ATT",
  "GPS",
  "GPA",
  "MAG",
  "RCIN",
  "ACC",
  "IMU",
  "PARM",
];

export function parseDataflashFile(file, onProgress = () => {}, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./vendor/JsDataflashParser.js", import.meta.url),
      { type: "module" },
    );
    const messages = {};
    let settled = false;

    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", abort);
      worker.terminate();
      callback(value);
    };
    const abort = () => {
      finish(reject, new DOMException("Parsing was cancelled.", "AbortError"));
    };

    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });

    worker.onerror = (event) => {
      event.preventDefault();
      finish(reject, new Error(event.message || "Unable to parse this BIN file."));
    };

    worker.onmessage = ({ data }) => {
      if (Object.hasOwn(data, "percentage")) {
        onProgress({
          stage: "Parsing DataFlash messages",
          percentage: Math.max(0, Math.min(99, Math.round(data.percentage))),
        });
      } else if (Object.hasOwn(data, "messageType")) {
        messages[data.messageType] = data.messageList;
        onProgress({
          stage: `Read ${data.messageType} messages`,
          percentage: null,
        });
      } else if (Object.hasOwn(data, "messagesDoneLoading")) {
        onProgress({ stage: "Preparing analysis", percentage: 100 });
        finish(resolve, messages);
      }
    };

    file
      .arrayBuffer()
      .then((buffer) => {
        if (signal?.aborted) {
          abort();
          return;
        }
        onProgress({ stage: "Starting parser", percentage: 0 });
        worker.postMessage(
          {
            action: "parse",
            file: buffer,
            messages: PARSER_MESSAGES,
          },
          [buffer],
        );
      })
      .catch((error) => {
        finish(reject, error);
      });
  });
}
