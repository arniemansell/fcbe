import { describe, expect, it } from "vitest";
import {
  calculateGpsAccuracy,
  calculateMessageRates,
  extractBox,
  findRcSwitchTimes,
  findStaticPositionTimes,
  serializeF3aBox,
} from "./extract.js";
import {
  distance2dMetres,
  geodesicDistanceMetres,
  pythonFloatString,
  pythonRound,
} from "./geometry.js";
import {
  createLog,
  hasBlackBoxLoggerParameter,
  nearestIndex,
  normalizeMessage,
} from "./logModel.js";

function positions(times, latitudes, altitudes = times.map(() => 0)) {
  return {
    TimeUS: Float64Array.from(times),
    Lat: Float64Array.from(latitudes),
    Lng: Float64Array.from(times, () => 0),
    Alt: Float64Array.from(altitudes),
  };
}

describe("DataFlash normalization", () => {
  it("detects the Black Box logger ARMING_BBOX_SPD parameter", () => {
    expect(
      hasBlackBoxLoggerParameter({
        PARM: { Name: ["ARMING_BBOX_SPD", "OTHER_PARAM"] },
      }),
    ).toBe(true);
    expect(hasBlackBoxLoggerParameter({ PARM: { Name: ["OTHER_PARAM"] } })).toBe(
      false,
    );
    expect(hasBlackBoxLoggerParameter({})).toBe(false);
  });

  it("converts parser milliseconds back to microseconds", () => {
    const message = normalizeMessage({
      time_boot_ms: Float64Array.from([0.5, 1250.25]),
      Lat: Float64Array.from([51, 52]),
    });

    expect(Array.from(message.TimeUS)).toEqual([500, 1_250_250]);
  });

  it("prefers POS, selects the same origin time, and scales source time", () => {
    const times = Float64Array.from({ length: 14 }, (_, index) => index * 1_000_000);
    const pos = {
      time_boot_ms: times.map((value) => value / 1000),
      Lat: Float64Array.from({ length: 14 }, (_, index) => 51 + index / 1e6),
      Lng: Float64Array.from({ length: 14 }, () => -2),
      Alt: Float64Array.from({ length: 14 }, () => 2),
    };
    const gps = { ...pos };
    const log = createLog({ GPS: gps, POS: pos }, "flight.BIN");

    expect(log.valid).toBe(true);
    expect(log.positionMessage).toBe("POS");
    expect(log.origin.index).toBe(2);
    expect(log.origin.TimeUS).toBe(2_000_000);
  });

  it("chooses the first item when nearest timestamp distances tie", () => {
    expect(nearestIndex([0, 10, 20], 5)).toBe(0);
  });

  it("merges multi-instance messages in timestamp order", () => {
    const timeUs = Float64Array.from([0, 2_000_000, 4_000_000]);
    const pos = {
      time_boot_ms: Float64Array.from(timeUs, (value) => value / 1000),
      Lat: Float64Array.from(timeUs, () => 51),
      Lng: Float64Array.from(timeUs, () => -2),
      Alt: Float64Array.from(timeUs, () => 2),
    };
    const gps0 = {
      time_boot_ms: Float64Array.from([0, 4_000]),
      Status: Float64Array.from([3, 3]),
      NSats: Float64Array.from([10, 12]),
    };
    const gps1 = {
      time_boot_ms: Float64Array.from([2_000]),
      Status: Float64Array.from([3]),
      NSats: Float64Array.from([11]),
    };
    const imu0 = {
      time_boot_ms: Float64Array.from([0, 4_000]),
      GyrX: Float64Array.from([1, 3]),
    };
    const imu1 = {
      time_boot_ms: Float64Array.from([2_000]),
      GyrX: Float64Array.from([2]),
    };
    const log = createLog({
      POS: pos,
      "GPS[0]": gps0,
      "GPS[1]": gps1,
      "IMU[0]": imu0,
      "IMU[1]": imu1,
    }, "flight.BIN");

    expect(Array.from(log.messages.GPS.TimeUS)).toEqual([0, 2_000_000, 4_000_000]);
    expect(Array.from(log.messages.GPS.NSats)).toEqual([10, 11, 12]);
    expect(Array.from(log.messages.IMU.TimeUS)).toEqual([0, 2_000_000, 4_000_000]);
    expect(calculateMessageRates(log, ["IMU"])[0]).toMatchObject({
      type: "IMU",
      count: 3,
    });
  });
});

describe("WGS84 geometry", () => {
  it("matches the WGS84 equatorial degree distance", () => {
    expect(geodesicDistanceMetres({ Lat: 0, Lng: 0 }, { Lat: 0, Lng: 1 })).toBeCloseTo(
      111_319.49079327357,
      7,
    );
  });

  it("measures ellipsoidal surface distance independently of altitude", () => {
    const horizontal = geodesicDistanceMetres(
      { Lat: 0, Lng: 0 },
      { Lat: 0, Lng: 0.001 },
    );
    expect(
      distance2dMetres(
        { Lat: 0, Lng: 0, Alt: 3 },
        { Lat: 0, Lng: 0.001, Alt: 7 },
      ),
    ).toBeCloseTo(horizontal, 10);
  });

  it("uses ties-to-even decimal rounding like Python round", () => {
    expect(pythonRound(2.675, 2)).toBe(2.67);
    expect(pythonRound(1.25, 1)).toBe(1.2);
    expect(pythonRound(1.35, 1)).toBe(1.4);
    expect(pythonFloatString(pythonRound(0.0000001, 7))).toBe("1e-07");
  });
});

describe("FCBE analysis", () => {
  it("detects threshold crossings on the preceding RC sample time", () => {
    const log = {
      messages: {
        RCIN: {
          C6: Float64Array.from([1499, 1500, 1499]),
          TimeUS: Float64Array.from([100, 200, 300]),
        },
      },
    };
    expect(findRcSwitchTimes(log, 6).times).toEqual([100, 200]);
  });

  it("emits the existing stationary-window measurement point", () => {
    const times = Float64Array.from({ length: 41 }, (_, index) => index * 500_000);
    const columns = positions(times, times.map(() => 51));
    const log = {
      valid: true,
      positions: columns,
      origin: { Lat: 51, Lng: 0, Alt: 0, TimeUS: 0, index: 0 },
      timeRangeUs: [0, 20_000_000],
    };

    expect(findStaticPositionTimes(log).times).toEqual([14_000_000]);
  });

  it("uses eight seconds above 12 metres per second to detect takeoff", () => {
    const times = Float64Array.from({ length: 81 }, (_, index) => index * 500_000);
    const latitudes = [];
    const altitudes = [];
    const speeds = [];
    for (const timeUs of times) {
      const seconds = timeUs / 1_000_000;
      let latitude;
      if (seconds < 6) latitude = 0;
      else if (seconds < 7) latitude = (seconds - 6) * 0.001;
      else if (seconds < 13) latitude = 0.001;
      else if (seconds < 14) latitude = 0.001 + (seconds - 13) * 0.001;
      else if (seconds < 20) latitude = 0.002;
      else if (seconds < 21) latitude = 0.002 + (seconds - 20) * 0.001;
      else latitude = 0.003;
      latitudes.push(latitude);
      altitudes.push(40);
      speeds.push(seconds >= 22 && seconds <= 30 ? 13 : 0);
    }

    const log = {
      valid: true,
      positions: positions(times, latitudes, altitudes),
      origin: { Lat: 0, Lng: 0, Alt: 0, TimeUS: 0, index: 0 },
      timeRangeUs: [0, 40_000_000],
      messages: {
        GPS: {
          TimeUS: times,
          Spd: Float64Array.from(speeds),
        },
      },
    };
    const result = findStaticPositionTimes(log);

    expect(result.times).toHaveLength(4);
    expect(result.messages).toContain("Search stopped after takeoff (30s)");
  });

  it("does not detect takeoff at 12 metres per second or before eight seconds", () => {
    const times = Float64Array.from({ length: 81 }, (_, index) => index * 500_000);
    const speeds = Float64Array.from(times, (timeUs) => {
      const seconds = timeUs / 1_000_000;
      if (seconds >= 22 && seconds < 30) return 13;
      if (seconds >= 30) return 12;
      return 0;
    });
    const log = {
      valid: true,
      positions: positions(times, times.map(() => 51), times.map(() => 40)),
      origin: { Lat: 51, Lng: 0, Alt: 0, TimeUS: 0, index: 0 },
      timeRangeUs: [0, 40_000_000],
      messages: {
        GPS: { TimeUS: times, Spd: speeds },
      },
    };

    const result = findStaticPositionTimes(log);
    expect(result.messages.some((message) => message.includes("Search stopped after takeoff"))).toBe(false);
  });

  it("uses only the selected position detection method", () => {
    const times = Float64Array.from({ length: 41 }, (_, index) => index * 500_000);
    const log = {
      valid: true,
      positions: positions(times, times.map(() => 51)),
      origin: { Lat: 51, Lng: 0, Alt: 0, TimeUS: 0, index: 0 },
      timeRangeUs: [0, 20_000_000],
      messages: {
        RCIN: {
          C6: Float64Array.from(times, () => 1400),
          TimeUS: times,
        },
      },
    };

    const stationary = extractBox(log, {
      extraction_mode: "stationary",
      find_rc_switch_times: { rc_switch_channel: 6 },
    });
    expect(stationary.times).toEqual([14_000_000]);
    expect(stationary.messages.some((message) => message.includes("switch transitions"))).toBe(false);

    const rcSwitch = extractBox(log, {
      extraction_mode: "rc_switch",
      find_rc_switch_times: { rc_switch_channel: 6 },
    });
    expect(rcSwitch.times).toEqual([]);
    expect(rcSwitch.messages).toContain("Found 0 switch transitions of channel C6");
  });

  it("returns detected position candidates without assigning pilot and centre", () => {
    const columns = {
      TimeUS: Float64Array.from([0, 3_000_000, 6_000_000, 9_000_000, 12_000_000, 15_000_000]),
      Lat: Float64Array.from([51, 51, 51.001, 51.002, 51.003, 51.004]),
      Lng: Float64Array.from([-2, -2, -2, -2, -2, -2]),
      Alt: Float64Array.from([2, 2, 2, 2, 2, 2]),
    };
    const rcInput = {
      C6: Float64Array.from([1499, 1500, 1499, 1500, 1499, 1500]),
      TimeUS: Float64Array.from([0, 3_000_000, 6_000_000, 9_000_000, 12_000_000, 15_000_000]),
    };
    const log = createLog({ POS: columns, RCIN: rcInput }, "flight.test.BIN");
    const result = extractBox(log, {
      find_rc_switch_times: { rc_switch_channel: 6 },
      find_static_position_times: {},
    });

    expect(result.box).toBeUndefined();
    expect(result.candidates.map((candidate) => candidate.Lat)).toEqual([
      51,
      51.001,
      51.002,
      51.003,
    ]);
    expect(serializeF3aBox({
      pilot: result.candidates[2],
      centre: result.candidates[3],
    })).toBe(
      "Emailed box data for F3A Zone Pro - please DON'T modify!\n" +
        "1\n51.002\n-2.0\n51.003\n-2.0\n2.0\n",
    );
  });

  it("keeps the minimum/average/maximum calculation over the middle 70 percent", () => {
    const log = {
      messages: {
        GPA: {
          HAcc: Float64Array.from({ length: 1000 }, (_, index) => index),
          VAcc: Float64Array.from({ length: 1000 }, (_, index) => index),
        },
        GPS: {
          NSats: Float64Array.from({ length: 1000 }, (_, index) => index),
        },
      },
    };
    expect(calculateGpsAccuracy(log)).toEqual({
      horizontal: [150, 499.5, 849],
      vertical: [150, 499.5, 849],
      satellites: [150, 499.5, 849],
    });
  });

  it("preserves the existing message-rate denominator", () => {
    const rates = calculateMessageRates(
      {
        messages: {
          POS: { TimeUS: Float64Array.from([0, 1_000_000, 2_000_000]) },
        },
      },
      ["POS", "GPS"],
    );
    expect(rates).toEqual([
      { type: "POS", count: 3, frequencyHz: 1.5, periodMs: 666.7 },
      { type: "GPS", missing: true },
    ]);
  });
});
