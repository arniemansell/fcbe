import { afterEach, describe, expect, it, vi } from "vitest";
import { parseDataflashFile } from "./parseLog.js";
import { calculateMessageRates } from "../fcbe/extract.js";
import { loadConfig } from "../fcbe/config.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("DataFlash message selection", () => {
  it("parses IMU and keeps it enabled in existing saved settings", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () =>
        JSON.stringify({ open_file: { message_types: ["GPS"] } }),
    });
    const config = loadConfig();
    expect(config.open_file.message_types).toContain("IMU");

    let parseRequest;
    class MockWorker {
      postMessage(request) {
        parseRequest = request;
        queueMicrotask(() => {
          this.onmessage({
            data: {
              messageType: "IMU",
              messageList: { TimeUS: Float64Array.from([1_000, 2_000]) },
            },
          });
          this.onmessage({ data: { messagesDoneLoading: true } });
        });
      }

      terminate() {}
    }
    vi.stubGlobal("Worker", MockWorker);

    const messages = await parseDataflashFile({
      arrayBuffer: async () => new ArrayBuffer(0),
    });

    expect(parseRequest.messages).toContain("IMU");
    expect(parseRequest.messages).toContain("PARM");
    expect(messages.IMU.TimeUS).toEqual(Float64Array.from([1_000, 2_000]));
    expect(
      calculateMessageRates({ messages }, config.open_file.message_types).find(
        (rate) => rate.type === "IMU",
      ),
    ).toEqual({
      type: "IMU",
      count: 2,
      frequencyHz: 2000,
      periodMs: 0.5,
    });
  });
});
