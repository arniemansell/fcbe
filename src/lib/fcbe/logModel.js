const POSITION_TYPES = ["POS", "XKF1", "GPS"];
const REQUIRED_POSITION_FIELDS = ["Lat", "Lng", "Alt", "TimeUS"];

function arrayLength(columns) {
  return columns?.TimeUS?.length ?? 0;
}

export function normalizeMessage(messageList) {
  const columns = { ...messageList };
  delete columns.dataType;

  if (columns.time_boot_ms && !columns.TimeUS) {
    const timeUs = new Float64Array(columns.time_boot_ms.length);
    for (let i = 0; i < timeUs.length; i += 1) {
      timeUs[i] = Math.round(columns.time_boot_ms[i] * 1000);
    }
    columns.TimeUS = timeUs;
    delete columns.time_boot_ms;
  }

  return columns;
}

export function hasBlackBoxLoggerParameter(messages) {
  const parameterNames = messages?.PARM?.Name;
  return (
    Array.isArray(parameterNames) &&
    parameterNames.some((name) => String(name).trim() === "ARMING_BBOX_SPD")
  );
}

function mergeInstances(messages, baseName) {
  const instances = Object.entries(messages)
    .filter(([name]) => name.startsWith(`${baseName}[`) && name.endsWith("]"))
    .map(([name, columns]) => ({ name, columns }));

  if (instances.length === 0) return;

  const rows = [];
  for (const { name, columns } of instances) {
    for (let index = 0; index < arrayLength(columns); index += 1) {
      rows.push({ name, index, timeUs: columns.TimeUS[index] });
    }
  }
  rows.sort((a, b) => a.timeUs - b.timeUs);

  const fieldNames = Object.keys(instances[0].columns);
  const merged = {};
  for (const field of fieldNames) {
    const source = instances[0].columns[field];
    if (!ArrayBuffer.isView(source)) continue;
    const values = new source.constructor(rows.length);
    rows.forEach((row, index) => {
      values[index] = messages[row.name][field][row.index];
    });
    merged[field] = values;
  }

  messages[baseName] = merged;
  instances.forEach(({ name }) => delete messages[name]);
}

export function createLog(messages, filename) {
  const normalized = {};
  for (const [name, messageList] of Object.entries(messages)) {
    normalized[name] = normalizeMessage(messageList);
  }
  for (const type of [
    "GPS",
    "XKF1",
    "POS",
    "RCIN",
    "GPA",
    "ATT",
    "MAG",
    "ACC",
    "IMU",
  ]) {
    mergeInstances(normalized, type);
  }

  let positionMessage = null;
  for (const type of POSITION_TYPES) {
    const candidate = normalized[type];
    if (
      candidate &&
      REQUIRED_POSITION_FIELDS.every((field) => candidate[field]) &&
      candidate.TimeUS.length > 0
    ) {
      positionMessage = type;
      break;
    }
  }

  if (!positionMessage) {
    return {
      valid: false,
      filename,
      messages: normalized,
      error: "BIN file does not contain POS, XKF1 or GPS position messages.",
    };
  }

  const positions = normalized[positionMessage];
  if (positions.TimeUS[positions.TimeUS.length - 1] < 10_000_000) {
    return {
      valid: false,
      filename,
      messages: normalized,
      positionMessage,
      error: "BIN file does not contain enough position messages.",
    };
  }

  const originIndex = nearestIndex(
    positions.TimeUS,
    positions.TimeUS[0] + 2_500_000,
  );
  const origin = positionAtIndex(positions, originIndex);

  return {
    valid: true,
    filename,
    messages: normalized,
    positionMessage,
    positions,
    origin,
    timeRangeUs: [
      Number(positions.TimeUS[0]),
      Number(positions.TimeUS[positions.TimeUS.length - 1]),
    ],
  };
}

export function nearestIndex(times, targetUs) {
  if (!times || times.length === 0) return null;
  let bestIndex = 0;
  let bestDistance = Math.abs(times[0] - targetUs);
  for (let i = 1; i < times.length; i += 1) {
    const distance = Math.abs(times[i] - targetUs);
    if (distance < bestDistance) {
      bestIndex = i;
      bestDistance = distance;
    }
  }
  return bestIndex;
}

export function positionAtIndex(columns, index) {
  if (index === null || index < 0 || index >= columns.TimeUS.length) return null;
  return {
    Lat: columns.Lat[index],
    Lng: columns.Lng[index],
    Alt: columns.Alt[index],
    TimeUS: Number(columns.TimeUS[index]),
    index,
  };
}

export function positionAtTime(log, timeUs) {
  if (!log?.valid) return null;
  const index = nearestIndex(log.positions.TimeUS, timeUs);
  return positionAtIndex(log.positions, index);
}

export function messageTimeRange(message) {
  if (!message?.TimeUS || message.TimeUS.length === 0) return null;
  return [
    Number(message.TimeUS[0]),
    Number(message.TimeUS[message.TimeUS.length - 1]),
  ];
}
