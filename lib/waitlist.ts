/**
 * Texas and Michigan are coming soon. This module is the waitlist only.
 * Full intake, screening, payment, and filing stay California-only.
 */

import { usPhoneDigits } from "./intake-validation.ts";

export const WAITLIST_STATES = ["Texas", "Michigan"] as const;

export type WaitlistState = (typeof WAITLIST_STATES)[number];

export const WAITLIST_NOTE_MAX = 500;

export const TEXAS_COUNTIES = [
  "Anderson",
  "Andrews",
  "Angelina",
  "Aransas",
  "Archer",
  "Armstrong",
  "Atascosa",
  "Austin",
  "Bailey",
  "Bandera",
  "Bastrop",
  "Baylor",
  "Bee",
  "Bell",
  "Bexar",
  "Blanco",
  "Borden",
  "Bosque",
  "Bowie",
  "Brazoria",
  "Brazos",
  "Brewster",
  "Briscoe",
  "Brooks",
  "Brown",
  "Burleson",
  "Burnet",
  "Caldwell",
  "Calhoun",
  "Callahan",
  "Cameron",
  "Camp",
  "Carson",
  "Cass",
  "Castro",
  "Chambers",
  "Cherokee",
  "Childress",
  "Clay",
  "Cochran",
  "Coke",
  "Coleman",
  "Collin",
  "Collingsworth",
  "Colorado",
  "Comal",
  "Comanche",
  "Concho",
  "Cooke",
  "Coryell",
  "Cottle",
  "Crane",
  "Crockett",
  "Crosby",
  "Culberson",
  "Dallam",
  "Dallas",
  "Dawson",
  "Deaf Smith",
  "Delta",
  "Denton",
  "DeWitt",
  "Dickens",
  "Dimmit",
  "Donley",
  "Duval",
  "Eastland",
  "Ector",
  "Edwards",
  "Ellis",
  "El Paso",
  "Erath",
  "Falls",
  "Fannin",
  "Fayette",
  "Fisher",
  "Floyd",
  "Foard",
  "Fort Bend",
  "Franklin",
  "Freestone",
  "Frio",
  "Gaines",
  "Galveston",
  "Garza",
  "Gillespie",
  "Glasscock",
  "Goliad",
  "Gonzales",
  "Gray",
  "Grayson",
  "Gregg",
  "Grimes",
  "Guadalupe",
  "Hale",
  "Hall",
  "Hamilton",
  "Hansford",
  "Hardeman",
  "Hardin",
  "Harris",
  "Harrison",
  "Hartley",
  "Haskell",
  "Hays",
  "Hemphill",
  "Henderson",
  "Hidalgo",
  "Hill",
  "Hockley",
  "Hood",
  "Hopkins",
  "Houston",
  "Howard",
  "Hudspeth",
  "Hunt",
  "Hutchinson",
  "Irion",
  "Jack",
  "Jackson",
  "Jasper",
  "Jeff Davis",
  "Jefferson",
  "Jim Hogg",
  "Jim Wells",
  "Johnson",
  "Jones",
  "Karnes",
  "Kaufman",
  "Kendall",
  "Kenedy",
  "Kent",
  "Kerr",
  "Kimble",
  "King",
  "Kinney",
  "Kleberg",
  "Knox",
  "Lamar",
  "Lamb",
  "Lampasas",
  "La Salle",
  "Lavaca",
  "Lee",
  "Leon",
  "Liberty",
  "Limestone",
  "Lipscomb",
  "Live Oak",
  "Llano",
  "Loving",
  "Lubbock",
  "Lynn",
  "McCulloch",
  "McLennan",
  "McMullen",
  "Madison",
  "Marion",
  "Martin",
  "Mason",
  "Matagorda",
  "Maverick",
  "Medina",
  "Menard",
  "Midland",
  "Milam",
  "Mills",
  "Mitchell",
  "Montague",
  "Montgomery",
  "Moore",
  "Morris",
  "Motley",
  "Nacogdoches",
  "Navarro",
  "Newton",
  "Nolan",
  "Nueces",
  "Ochiltree",
  "Oldham",
  "Orange",
  "Palo Pinto",
  "Panola",
  "Parker",
  "Parmer",
  "Pecos",
  "Polk",
  "Potter",
  "Presidio",
  "Rains",
  "Randall",
  "Reagan",
  "Real",
  "Red River",
  "Reeves",
  "Refugio",
  "Roberts",
  "Robertson",
  "Rockwall",
  "Runnels",
  "Rusk",
  "Sabine",
  "San Augustine",
  "San Jacinto",
  "San Patricio",
  "San Saba",
  "Schleicher",
  "Scurry",
  "Shackelford",
  "Shelby",
  "Sherman",
  "Smith",
  "Somervell",
  "Starr",
  "Stephens",
  "Sterling",
  "Stonewall",
  "Sutton",
  "Swisher",
  "Tarrant",
  "Taylor",
  "Terrell",
  "Terry",
  "Throckmorton",
  "Titus",
  "Tom Green",
  "Travis",
  "Trinity",
  "Tyler",
  "Upshur",
  "Upton",
  "Uvalde",
  "Val Verde",
  "Van Zandt",
  "Victoria",
  "Walker",
  "Waller",
  "Ward",
  "Washington",
  "Webb",
  "Wharton",
  "Wheeler",
  "Wichita",
  "Wilbarger",
  "Willacy",
  "Williamson",
  "Wilson",
  "Winkler",
  "Wise",
  "Wood",
  "Yoakum",
  "Young",
  "Zapata",
  "Zavala",
] as const;

export const MICHIGAN_COUNTIES = [
  "Alcona",
  "Alger",
  "Allegan",
  "Alpena",
  "Antrim",
  "Arenac",
  "Baraga",
  "Barry",
  "Bay",
  "Benzie",
  "Berrien",
  "Branch",
  "Calhoun",
  "Cass",
  "Charlevoix",
  "Cheboygan",
  "Chippewa",
  "Clare",
  "Clinton",
  "Crawford",
  "Delta",
  "Dickinson",
  "Eaton",
  "Emmet",
  "Genesee",
  "Gladwin",
  "Gogebic",
  "Grand Traverse",
  "Gratiot",
  "Hillsdale",
  "Houghton",
  "Huron",
  "Ingham",
  "Ionia",
  "Iosco",
  "Iron",
  "Isabella",
  "Jackson",
  "Kalamazoo",
  "Kalkaska",
  "Kent",
  "Keweenaw",
  "Lake",
  "Lapeer",
  "Leelanau",
  "Lenawee",
  "Livingston",
  "Luce",
  "Mackinac",
  "Macomb",
  "Manistee",
  "Marquette",
  "Mason",
  "Mecosta",
  "Menominee",
  "Midland",
  "Missaukee",
  "Monroe",
  "Montcalm",
  "Montmorency",
  "Muskegon",
  "Newaygo",
  "Oakland",
  "Oceana",
  "Ogemaw",
  "Ontonagon",
  "Osceola",
  "Oscoda",
  "Otsego",
  "Ottawa",
  "Presque Isle",
  "Roscommon",
  "Saginaw",
  "St. Clair",
  "St. Joseph",
  "Sanilac",
  "Schoolcraft",
  "Shiawassee",
  "Tuscola",
  "Van Buren",
  "Washtenaw",
  "Wayne",
  "Wexford",
] as const;

const TEXAS_COUNTY_SET = new Set<string>(TEXAS_COUNTIES);
const MICHIGAN_COUNTY_SET = new Set<string>(MICHIGAN_COUNTIES);
const WAITLIST_STATE_SET = new Set<string>(WAITLIST_STATES);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type WaitlistFieldErrors = Partial<Record<string, string>>;

export type ValidWaitlistSignup = {
  state: WaitlistState;
  fullName: string;
  email: string;
  phone: string;
  county: string;
  note: string;
  adult: true;
};

export function isWaitlistState(value: string): value is WaitlistState {
  return WAITLIST_STATE_SET.has(value);
}

export function countiesForWaitlistState(state: WaitlistState): readonly string[] {
  return state === "Texas" ? TEXAS_COUNTIES : MICHIGAN_COUNTIES;
}

export function isWaitlistCounty(state: WaitlistState, county: string): boolean {
  return state === "Texas" ? TEXAS_COUNTY_SET.has(county) : MICHIGAN_COUNTY_SET.has(county);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function hasDisallowedControls(value: string, allowNewlines: boolean): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 127) return true;
    if (code < 32) {
      if (allowNewlines && (code === 9 || code === 10 || code === 13)) continue;
      return true;
    }
  }
  return false;
}

export function validateWaitlistSignup(
  input: unknown
): { ok: true; value: ValidWaitlistSignup } | { ok: false; errors: WaitlistFieldErrors } {
  const record = asRecord(input);
  const errors: WaitlistFieldErrors = {};
  if (!record) {
    return { ok: false, errors: { form: "The waitlist form could not be read." } };
  }

  const state = text(record.state);
  if (!state) {
    errors.state = "Select Texas or Michigan.";
  } else if (!isWaitlistState(state)) {
    errors.state = "The waitlist is only for Texas and Michigan.";
  }

  const fullName = text(record.fullName);
  if (!fullName) {
    errors.fullName = "Enter your name.";
  } else if (fullName.length < 2 || fullName.length > 120 || hasDisallowedControls(fullName, false)) {
    errors.fullName = "Enter your name.";
  }

  const email = text(record.email);
  if (!EMAIL.test(email) || email.length > 254) {
    errors.email = "Enter a valid email address.";
  }

  const phoneRaw = text(record.phone);
  let phone = "";
  if (phoneRaw) {
    const digits = usPhoneDigits(phoneRaw);
    if (!digits || !/^[\d\s()+.-]+$/.test(phoneRaw) || hasDisallowedControls(phoneRaw, false)) {
      errors.phone = "Enter a valid 10-digit phone number, or leave this blank.";
    } else {
      phone = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
  }

  const county = text(record.county);
  if (!county) {
    errors.county = "Select a county.";
  } else if (isWaitlistState(state) && !isWaitlistCounty(state, county)) {
    errors.county = `Select a ${state} county.`;
  } else if (!isWaitlistState(state)) {
    errors.county = "Select a county.";
  }

  const note = text(record.note);
  if (note.length > WAITLIST_NOTE_MAX || hasDisallowedControls(note, true)) {
    errors.note = `Keep this note to ${WAITLIST_NOTE_MAX} characters.`;
  } else if (/\b\d{3}-?\d{2}-?\d{4}\b/.test(note) || /\b\d{9}\b/.test(note)) {
    errors.note = "Please remove any Social Security number from this note.";
  }

  if (record.adult !== true) {
    errors.adult = "Confirm that you are 18 or older.";
  }

  if (Object.keys(errors).length > 0 || !isWaitlistState(state)) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      state,
      fullName,
      email,
      phone,
      county,
      note,
      adult: true,
    },
  };
}
