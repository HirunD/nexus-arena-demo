// Fallback venue setup. The live values are edited by the owner on /owner
// and stored in Firestore (see src/hooks/useVenueConfig.js):
//   settings/venueRates - DEFAULT_RATES fields
//   settings/stations   - { list: [station] }, each station may override
//                         any STATION_RATE_KEYS price for itself
//   settings/offers     - { list: [offer] } (see src/config/offers.js)
// Everything here is only used before those docs load or if a field is
// missing, so nothing is ever priced at 0.
//
// A solo booking still occupies the whole station, so nobody else can book
// its remaining slots. The half-hour tier is a flat rate, not half of the
// hourly rate (it's a premium for short sessions).
export const DEFAULT_RATES = {
  hourlySolo: 350,
  hourlyDouble: 500,
  halfHourSolo: 200,
  halfHourDouble: 300,
  // Flat, station-agnostic rates (not scaled by number of people).
  singleRace: 100,
  quickCash1: 100,
  quickCash2: 150,
  // Birthday / event estimate shown on the home page calculator.
  eventPerHour: 2000,
  // Membership: % off every station booking, plus the signup fee and length.
  memberDiscount: 50,
  membershipFee: 1000,
  membershipDays: 30,
};

// Rates that may be 0 (e.g. the owner switches the member discount off).
export const ZERO_OK_RATES = ["memberDiscount"];

// The per-station prices a station can override.
export const STATION_RATE_KEYS = ["hourlySolo", "hourlyDouble", "halfHourSolo", "halfHourDouble"];

export const DEFAULT_STATIONS = [
  { name: "Simulator", capacity: 1, active: true, rates: {} },
  { name: "PS5", capacity: 2, active: true, rates: {} },
  { name: "PS4 #1", capacity: 2, active: true, rates: {} },
  { name: "PS4 #2", capacity: 2, active: true, rates: {} },
];

export const MAX_CAPACITY = 2;

// Venue rates with the station's own overrides on top. Blank / 0 overrides
// fall back to the venue-wide rate.
export const effectiveRates = (station, rates = DEFAULT_RATES) => {
  const out = { ...rates };
  STATION_RATE_KEYS.forEach((k) => {
    const v = Number(station?.rates?.[k]);
    if (v > 0) out[k] = v;
  });
  return out;
};

// Flat hourly rate, picked by party size (not multiplied further by number
// of people). Pass effectiveRates(station, rates) for station prices.
export const getStationRate = (partySize, rates = DEFAULT_RATES) =>
  partySize >= 2 ? rates.hourlyDouble : rates.hourlySolo;

// Total price for a given duration: the half-hour tier is a flat rate, every
// other duration scales linearly off the hourly rate.
export const getStationPrice = (partySize, hours, rates = DEFAULT_RATES) => {
  if (hours === 0.5) {
    return partySize >= 2 ? rates.halfHourDouble : rates.halfHourSolo;
  }
  return getStationRate(partySize, rates) * hours;
};

export const formatHours = (h) => (h === 0.5 ? "30m" : `${h}h`);
