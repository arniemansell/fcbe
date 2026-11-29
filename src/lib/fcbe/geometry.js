import GeographicLib from "geographiclib-geodesic";

const wgs84 = GeographicLib.Geodesic.WGS84;

export function geodesicDistanceMetres(a, b) {
  return wgs84.Inverse(a.Lat, a.Lng, b.Lat, b.Lng).s12;
}

export function distance2dMetres(a, b) {
  return geodesicDistanceMetres(a, b);
}

export function pythonRound(value, digits = 0) {
  if (!Number.isFinite(value) || digits < 0 || digits > 15) {
    return value;
  }

  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(value), false);
  const bits = view.getBigUint64(0, false);
  const exponentBits = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & ((1n << 52n) - 1n);
  const mantissa = exponentBits === 0 ? fraction : (1n << 52n) | fraction;
  const binaryExponent = (exponentBits === 0 ? -1022 : exponentBits - 1023) - 52;
  const numerator = mantissa * 5n ** BigInt(digits);
  const shift = binaryExponent + digits;

  let rounded;
  if (shift >= 0) {
    rounded = numerator << BigInt(shift);
  } else {
    const divisor = 1n << BigInt(-shift);
    const quotient = numerator / divisor;
    const remainder = numerator % divisor;
    const doubledRemainder = remainder * 2n;
    rounded =
      doubledRemainder < divisor
        ? quotient
        : doubledRemainder > divisor || quotient % 2n === 1n
          ? quotient + 1n
          : quotient;
  }

  const result = Number(rounded) / 10 ** digits;
  return value < 0 || Object.is(value, -0) ? -result : result;
}

export function pythonFloatString(value) {
  if (Object.is(value, -0)) return "-0.0";
  if (!Number.isFinite(value)) return String(value);

  const magnitude = Math.abs(value);
  if (magnitude !== 0 && (magnitude < 1e-4 || magnitude >= 1e16)) {
    const [significand, exponent] = Math.abs(value).toExponential().split("e");
    const exponentValue = Number(exponent);
    const exponentSign = exponentValue < 0 ? "-" : "+";
    return `${value < 0 ? "-" : ""}${significand}e${exponentSign}${String(
      Math.abs(exponentValue),
    ).padStart(2, "0")}`;
  }

  if (Number.isInteger(value)) return `${value}.0`;
  return String(value);
}

export function roundPosition(position, coordinateDigits = 7) {
  return {
    Lat: pythonRound(position.Lat, coordinateDigits),
    Lng: pythonRound(position.Lng, coordinateDigits),
    Alt: pythonRound(position.Alt, 2),
    TimeUS: position.TimeUS,
    index: position.index,
  };
}
