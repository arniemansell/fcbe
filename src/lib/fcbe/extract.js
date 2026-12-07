import {
  distance2dMetres,
  pythonFloatString,
  pythonRound,
  roundPosition,
} from "./geometry.js";
import { STATIC_POSITION_CONSTANTS } from "./config.js";
import { positionAtTime } from "./logModel.js";

const STEP_US = 500_000;

export function findRcSwitchTimes(log, channel) {
  const rc = log?.messages?.RCIN;
  const channelName = `C${channel}`;
  if (!rc || !rc[channelName] || !rc.TimeUS) {
    return { times: [], message: `Log is missing RCIN messages for channel ${channelName}.` };
  }

  const values = rc[channelName];
  const times = [];
  for (let i = 0; i < values.length - 1; i += 1) {
    if ((values[i] < 1500 && values[i + 1] >= 1500) || (values[i] >= 1500 && values[i + 1] < 1500)) {
      times.push(Number(rc.TimeUS[i]));
    }
  }
  return {
    times,
    message: `Found ${times.length} switch transitions of channel ${channelName}`,
  };
}

function findTakeoffTime(log) {
  const gps = log?.messages?.GPS;
  if (!gps?.Spd || !gps.TimeUS) return null;

  const {
    takeoffSpeedThresholdMetresPerSecond: threshold,
    takeoffSpeedDurationUs: durationUs,
  } = STATIC_POSITION_CONSTANTS;
  const sampleCount = Math.min(gps.Spd.length, gps.TimeUS.length);
  let speedStartTimeUs = null;

  for (let index = 0; index < sampleCount; index += 1) {
    const timeUs = Number(gps.TimeUS[index]);
    if (gps.Spd[index] > threshold) {
      if (speedStartTimeUs === null) speedStartTimeUs = timeUs;
      if (timeUs - speedStartTimeUs >= durationUs) return timeUs;
    } else {
      speedStartTimeUs = null;
    }
  }

  return null;
}

export function findStaticPositionTimes(log) {
  if (!log?.valid) return { times: [], messages: [] };

  const {
    windowUs,
    movementToleranceMetres: tolerance,
  } = STATIC_POSITION_CONSTANTS;
  const [startTime, endTime] = log.timeRangeUs;
  const takeoffTimeUs = findTakeoffTime(log);
  const foundTimes = [];
  const messages = [];
  let now = startTime;
  let state = "find_start";
  let start = now;

  while (now + windowUs <= endTime) {
    const p0 = positionAtTime(log, now);
    const p1 = positionAtTime(log, now + windowUs);
    if (!p0 || !p1) break;

    const takeoffDetected = takeoffTimeUs !== null && now >= takeoffTimeUs;
    if (takeoffDetected && state !== "find_end") {
      messages.push(`Search stopped after takeoff (${pythonRound(now / 1_000_000, 1)}s)`);
      break;
    }

    const distance = distance2dMetres(p0, p1);

    if (state === "find_start") {
      if (distance <= tolerance) {
        start = now;
        state = "find_end";
      }
    } else if (state === "find_end") {
      if (distance > tolerance || takeoffDetected || now + windowUs + STEP_US > endTime) {
        const end = now + windowUs;
        const measureTime = Math.trunc(start + (end - start) * 0.7);
        messages.push(
          `Stationary between ${pythonRound(start / 1_000_000, 1)}s and ` +
            `${pythonRound(end / 1_000_000, 1)}s, will measure at ` +
            `${pythonRound(measureTime / 1_000_000, 1)}s`,
        );
        foundTimes.push(measureTime);
        if (takeoffDetected) {
          messages.push(`Search stopped after takeoff (${pythonRound(now / 1_000_000, 1)}s)`);
          break;
        }
        state = "hysteresis";
      }
    } else if (state === "hysteresis" && distance >= tolerance) {
      state = "find_start";
    }

    now += STEP_US;
  }

  return { times: foundTimes, messages };
}

export function extractBox(log, config) {
  if (!log?.valid) {
    return { error: "Please open a BIN file to be analysed.", times: [], entries: [] };
  }

  const channel = Number(config.find_rc_switch_times.rc_switch_channel);
  const mode =
    config.extraction_mode ??
    (channel === 0 ? "stationary" : "rc_switch");
  let times = [];
  const messages = [];
  if (mode === "rc_switch") {
    const rcResult = findRcSwitchTimes(log, channel);
    times = rcResult.times;
    messages.push(rcResult.message);
  } else {
    const staticResult = findStaticPositionTimes(log);
    times = staticResult.times;
    messages.push(...staticResult.messages);
  }
  if (times.length < 2) {
    return {
      error: "Failed to find at least two times to provide box locations.",
      times,
      entries: [],
      messages,
    };
  }

  const entries = [];
  const candidates = [];
  for (const timeUs of times) {
    if (timeUs < log.origin.TimeUS) {
      messages.push(
        `Skipping time ${pythonRound(timeUs / 1_000_000, 1)}s as it occurs before the origin time ` +
          `(${pythonRound(log.origin.TimeUS / 1_000_000, 1)})`,
      );
      continue;
    }
    const position = positionAtTime(log, timeUs);
    const distanceFromOrigin = distance2dMetres(log.origin, position);
    entries.push({
      timeUs,
      position,
      distanceFromOrigin,
    });

    const clusterIndex = candidates.findIndex(
      (candidate) => distance2dMetres(position, candidate) < 5,
    );
    if (clusterIndex >= 0) {
      candidates[clusterIndex] = position;
    } else {
      candidates.push(position);
    }
  }

  if (candidates.length < 2) {
    return {
      error: "Failed to find two positions that are at least 5m apart.",
      times,
      entries,
      candidates,
      messages,
    };
  }

  if (candidates.length > 2) {
    messages.push(
      `Found ${candidates.length} positions at least 5m apart; choose the pilot and centre positions.`,
    );
  }

  return {
    times,
    entries,
    candidates,
    messages,
  };
}

export function calculateGpsAccuracy(log) {
  const gpa = log?.messages?.GPA;
  const gps = log?.messages?.GPS;
  if (!gpa?.HAcc || !gpa?.VAcc || !gps?.NSats) return null;
  return {
    horizontal: minAverageMax(gpa.HAcc),
    vertical: minAverageMax(gpa.VAcc),
    satellites: minAverageMax(gps.NSats),
  };
}

function minAverageMax(values) {
  if (values.length < 1000) return [0, 0, 0];
  const start = Math.trunc(values.length * 0.15);
  const end = Math.trunc(values.length * 0.85);
  let minimum = Infinity;
  let maximum = -Infinity;
  let total = 0;
  for (let i = start; i < end; i += 1) {
    minimum = Math.min(minimum, values[i]);
    maximum = Math.max(maximum, values[i]);
    total += values[i];
  }
  return [
    pythonRound(minimum, 1),
    pythonRound(total / (end - start), 1),
    pythonRound(maximum, 1),
  ];
}

export function calculateMessageRates(log, messageTypes) {
  return messageTypes.map((type) => {
    const message = log?.messages?.[type];
    if (!message || !message.TimeUS) return { type, missing: true };
    const count = message.TimeUS.length;
    const periodUs =
      (message.TimeUS[count - 1] - message.TimeUS[0]) / count;
    const frequencyHz = periodUs > 0 ? 1_000_000 / periodUs : 0;
    return {
      type,
      count,
      frequencyHz: pythonRound(frequencyHz, 1),
      periodMs: pythonRound(periodUs / 1000, 1),
    };
  });
}

export function serializeF3aBox(box) {
  if (!box?.pilot || !box?.centre) {
    throw new Error("F3A zone has not been set");
  }
  const pilot = roundPosition(box.pilot);
  const centre = roundPosition(box.centre);
  return [
    "Emailed box data for F3A Zone Pro - please DON'T modify!",
    "1",
    pythonFloatString(pythonRound(pilot.Lat, 7)),
    pythonFloatString(pythonRound(pilot.Lng, 7)),
    pythonFloatString(pythonRound(centre.Lat, 7)),
    pythonFloatString(pythonRound(centre.Lng, 7)),
    pythonFloatString(pythonRound(pilot.Alt, 2)),
  ]
    .join("\n")
    .concat("\n");
}

export function roundedCandidate(position) {
  return roundPosition(position);
}
