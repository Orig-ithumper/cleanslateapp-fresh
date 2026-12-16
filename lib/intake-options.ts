/**
 * Wording, option lists, and limits copied from the owner's Squarespace
 * intake form. Service fees stay in catalog.ts.
 */

export const STEP_LABELS = [
  "Client Info",
  "Case Info",
  "Your Request",
  "Documents",
  "Who Mails",
  "Referral",
  "Terms & Sign",
] as const;

export const STEP_HEADINGS = [
  "Client Information",
  "Case Information",
  "What You Are Asking",
  "Document Uploads",
  "Who Will Mail the Papers",
  "How Did You Find Us?",
  "Terms & Signature",
] as const;

/** Short labels under the progress dots. Hidden on small screens. */
export const STEP_LABEL_LINES = [
  ["Client", "Info"],
  ["Case", "Info"],
  ["Your", "Request"],
  ["Documents"],
  ["Who", "Mails"],
  ["Referral"],
  ["Terms", "& Sign"],
] as const;

export const LAST_INTAKE_STEP = STEP_LABELS.length - 1;

export const CA_COUNTIES = [
  "Alameda",
  "Alpine",
  "Amador",
  "Butte",
  "Calaveras",
  "Colusa",
  "Contra Costa",
  "Del Norte",
  "El Dorado",
  "Fresno",
  "Glenn",
  "Humboldt",
  "Imperial",
  "Inyo",
  "Kern",
  "Kings",
  "Lake",
  "Lassen",
  "Los Angeles",
  "Madera",
  "Marin",
  "Mariposa",
  "Mendocino",
  "Merced",
  "Modoc",
  "Mono",
  "Monterey",
  "Napa",
  "Nevada",
  "Orange",
  "Placer",
  "Plumas",
  "Riverside",
  "Sacramento",
  "San Benito",
  "San Bernardino",
  "San Diego",
  "San Francisco",
  "San Joaquin",
  "San Luis Obispo",
  "San Mateo",
  "Santa Barbara",
  "Santa Clara",
  "Santa Cruz",
  "Shasta",
  "Sierra",
  "Siskiyou",
  "Solano",
  "Sonoma",
  "Stanislaus",
  "Sutter",
  "Tehama",
  "Trinity",
  "Tulare",
  "Tuolumne",
  "Ventura",
  "Yolo",
  "Yuba",
] as const;

export type CaCounty = (typeof CA_COUNTIES)[number];

const COUNTY_SET = new Set<string>(CA_COUNTIES);

export function isCaCounty(value: string): value is CaCounty {
  return COUNTY_SET.has(value);
}

export const RECORD_TYPES = [
  "Misdemeanor",
  "Felony",
  "Infraction",
  "Arrest Only",
  "Juvenile",
  "Other",
] as const;

export type RecordType = (typeof RECORD_TYPES)[number];

const RECORD_SET = new Set<string>(RECORD_TYPES);

export function isRecordType(value: string): value is RecordType {
  return RECORD_SET.has(value);
}

export const REFERRAL_SOURCES = [
  "Google",
  "TikTok",
  "Instagram",
  "Friend/Family",
  "Professional Referral",
  "Other",
] as const;

export type ReferralSource = (typeof REFERRAL_SOURCES)[number];

const REFERRAL_SET = new Set<string>(REFERRAL_SOURCES);

export function isReferralSource(value: string): value is ReferralSource {
  return REFERRAL_SET.has(value);
}

export const INCIDENT_YEAR_START = 1970;

export const DESCRIPTION_MAX = 5000;

export const MAX_ADDITIONAL_CASES = 10;

export const TERMS_TEXT =
  "I confirm that the information I am submitting is accurate to the best of my knowledge. I understand that My-Clean-Slate is not a law firm and does not provide legal advice. I consent to My-Clean-Slate reviewing my information for eligibility and contacting me regarding my case. I understand that eligibility is determined by the court and no outcome is guaranteed.";

export const YES_NO_QUESTIONS = [
  { key: "probationCompleted", label: "Have you completed probation?" },
  { key: "outstandingFines", label: "Do you have outstanding fines or restitution?" },
  {
    key: "currentlyOnProbation",
    label: "Are you currently on probation or parole?",
  },
  { key: "multipleCases", label: "Do you have multiple cases?" },
] as const;

export type YesNoKey = (typeof YES_NO_QUESTIONS)[number]["key"];

export function incidentYears(now = new Date()): number[] {
  const year = now.getFullYear();
  const years: number[] = [];
  for (let value = year; value >= INCIDENT_YEAR_START; value -= 1) {
    years.push(value);
  }
  return years;
}
