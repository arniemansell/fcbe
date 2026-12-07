export const STATIC_POSITION_CONSTANTS = Object.freeze({
  windowUs: 5_000_000,
  movementToleranceMetres: 1.0,
  hysteresis: 3,
  takeoffSpeedThresholdMetresPerSecond: 12,
  takeoffSpeedDurationUs: 8_000_000,
});

export const DEFAULT_CONFIG = {
  extraction_mode: "stationary",
  open_file: {
    message_types: ["XKF1", "POS", "ATT", "GPS", "GPA", "MAG", "RCIN", "IMU"],
  },
  find_rc_switch_times: {
    rc_switch_channel: 6,
  },
};

const STORAGE_KEY = "fcbe.config.v1";

export function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    const config = {
      ...DEFAULT_CONFIG,
      ...saved,
      extraction_mode:
        saved?.extraction_mode === "stationary" ||
        saved?.extraction_mode === "rc_switch"
          ? saved.extraction_mode
          : saved?.find_rc_switch_times?.rc_switch_channel === 0
            ? "stationary"
            : DEFAULT_CONFIG.extraction_mode,
      open_file: {
        ...DEFAULT_CONFIG.open_file,
        ...saved?.open_file,
        message_types: [
          ...new Set([
            ...(Array.isArray(saved?.open_file?.message_types)
              ? saved.open_file.message_types
              : []),
            ...DEFAULT_CONFIG.open_file.message_types,
          ]),
        ],
      },
      find_rc_switch_times: {
        ...DEFAULT_CONFIG.find_rc_switch_times,
        ...saved?.find_rc_switch_times,
      },
    };
    delete config.find_static_position_times;
    return config;
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(config) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}
