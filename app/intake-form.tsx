"use client";

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { upload, uploadPresigned } from "@vercel/blob/client";
import LegalDisclosure from "./components/legal-disclosure";
import SignaturePad from "./components/SignaturePad";
import WaitlistForm from "./components/waitlist-form";
import { isWaitlistState } from "../lib/waitlist";
import {
  CALIFORNIA,
  CONTACT_METHODS,
  FLAG_KEYS,
  FLAG_LABELS,
  SERVICES,
  VETERAN_REFUND_NOTE,
  type FlagKey,
} from "../lib/catalog";
import {
  CasePacketFields,
  MailingFields,
  OffenseEditor,
  RequestFields,
  ServerFields,
  emptyOffense,
  emptyPacket,
  packetFromUnknown,
  packetPayload,
  type OffenseDraft,
  type PacketFormState,
} from "./components/packet-fields";
import {
  caseNumberWarning,
  formatSsnInput,
  sanDiegoRequiresFullSsn,
  serviceDateWarning,
} from "../lib/intake-validation";
import {
  CA_COUNTIES,
  DESCRIPTION_MAX,
  LAST_INTAKE_STEP,
  MAX_ADDITIONAL_CASES,
  RECORD_TYPES,
  REFERRAL_SOURCES,
  STEP_HEADINGS,
  STEP_LABEL_LINES,
  STEP_LABELS,
  TERMS_TEXT,
  YES_NO_QUESTIONS,
  incidentYears,
  type YesNoKey,
} from "../lib/intake-options";
import {
  FORM_RESUME_KEY,
  clearIntakeBrowserState,
  clearPersistedIntakeDraft,
  getBrowserDraftStorages,
  loadPersistedIntakeDraft,
  packBrowserDraft,
  recallCheckoutSecrets,
  savePersistedIntakeDraft,
} from "../lib/intake-browser-store";
import {
  STEP_FIELD_KEYS,
  errorsForStep,
  fieldErrorsFromResponse,
  firstStepWithErrors,
  validateIntake,
  type FieldErrors,
  type YesNo,
} from "../lib/intake-validation";
import {
  MAX_COURT_DOCS,
  clientUploadError,
  contentTypeForExtension,
  extensionOf,
  isStoredIntakePath,
  safeUploadBasename,
  uploadUrlIsPublic,
  type UploadKind,
} from "../lib/uploads";
import {
  reliefAnswerConflicts,
  type ReliefAnswerConflict,
  type ReliefConflictFix,
} from "../lib/relief-conflict";

const controlClass =
  "w-full min-w-0 rounded-md border border-gray-300 px-3 py-2 text-base";

type StoredFile = { pathname: string; name: string };

type DraftCase = {
  id: string;
  caseNumber: string;
  county: string;
  year: string;
  recordType: string;
  convictionDate: string;
  courtBranch: string;
  reduceToMisdemeanor: YesNo;
  reduceToInfraction: YesNo;
  offenses: OffenseDraft[];
};

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function formatPhoneInput(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length >= 11 && digits.startsWith("1")) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  if (digits.length <= 3) return digits ? `(${digits}` : "";
  if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function casesForValidation(cases: DraftCase[]) {
  return cases.map((item) => ({
    caseNumber: item.caseNumber,
    county: item.county,
    countyOfConviction: item.county,
    year: item.year,
    recordType: item.recordType,
    convictionDate: item.convictionDate,
    courtBranch: item.courtBranch,
    reduceToMisdemeanor: item.reduceToMisdemeanor,
    reduceToInfraction: item.reduceToInfraction,
    offenses: item.offenses.map(({ code, section, offenseType, description }) => ({
      code,
      section,
      offenseType,
      description,
    })),
  }));
}

function emptyCase(): DraftCase {
  return {
    id: newId(),
    caseNumber: "",
    county: "",
    year: "",
    recordType: "",
    convictionDate: "",
    courtBranch: "",
    reduceToMisdemeanor: "",
    reduceToInfraction: "",
    offenses: [emptyOffense()],
  };
}

type DraftSnapshot = {
  step: number;
  serviceType: string;
  selectedState: string;
  fullName: string;
  phone: string;
  email: string;
  contactMethod: string;
  dob: string;
  ssn4: string;
  recordType: string;
  caseNumber: string;
  countyResidence: string;
  countyFiling: string;
  countyConviction: string;
  year: string;
  caseDescription: string;
  probationCompleted: YesNo;
  outstandingFines: YesNo;
  currentlyOnProbation: YesNo;
  multipleCases: YesNo;
  additionalCases: DraftCase[];
  packet: PacketFormState;
  courtDocs: StoredFile[];
  governmentId: StoredFile | null;
  veteran: YesNo;
  dd214: StoredFile | null;
  referralSource: string;
  agreedToTerms: boolean;
  acknowledged: boolean;
  signature: string | null;
  flags: Record<FlagKey, boolean>;
  submissionId: string | null;
};

function asYesNo(value: unknown): YesNo {
  return value === "yes" || value === "no" ? value : "";
}

function asText(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function readDraft(): DraftSnapshot | null {
  try {
    const stored = loadPersistedIntakeDraft(getBrowserDraftStorages());
    if (!stored) return null;
    const data = stored.data as Partial<DraftSnapshot>;
    const step =
      typeof data.step === "number" && data.step >= 0 && data.step <= LAST_INTAKE_STEP
        ? Math.floor(data.step)
        : 0;
    const cases = Array.isArray(data.additionalCases)
      ? data.additionalCases.slice(0, 10).flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const row = item as Partial<DraftCase> & { countyOfConviction?: unknown; offenses?: unknown };
          const offenses = packetFromUnknown({ offenses: row.offenses }).offenses;
          return [
            {
              id: typeof row.id === "string" && row.id ? row.id : newId(),
              caseNumber: asText(row.caseNumber, 80),
              county: asText(row.countyOfConviction ?? row.county, 80),
              year: asText(row.year, 4),
              recordType: asText(row.recordType, 40),
              convictionDate: asText(row.convictionDate, 10),
              courtBranch: asText(row.courtBranch, 80),
              reduceToMisdemeanor: asYesNo(row.reduceToMisdemeanor),
              reduceToInfraction: asYesNo(row.reduceToInfraction),
              offenses,
            },
          ];
        })
      : [];
    const files = Array.isArray(data.courtDocs)
      ? data.courtDocs.slice(0, 10).flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const file = item as Partial<StoredFile>;
          if (typeof file.pathname !== "string" || typeof file.name !== "string") return [];
          return [{ pathname: file.pathname.slice(0, 300), name: file.name.slice(0, 180) }];
        })
      : [];
    const idFile = readStoredFile(data.governmentId);
    const dd214File = readStoredFile(data.dd214);
    const flags = {} as Record<FlagKey, boolean>;
    for (const key of FLAG_KEYS) {
      flags[key] = Boolean(data.flags && data.flags[key]);
    }
    const submission =
      typeof data.submissionId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        data.submissionId
      )
        ? data.submissionId
        : null;
    return {
      step,
      serviceType: asText(data.serviceType, 80),
      selectedState: asText(data.selectedState, 40),
      fullName: asText(data.fullName, 120),
      phone: asText(data.phone, 20),
      email: asText(data.email, 254),
      contactMethod: asText(data.contactMethod, 20),
      dob: asText(data.dob, 10),
      ssn4: "",
      recordType: asText(data.recordType, 40),
      caseNumber: asText(data.caseNumber, 80),
      countyResidence: asText(data.countyResidence, 80),
      countyFiling: asText(data.countyFiling, 80),
      countyConviction: asText(data.countyConviction, 80),
      year: asText(data.year, 4),
      caseDescription: asText(data.caseDescription, 5000),
      probationCompleted: asYesNo(data.probationCompleted),
      outstandingFines: asYesNo(data.outstandingFines),
      currentlyOnProbation: asYesNo(data.currentlyOnProbation),
      multipleCases: asYesNo(data.multipleCases),
      additionalCases: cases,
      packet: packetFromUnknown(data.packet ?? data),
      courtDocs: files,
      governmentId: idFile,
      veteran: asYesNo(data.veteran),
      dd214: dd214File,
      referralSource: asText(data.referralSource, 40),
      agreedToTerms: data.agreedToTerms === true,
      acknowledged: data.acknowledged === true,
      signature: null,
      flags,
      submissionId: submission,
    };
  } catch {
    return null;
  }
}

function readStoredFile(value: unknown): StoredFile | null {
  if (!value || typeof value !== "object") return null;
  const file = value as Partial<StoredFile>;
  if (typeof file.pathname !== "string" || typeof file.name !== "string") return null;
  return { pathname: file.pathname.slice(0, 300), name: file.name.slice(0, 180) };
}

function valueHasProgress(value: unknown, key = ""): boolean {
  if (value == null) return false;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;
  if (typeof value === "string") {
    if ((key === "mailingState" || key === "serverState") && value === "CA") return false;
    return value.trim() !== "";
  }
  if (Array.isArray(value)) return value.some((item) => valueHasProgress(item));
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).some(([nestedKey, nested]) => {
      if (nestedKey === "id") return false;
      return valueHasProgress(nested, nestedKey);
    });
  }
  return false;
}

function draftHasProgress(snapshot: Omit<DraftSnapshot, "ssn4" | "signature"> | DraftSnapshot): boolean {
  return valueHasProgress(snapshot);
}

function uploadFailureMessage(err: unknown): string {
  if (err instanceof Error) {
    if (
      err.message.startsWith("That file") ||
      err.message.startsWith("Use a PDF") ||
      err.message.startsWith("Each file") ||
      err.message.startsWith("Only one") ||
      err.message.includes("not stored privately")
    ) {
      return err.message;
    }
  }
  return "We couldn't upload that file. Use a PDF, JPG, PNG, or DOCX under 25 MB and try again.";
}

async function storePrivateFile(
  file: File,
  kind: UploadKind,
  submissionId: string,
  blobUploadMode: "presigned" | "token"
): Promise<StoredFile> {
  const problem = clientUploadError(file);
  if (problem) throw new Error(problem);
  const basename = safeUploadBasename(file.name);
  const contentType = contentTypeForExtension(extensionOf(basename));
  if (!contentType) throw new Error("Use a PDF, JPG, PNG, or DOCX file.");
  const pathname = `intake-uploads/${submissionId}/${kind}/${basename}`;
  const send = blobUploadMode === "presigned" ? uploadPresigned : upload;
  const blob = await send(pathname, file, {
    access: "private",
    handleUploadUrl: "/api/upload",
    contentType,
    clientPayload: JSON.stringify({ submissionId, kind }),
    multipart: file.size >= 5 * 1024 * 1024,
  });
  if (uploadUrlIsPublic(blob.url) || !isStoredIntakePath(blob.pathname, submissionId, kind)) {
    const removed = await discardStoredFile(blob.pathname);
    if (!removed) {
      throw new Error(
        "That file was not stored privately, and we couldn't remove it. Please contact support."
      );
    }
    throw new Error("That file was not stored privately. Please try again.");
  }
  return { pathname: blob.pathname, name: file.name };
}

async function discardStoredFile(pathname: string): Promise<boolean> {
  try {
    const response = await fetch("/api/upload/remove", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pathname }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-red-600">
      {message}
    </p>
  );
}

function syncStateQuery(state: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (isWaitlistState(state)) url.searchParams.set("state", state);
  else url.searchParams.delete("state");
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) window.history.replaceState(null, "", next);
}

function StateChoice({
  selectedState,
  showRecord,
  error,
  inputBorder,
  onChange,
}: {
  selectedState: string;
  showRecord: boolean;
  error?: string;
  inputBorder: (key: string) => string;
  onChange: (value: string) => void;
}) {
  return (
    <div id="state">
      <label htmlFor="state-select" className="mb-1.5 block text-sm font-medium text-gray-800">
        Select your state *
      </label>
      <p id="state-help" className="mb-2 text-xs text-gray-600">
        California document preparation is open for all 58 counties. Texas and Michigan
        are coming soon.
      </p>
      <select
        id="state-select"
        value={selectedState}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby="state-help"
        className={inputBorder("state")}
      >
        <option value="">Choose a state...</option>
        <option value={CALIFORNIA.name}>{CALIFORNIA.name}</option>
        <option value="Texas">Texas (Coming soon)</option>
        <option value="Michigan">Michigan (Coming soon)</option>
      </select>
      <FieldError id="state-error" message={error} />
      {showRecord ? (
        <p className="mt-3 text-sm text-gray-600">
          Next you will add your case details and choose the kind of
          record relief you are seeking. Payment is requested only
          after we review eligibility.
        </p>
      ) : null}
    </div>
  );
}

function YesNoControl({
  label,
  value,
  onChange,
  error,
  errorId,
}: {
  label: string;
  value: YesNo;
  onChange: (next: YesNo) => void;
  error?: string;
  errorId: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="min-w-0 text-sm text-gray-800">{label}</span>
        <div
          className="flex shrink-0 gap-2"
          role="group"
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        >
          {(["yes", "no"] as const).map((option) => {
            const selected = value === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onClick={() => onChange(option)}
                className={
                  "min-w-[70px] rounded-lg border-2 px-4 py-2 text-sm font-medium " +
                  (selected
                    ? option === "yes"
                      ? "border-green-600 bg-green-50 text-green-700"
                      : "border-gray-400 bg-gray-50 text-gray-700"
                    : "border-gray-200 bg-white text-gray-700")
                }
              >
                {option === "yes" ? "Yes" : "No"}
              </button>
            );
          })}
        </div>
      </div>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

export default function DynamicIntakeForm({
  blobUploadMode = "token",
}: {
  blobUploadMode?: "presigned" | "token";
}) {
  const router = useRouter();
  const panelRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const submissionId = useRef<string | null>(null);
  const courtDocsRef = useRef<StoredFile[]>([]);
  const governmentIdRef = useRef<StoredFile | null>(null);
  const dd214Ref = useRef<StoredFile | null>(null);
  const uploadChain = useRef(Promise.resolve());

  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serviceType, setServiceType] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [contactMethod, setContactMethod] = useState("");
  const [dob, setDob] = useState("");
  const [ssn4, setSsn4] = useState("");
  const [ssnFull, setSsnFull] = useState("");
  const [recordType, setRecordType] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [countyResidence, setCountyResidence] = useState("");
  const [countyFiling, setCountyFiling] = useState("");
  const [countyConviction, setCountyConviction] = useState("");
  const [year, setYear] = useState("");
  const [caseDescription, setCaseDescription] = useState("");
  const [probationCompleted, setProbationCompleted] = useState<YesNo>("");
  const [outstandingFines, setOutstandingFines] = useState<YesNo>("");
  const [currentlyOnProbation, setCurrentlyOnProbation] = useState<YesNo>("");
  const [multipleCases, setMultipleCases] = useState<YesNo>("");
  const [additionalCases, setAdditionalCases] = useState<DraftCase[]>([]);
  const [packet, setPacket] = useState<PacketFormState>(emptyPacket);
  const [courtDocs, setCourtDocs] = useState<StoredFile[]>([]);
  const [governmentId, setGovernmentId] = useState<StoredFile | null>(null);
  const [veteran, setVeteran] = useState<YesNo>("");
  const [dd214, setDd214] = useState<StoredFile | null>(null);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [referralSource, setReferralSource] = useState("");
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [serverSignature, setServerSignature] = useState<string | null>(null);
  const [signDate, setSignDate] = useState("");
  const [flags, setFlags] = useState<Record<FlagKey, boolean>>({
    warrants: false,
    pending: false,
    priorExpungements: false,
    federal: false,
    sexOffense: false,
    violentOffense: false,
  });
  const [dragKind, setDragKind] = useState<UploadKind | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [reenterSensitive, setReenterSensitive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflictAcknowledged, setConflictAcknowledged] = useState(false);
  const [holdForConflict, setHoldForConflict] = useState(false);
  const persistDraftRef = useRef(true);
  const packedDraftRef = useRef<string | null>(null);

  const showRecord = selectedState === CALIFORNIA.name;
  const waitlistState = isWaitlistState(selectedState) ? selectedState : null;
  const percent = Math.round((step / LAST_INTAKE_STEP) * 100);
  const years = incidentYears();
  const needsFullSsn = sanDiegoRequiresFullSsn({
    countyFiling,
    countyConviction,
    additionalCases: multipleCases === "yes" ? additionalCases : [],
  });
  const reliefConflicts = reliefAnswerConflicts({
    recordType,
    serviceType,
    probationCompleted,
    currentlyOnProbation,
    reliefStatute: packet.reliefStatute,
    reliefBasis: packet.reliefBasis,
    additionalCases: multipleCases === "yes" ? additionalCases : [],
  });
  const conflictKey = reliefConflicts.map((item) => item.message).join("|");

  function rememberFullSsn(formatted: string) {
    setSsnFull(formatted);
    const digits = formatted.replace(/\D/g, "");
    if (digits.length === 9) setSsn4(digits.slice(-4));
  }

  function keepLast4AndDropFullNumber(filing: string, conviction: string, cases: DraftCase[]) {
    const stillNeeded = sanDiegoRequiresFullSsn({
      countyFiling: filing,
      countyConviction: conviction,
      additionalCases: cases,
    });
    if (stillNeeded) return;
    const digits = ssnFull.replace(/\D/g, "");
    if (digits.length >= 4) setSsn4(digits.slice(-4));
    if (ssnFull) setSsnFull("");
  }

  function startOver() {
    persistDraftRef.current = false;
    packedDraftRef.current = null;
    try {
      const storages = getBrowserDraftStorages();
      clearPersistedIntakeDraft(storages);
      clearIntakeBrowserState(storages.local, storages.session);
    } catch {
      /* the form still resets even if storage cannot be cleared */
    }
    submissionId.current = null;
    courtDocsRef.current = [];
    governmentIdRef.current = null;
    dd214Ref.current = null;
    setStep(0);
    setErrors({});
    setServiceType("");
    setSelectedState("");
    setFullName("");
    setPhone("");
    setEmail("");
    setContactMethod("");
    setDob("");
    setSsn4("");
    setSsnFull("");
    setRecordType("");
    setCaseNumber("");
    setCountyResidence("");
    setCountyFiling("");
    setCountyConviction("");
    setYear("");
    setCaseDescription("");
    setProbationCompleted("");
    setOutstandingFines("");
    setCurrentlyOnProbation("");
    setMultipleCases("");
    setAdditionalCases([]);
    setPacket(emptyPacket());
    setCourtDocs([]);
    setGovernmentId(null);
    setVeteran("");
    setDd214(null);
    setUploadError(null);
    setReferralSource("");
    setAgreedToTerms(false);
    setAcknowledged(false);
    setSignature(null);
    setServerSignature(null);
    setFlags({
      warrants: false,
      pending: false,
      priorExpungements: false,
      federal: false,
      sexOffense: false,
      violentOffense: false,
    });
    setDraftRestored(false);
    setReenterSensitive(false);
    setSubmitError(null);
    persistDraftRef.current = true;
  }

  useEffect(() => {
    setSignDate(
      new Date().toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    );
    const stored = readDraft();
    const restoreDraft = stored && draftHasProgress(stored) ? stored : null;
    if (stored && !restoreDraft) {
      clearPersistedIntakeDraft(getBrowserDraftStorages());
    }
    const held = recallCheckoutSecrets(FORM_RESUME_KEY);
    const resumedSsn = held?.ssn4 ?? "";
    const resumedSsnFull = formatSsnInput(held?.ssnFull ?? "");
    const resumedSignature = held?.signature || null;
    const resumedServerSignature = held?.serverSignature || null;
    const params = new URLSearchParams(window.location.search);
    const highlightGaps = params.get("fix") === "1";
    const requestedState = params.get("state") ?? "";
    if (restoreDraft) {
      const stored = restoreDraft;
      const restoredWaitlist = isWaitlistState(stored.selectedState);
      if (!highlightGaps && stored.step !== undefined && !restoredWaitlist) setStep(stored.step);
      setServiceType(stored.serviceType);
      setSelectedState(
        isWaitlistState(requestedState)
          ? requestedState
          : stored.selectedState
      );
      setFullName(stored.fullName);
      setPhone(stored.phone);
      setEmail(stored.email);
      setContactMethod(stored.contactMethod);
      setDob(stored.dob);
      setSsn4(resumedSsn);
      setSsnFull(resumedSsnFull);
      setRecordType(stored.recordType);
      setCaseNumber(stored.caseNumber);
      setCountyResidence(stored.countyResidence);
      setCountyFiling(stored.countyFiling);
      setCountyConviction(stored.countyConviction);
      setYear(stored.year);
      setCaseDescription(stored.caseDescription);
      setProbationCompleted(stored.probationCompleted);
      setOutstandingFines(stored.outstandingFines);
      setCurrentlyOnProbation(stored.currentlyOnProbation);
      setMultipleCases(stored.multipleCases);
      setAdditionalCases(stored.additionalCases);
      setPacket(stored.packet);
      setCourtDocs(stored.courtDocs);
      setGovernmentId(stored.governmentId);
      setVeteran(stored.veteran);
      setDd214(stored.dd214);
      setReferralSource(stored.referralSource);
      setAgreedToTerms(stored.agreedToTerms);
      setAcknowledged(stored.acknowledged);
      setSignature(resumedSignature);
      setServerSignature(resumedServerSignature);
      setFlags(stored.flags);
      if (stored.submissionId) submissionId.current = stored.submissionId;
      setDraftRestored(true);
      if (!(held && (held.ssn4 || held.ssnFull || held.signature || held.serverSignature))) {
        setReenterSensitive(true);
      }
      if (highlightGaps && !restoredWaitlist && !isWaitlistState(requestedState)) {
        const checked = validateIntake({
          serviceType: stored.serviceType,
          state: stored.selectedState,
          fullName: stored.fullName,
          dob: stored.dob,
          email: stored.email,
          phone: stored.phone,
          contactMethod: stored.contactMethod,
          ssn4: resumedSsn,
          ssnFull: resumedSsnFull,
          recordType: stored.recordType,
          caseNumber: stored.caseNumber,
          countyResidence: stored.countyResidence,
          countyFiling: stored.countyFiling,
          countyConviction: stored.countyConviction,
          year: stored.year,
          caseDescription: stored.caseDescription,
          probationCompleted: stored.probationCompleted,
          outstandingFines: stored.outstandingFines,
          currentlyOnProbation: stored.currentlyOnProbation,
          multipleCases: stored.multipleCases,
          additionalCases: casesForValidation(stored.additionalCases),
          ...packetPayload(stored.packet),
          courtDocs: stored.courtDocs.map((file) => file.pathname),
          governmentId: stored.governmentId?.pathname ?? null,
          veteran: stored.veteran,
          dd214: stored.dd214?.pathname ?? null,
          referralSource: stored.referralSource,
          agreedToTerms: stored.agreedToTerms,
          acknowledged: stored.acknowledged,
          signature: resumedSignature ?? "",
          serverSignature: resumedServerSignature ?? "",
          flags: stored.flags,
          submissionId: stored.submissionId,
        });
        if (!checked.ok) {
          const firstStep = firstStepWithErrors(checked.errors);
          const index = firstStep === -1 ? 0 : firstStep;
          const stepErrors = errorsForStep(checked.errors, index);
          setStep(index);
          setErrors(stepErrors);
          focusRequest.current = { errors: stepErrors, step: index };
        }
      }
    } else if (isWaitlistState(requestedState)) {
      setSelectedState(requestedState);
    }
    setDraftReady(true);
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    const snapshot: Omit<DraftSnapshot, "ssn4" | "signature"> = {
      step,
      serviceType,
      selectedState,
      fullName,
      phone,
      email,
      contactMethod,
      dob,
      recordType,
      caseNumber,
      countyResidence,
      countyFiling,
      countyConviction,
      year,
      caseDescription,
      probationCompleted,
      outstandingFines,
      currentlyOnProbation,
      multipleCases,
      additionalCases,
      packet,
      courtDocs,
      governmentId,
      veteran,
      dd214,
      referralSource,
      agreedToTerms,
      acknowledged,
      flags,
      submissionId: submissionId.current,
    };
    if (!persistDraftRef.current) return;
    // Keep an unfinished California draft intact while Texas or Michigan is open.
    if (isWaitlistState(selectedState)) return;
    if (!draftHasProgress(snapshot)) {
      packedDraftRef.current = null;
      clearPersistedIntakeDraft(getBrowserDraftStorages());
      return;
    }
    const packed = packBrowserDraft(snapshot);
    packedDraftRef.current = packed;
    savePersistedIntakeDraft(packed, getBrowserDraftStorages());
  }, [
    draftReady,
    step,
    serviceType,
    selectedState,
    fullName,
    phone,
    email,
    contactMethod,
    dob,
    recordType,
    caseNumber,
    countyResidence,
    countyFiling,
    countyConviction,
    year,
    caseDescription,
    probationCompleted,
    outstandingFines,
    currentlyOnProbation,
    multipleCases,
    additionalCases,
    packet,
    courtDocs,
    governmentId,
    veteran,
    dd214,
    referralSource,
    agreedToTerms,
    acknowledged,
    flags,
  ]);

  useEffect(() => {
    function flushDraft() {
      if (!persistDraftRef.current || !packedDraftRef.current) return;
      savePersistedIntakeDraft(packedDraftRef.current, getBrowserDraftStorages());
    }
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") flushDraft();
    }
    window.addEventListener("pagehide", flushDraft);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    courtDocsRef.current = courtDocs;
    governmentIdRef.current = governmentId;
    dd214Ref.current = dd214;
  }, [courtDocs, governmentId, dd214]);

  const focusRequest = useRef<{ errors: FieldErrors; step: number } | null>(null);

  useEffect(() => {
    if (focusRequest.current) return;
    panelRef.current?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  useEffect(() => {
    const request = focusRequest.current;
    if (!request || request.step !== step) return;
    focusRequest.current = null;
    const firstKey = (STEP_FIELD_KEYS[step] ?? []).find((key) => request.errors[key]);
    const container = firstKey ? document.getElementById(firstKey) : null;
    const marked = container?.querySelector<HTMLElement>("[data-error-focus]");
    const nested =
      container?.matches("input, select, textarea")
        ? container
        : container?.querySelector<HTMLElement>("input, select, textarea, button");
    const target = marked ?? (nested instanceof HTMLElement ? nested : container);
    if (!target) {
      summaryRef.current?.focus();
      return;
    }
    if (target === container && !target.hasAttribute("tabindex")) {
      target.setAttribute("tabindex", "-1");
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.focus();
  }, [step, errors]);

  function ensureSubmissionId(): string {
    if (!submissionId.current) submissionId.current = newId();
    return submissionId.current;
  }

  function yesNoValue(key: YesNoKey): YesNo {
    if (key === "probationCompleted") return probationCompleted;
    if (key === "outstandingFines") return outstandingFines;
    if (key === "currentlyOnProbation") return currentlyOnProbation;
    return multipleCases;
  }

  function setYesNo(key: YesNoKey, value: YesNo) {
    if (key === "probationCompleted") setProbationCompleted(value);
    if (key === "outstandingFines") setOutstandingFines(value);
    if (key === "currentlyOnProbation") setCurrentlyOnProbation(value);
    if (key === "multipleCases") {
      setMultipleCases(value);
      if (value === "yes") {
        setAdditionalCases((current) => (current.length ? current : [emptyCase()]));
      } else {
        keepLast4AndDropFullNumber(countyFiling, countyConviction, []);
      }
    }
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function buildDraft(returnToken: string | null) {
    return {
      serviceType,
      state: selectedState,
      fullName,
      dob,
      email,
      phone,
      contactMethod,
      ssn4,
      ssnFull: needsFullSsn ? ssnFull : "",
      recordType,
      caseNumber,
      countyResidence,
      countyFiling,
      countyConviction,
      year,
      caseDescription,
      probationCompleted,
      outstandingFines,
      currentlyOnProbation,
      multipleCases,
      additionalCases: multipleCases === "yes" ? casesForValidation(additionalCases) : [],
      ...packetPayload(packet),
      courtDocs: courtDocs.map((file) => file.pathname),
      governmentId: governmentId?.pathname ?? null,
      veteran,
      dd214: veteran === "yes" ? dd214?.pathname ?? null : null,
      referralSource,
      agreedToTerms,
      acknowledged,
      signature: signature ?? "",
      serverSignature: serverSignature ?? "",
      signDate,
      flags,
      submissionId: ensureSubmissionId(),
      returnToken,
    };
  }

  function pointAtFirstError(stepErrors: FieldErrors, index: number) {
    focusRequest.current = { errors: stepErrors, step: index };
  }

  function showValidationErrors(nextErrors: FieldErrors, fallbackStep: number) {
    const firstStep = firstStepWithErrors(nextErrors);
    const index = firstStep === -1 ? fallbackStep : firstStep;
    const stepErrors = errorsForStep(nextErrors, index);
    const shown = Object.keys(stepErrors).length ? stepErrors : nextErrors;
    setStep(index);
    setErrors(shown);
    pointAtFirstError(shown, index);
  }

  function validateStep(index: number, returnToken: string | null = null): boolean {
    const result = validateIntake(buildDraft(returnToken));
    if (result.ok) {
      setErrors({});
      return true;
    }
    const stepErrors = errorsForStep(result.errors, index);
    if (Object.keys(stepErrors).length === 0) {
      setErrors({});
      return true;
    }
    setErrors(stepErrors);
    pointAtFirstError(stepErrors, index);
    return false;
  }

  function jumpToConflictFix(fix: ReliefConflictFix) {
    setHoldForConflict(false);
    if (fix === "recordType") {
      setStep(1);
      window.setTimeout(() => document.getElementById("record-type")?.focus(), 0);
      return;
    }
    setStep(2);
    const target =
      fix === "probationCompleted"
        ? "probationCompleted"
        : fix === "additionalCases"
          ? "additionalCases"
          : "relief-choice";
    window.setTimeout(() => document.getElementById(target)?.focus(), 0);
  }

  function goNext() {
    if (uploading > 0) {
      setUploadError("Please wait for the upload to finish.");
      return;
    }
    if (!validateStep(step)) return;
    if (step === 2 && reliefConflicts.length > 0 && !conflictAcknowledged) {
      setHoldForConflict(true);
      return;
    }
    setHoldForConflict(false);
    setStep((current) => Math.min(current + 1, LAST_INTAKE_STEP));
  }

  async function finish(allowConflict = false) {
    if (uploading > 0) {
      setUploadError("Please wait for the upload to finish.");
      return;
    }
    const result = validateIntake(buildDraft(null));
    if (!result.ok) {
      showValidationErrors(result.errors, step);
      return;
    }
    if (reliefConflicts.length > 0 && !conflictAcknowledged && !allowConflict) {
      setHoldForConflict(true);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result.value),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        fields?: unknown;
        recordId?: string;
        eligibility?: unknown;
        paymentUrl?: string | null;
        emailSent?: boolean;
      };
      if (!response.ok) {
        const fields = fieldErrorsFromResponse(payload.fields);
        if (Object.keys(fields).length) {
          showValidationErrors(fields, step);
          setSubmitError(null);
          return;
        }
        setSubmitError(payload.error ?? "Submission failed. Please try again.");
        return;
      }
      sessionStorage.setItem(
        "intake-result",
        JSON.stringify({
          recordId: payload.recordId,
          eligibility: payload.eligibility,
          paymentUrl: payload.paymentUrl ?? null,
          emailSent: payload.emailSent === true,
        })
      );
      persistDraftRef.current = false;
      packedDraftRef.current = null;
      try {
        const storages = getBrowserDraftStorages();
        clearPersistedIntakeDraft(storages);
        clearIntakeBrowserState(storages.local, storages.session);
      } catch {
        /* keep going even if the draft cannot be cleared */
      }
      router.push("/intake/received");
    } catch {
      setSubmitError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (step < LAST_INTAKE_STEP) goNext();
    else void finish();
  }

  useEffect(() => {
    setConflictAcknowledged(false);
    setHoldForConflict(false);
  }, [conflictKey, recordType, probationCompleted, currentlyOnProbation, packet.reliefStatute]);

  function enqueueUpload(work: () => Promise<void>): Promise<void> {
    const run = uploadChain.current.then(work, work);
    uploadChain.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function rememberCourtDoc(stored: StoredFile): "added" | "full" | "duplicate" {
    const current = courtDocsRef.current;
    if (current.some((item) => item.pathname === stored.pathname)) return "duplicate";
    if (current.length >= MAX_COURT_DOCS) return "full";
    const next = [...current, stored];
    courtDocsRef.current = next;
    setCourtDocs(next);
    return "added";
  }

  async function removeStoredFile(pathname: string, kind: UploadKind) {
    setUploading((count) => count + 1);
    try {
      const removed = await discardStoredFile(pathname);
      if (!removed) {
        setUploadError("We couldn't remove that file. Please try again.");
        return;
      }
      if (kind === "court") {
        const next = courtDocsRef.current.filter((file) => file.pathname !== pathname);
        courtDocsRef.current = next;
        setCourtDocs(next);
      } else if (kind === "id" && governmentIdRef.current?.pathname === pathname) {
        governmentIdRef.current = null;
        setGovernmentId(null);
      } else if (kind === "dd214" && dd214Ref.current?.pathname === pathname) {
        dd214Ref.current = null;
        setDd214(null);
      }
    } finally {
      setUploading((count) => count - 1);
    }
  }

  async function acceptFiles(list: File[], kind: UploadKind) {
    if (list.length === 0) return;
    await enqueueUpload(() => storeSelectedFiles(list, kind));
  }

  async function storeSelectedFiles(list: File[], kind: UploadKind) {
    setUploadError(null);
    setErrors((current) => {
      const next = { ...current };
      delete next.courtDocs;
      delete next.governmentId;
      delete next.dd214;
      return next;
    });

    if (kind === "id" || kind === "dd214") {
      const file = list[0];
      const problem = clientUploadError(file);
      if (problem) {
        setUploadError(problem);
        return;
      }
      setUploading((count) => count + 1);
      try {
        const stored = await storePrivateFile(file, kind, ensureSubmissionId(), blobUploadMode);
        const previous = kind === "id" ? governmentIdRef.current : dd214Ref.current;
        if (kind === "id") {
          governmentIdRef.current = stored;
          setGovernmentId(stored);
        } else {
          dd214Ref.current = stored;
          setDd214(stored);
        }
        if (previous && previous.pathname !== stored.pathname) {
          const removed = await discardStoredFile(previous.pathname);
          if (!removed) {
            setUploadError(
              kind === "id"
                ? "We couldn't remove the previous ID. Please try again."
                : "We couldn't remove the previous DD214. Please try again."
            );
          }
        }
      } catch (err) {
        setUploadError(uploadFailureMessage(err));
      } finally {
        setUploading((count) => count - 1);
      }
      return;
    }

    const room = MAX_COURT_DOCS - courtDocsRef.current.length;
    if (room <= 0) {
      setUploadError(`You can upload up to ${MAX_COURT_DOCS} court documents.`);
      return;
    }
    const batch = list.slice(0, room);
    if (list.length > room) {
      setUploadError(`You can upload up to ${MAX_COURT_DOCS} court documents.`);
    }
    for (const file of batch) {
      const problem = clientUploadError(file);
      if (problem) {
        setUploadError(problem);
        continue;
      }
      setUploading((count) => count + 1);
      try {
        const stored = await storePrivateFile(file, "court", ensureSubmissionId(), blobUploadMode);
        const outcome = rememberCourtDoc(stored);
        if (outcome === "full") {
          const removed = await discardStoredFile(stored.pathname);
          setUploadError(
            removed
              ? `You can upload up to ${MAX_COURT_DOCS} court documents.`
              : "We couldn't remove an extra file. Please try again."
          );
        }
      } catch (err) {
        setUploadError(uploadFailureMessage(err));
      } finally {
        setUploading((count) => count - 1);
      }
    }
  }

  const errorItems = Object.entries(errors);
  const inputBorder = (key: string) =>
    errors[key] ? `${controlClass} border-red-500` : controlClass;

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-3xl rounded-lg bg-white p-4 shadow-md sm:p-8">
        <h1 className="mb-4 text-center text-3xl font-extrabold text-indigo-700 sm:mb-6 sm:text-4xl">
          {waitlistState ? `${waitlistState} waitlist` : "Expungement Intake Form"}
        </h1>
        <p className="mb-6 text-center text-gray-600">
          {waitlistState
            ? `Document preparation for ${waitlistState} is not open yet. Join the waitlist if you want an email when it is. California intake stays available.`
            : "Tell us about yourself and your case first. After you submit, we review eligibility and email a personal payment link only if you appear likely eligible. Filing Engine v2.0 then generates county-specific California record-relief paperwork."}
        </p>
        <LegalDisclosure variant="banner" className="mb-6" />
        {draftRestored ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
            <p>Saved progress was restored on this device.</p>
            <button
              type="button"
              onClick={startOver}
              className="shrink-0 text-sm font-medium text-indigo-800 underline"
            >
              Clear saved draft / Start over
            </button>
          </div>
        ) : null}
        {reenterSensitive && !waitlistState ? (
          <p
            role="status"
            className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            For your security, your Social Security number and both signatures are not saved in
            this browser. Enter them again before you submit.
          </p>
        ) : null}

        {waitlistState ? null : (
        <nav aria-label="Form progress" className="mb-6">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-gray-700">
              Step {step + 1} of {LAST_INTAKE_STEP + 1}
            </p>
            <p className="text-xs font-medium text-gray-500">{percent}% complete</p>
          </div>
          <div
            className="mb-4 h-2 overflow-hidden rounded-full bg-gray-100"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label="Intake progress"
          >
            <div
              className="h-full rounded-full bg-green-600 transition-all duration-500"
              style={{ width: `${percent}%` }}
            />
          </div>
          <ol className="hidden grid-cols-7 gap-0.5 sm:grid">
            {STEP_LABELS.map((label, index) => {
              const stateClass =
                index === step
                  ? "border-indigo-700 bg-indigo-700"
                  : index < step
                    ? "border-green-600 bg-green-600"
                    : "border-gray-300 bg-white";
              const labelClass =
                index === step
                  ? "font-semibold text-indigo-700"
                  : index < step
                    ? "text-green-700"
                    : "text-gray-400";
              return (
                <li key={label} className="min-w-0 text-center" aria-current={index === step ? "step" : undefined}>
                  <span
                    className={`mx-auto block h-3.5 w-3.5 rounded-full border-2 ${stateClass}`}
                    aria-hidden="true"
                  />
                  <span className={`mt-1 block text-[9px] leading-[11px] tracking-tight sm:text-[11px] sm:leading-3 ${labelClass}`}>
                    {STEP_LABEL_LINES[index].map((line) => (
                      <span key={line} className="block whitespace-nowrap">
                        {line}
                      </span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
        )}

        {!waitlistState && errorItems.length > 0 && (
          <div
            ref={summaryRef}
            tabIndex={-1}
            role="alert"
            className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 outline-none"
          >
            <p className="font-semibold">Please fix the following:</p>
            <ul className="mt-2 list-disc pl-5">
              {errorItems.map(([field, message]) => (
                <li key={field}>
                  <a href={`#${field}`} className="underline">
                    {message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!waitlistState && submitError ? (
          <p role="alert" className="mb-4 text-sm text-red-700">
            {submitError}
          </p>
        ) : null}

        {waitlistState ? (
          <div className="space-y-5">
            <StateChoice
              selectedState={selectedState}
              showRecord={false}
              error={errors.state}
              inputBorder={inputBorder}
              onChange={(value) => {
                setSelectedState(value);
                setStep(0);
                setErrors({});
                setSubmitError(null);
                syncStateQuery(value);
              }}
            />
            <WaitlistForm key={waitlistState} state={waitlistState} />
          </div>
        ) : (
        <form noValidate onSubmit={handleSubmit}>
          <div ref={panelRef} tabIndex={-1} className="outline-none">
            <h2 className="mb-5 text-lg font-semibold text-indigo-800">
              {STEP_HEADINGS[step]}
            </h2>

            {step === 0 && (
              <div className="space-y-5">
                <StateChoice
                  selectedState={selectedState}
                  showRecord={showRecord}
                  error={errors.state}
                  inputBorder={inputBorder}
                  onChange={(value) => {
                    setSelectedState(value);
                    setStep(0);
                    setErrors({});
                    setSubmitError(null);
                    syncStateQuery(value);
                  }}
                />

                <div id="fullName">
                  <label htmlFor="full-name" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Full Legal Name *
                  </label>
                  <input
                    id="full-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    aria-invalid={Boolean(errors.fullName)}
                    className={inputBorder("fullName")}
                  />
                  <FieldError id="fullName-error" message={errors.fullName} />
                </div>

                <div id="phone">
                  <label htmlFor="phone-input" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Phone Number *
                  </label>
                  <input
                    id="phone-input"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(event) => setPhone(formatPhoneInput(event.target.value))}
                    aria-invalid={Boolean(errors.phone)}
                    className={inputBorder("phone")}
                  />
                  <FieldError id="phone-error" message={errors.phone} />
                </div>

                <div id="email">
                  <label htmlFor="email-input" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Email Address *
                  </label>
                  <input
                    id="email-input"
                    type="email"
                    autoComplete="email"
                    spellCheck={false}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={Boolean(errors.email)}
                    className={inputBorder("email")}
                  />
                  <FieldError id="email-error" message={errors.email} />
                </div>

                <div id="contactMethod">
                  <label htmlFor="contact-method" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Preferred Contact Method
                  </label>
                  <select
                    id="contact-method"
                    value={contactMethod}
                    onChange={(event) => setContactMethod(event.target.value)}
                    className={inputBorder("contactMethod")}
                  >
                    <option value="">Select</option>
                    {CONTACT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                  <FieldError id="contactMethod-error" message={errors.contactMethod} />
                </div>

                <div id="dob">
                  <label htmlFor="dob-input" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Date of Birth *
                    <span id="dob-format" className="mt-0.5 block text-xs font-normal text-gray-600">
                      You must be 18 or older. Format: MM/DD/YYYY
                    </span>
                  </label>
                  <input
                    id="dob-input"
                    name="dob"
                    type="date"
                    autoComplete="bday"
                    value={dob}
                    onChange={(event) => setDob(event.target.value)}
                    aria-describedby="dob-format"
                    aria-invalid={Boolean(errors.dob)}
                    className={inputBorder("dob")}
                  />
                  <FieldError id="dob-error" message={errors.dob} />
                </div>

                {needsFullSsn ? (
                  <p className="rounded-md border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
                    This is a San Diego County case. The case step asks for your full Social
                    Security number, which San Diego Superior Court requires on local form CRM-205.
                  </p>
                ) : (
                  <div id="ssn4">
                    <label htmlFor="ssn4-input" className="mb-1.5 block text-sm font-medium text-gray-800">
                      Last 4 of SSN <span className="text-xs font-normal text-gray-500">(optional)</span>
                      <span id="ssn4-help" className="mt-0.5 block text-xs font-normal text-gray-600">
                        Last 4 digits only. Do not enter a full Social Security number. Not saved in
                        this browser. Enter it again if you reload the page.
                      </span>
                    </label>
                    <input
                      id="ssn4-input"
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      value={ssn4}
                      onChange={(event) =>
                        setSsn4(event.target.value.replace(/\D/g, "").slice(0, 4))
                      }
                      aria-describedby="ssn4-help"
                      aria-invalid={Boolean(errors.ssn4)}
                      className={inputBorder("ssn4")}
                    />
                    <FieldError id="ssn4-error" message={errors.ssn4} />
                  </div>
                )}
                <MailingFields
                  packet={packet}
                  errors={errors}
                  onChange={(patch) => setPacket((current) => ({ ...current, ...patch }))}
                  inputBorder={inputBorder}
                />
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <fieldset id="serviceType">
                  <legend className="mb-2 block text-sm font-medium text-gray-800">
                    What kind of relief are you seeking? *
                  </legend>
                  <p className="mb-2 text-xs text-gray-600">
                    Choose the service that matches your request. Fees are shown
                    later, and only if you appear likely eligible.
                  </p>
                  <div className="space-y-2">
                    {SERVICES.map((option) => (
                      <label
                        key={option.value}
                        className="flex cursor-pointer items-start gap-3 rounded-md border px-3 py-3"
                      >
                        <input
                          type="radio"
                          name="serviceType"
                          value={option.value}
                          checked={serviceType === option.value}
                          onChange={(event) => setServiceType(event.target.value)}
                          className="mt-1"
                        />
                        <span className="min-w-0">
                          <span className="block font-medium">{option.label}</span>
                          <span className="block text-sm text-gray-600">
                            {option.description}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <FieldError id="serviceType-error" message={errors.serviceType} />
                </fieldset>

                <div id="recordType">
                  <label htmlFor="record-type" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Type of Record *
                  </label>
                  <select
                    id="record-type"
                    value={recordType}
                    onChange={(event) => setRecordType(event.target.value)}
                    aria-invalid={Boolean(errors.recordType)}
                    className={inputBorder("recordType")}
                  >
                    <option value="">Select</option>
                    {RECORD_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                  <FieldError id="recordType-error" message={errors.recordType} />
                </div>
                <div id="caseNumber">
                  <label htmlFor="case-number" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Case Number
                  </label>
                  <input
                    id="case-number"
                    type="text"
                    spellCheck={false}
                    value={caseNumber}
                    onChange={(event) => setCaseNumber(event.target.value)}
                    className={inputBorder("caseNumber")}
                  />
                  <FieldError id="caseNumber-error" message={errors.caseNumber} />
                  {!errors.caseNumber && caseNumberWarning(caseNumber) ? (
                    <p id="caseNumber-warning" className="mt-1 text-xs text-amber-800" role="status">
                      {caseNumberWarning(caseNumber)}
                    </p>
                  ) : null}
                </div>
                <CountySelect
                  id="countyResidence"
                  inputId="county-residence"
                  label="County of Residence *"
                  value={countyResidence}
                  error={errors.countyResidence}
                  onChange={setCountyResidence}
                />
                <CountySelect
                  id="countyFiling"
                  inputId="county-filing"
                  label="County of Filing *"
                  value={countyFiling}
                  error={errors.countyFiling}
                  onChange={(value) => {
                    setCountyFiling(value);
                    keepLast4AndDropFullNumber(
                      value,
                      countyConviction,
                      multipleCases === "yes" ? additionalCases : []
                    );
                  }}
                />
                <CountySelect
                  id="countyConviction"
                  inputId="county-conviction"
                  label="County of Conviction *"
                  value={countyConviction}
                  error={errors.countyConviction}
                  onChange={(value) => {
                    setCountyConviction(value);
                    if (
                      value !== "San Diego" &&
                      ["Central", "Kearny Mesa", "East", "North", "South"].includes(packet.courtBranch)
                    ) {
                      setPacket((current) => ({ ...current, courtBranch: "" }));
                    }
                    keepLast4AndDropFullNumber(
                      countyFiling,
                      value,
                      multipleCases === "yes" ? additionalCases : []
                    );
                  }}
                />
                <p className="-mt-3 text-xs text-gray-600">
                  This is the court named on the petition. For an arrest with no conviction, choose
                  the county of the arrest.
                </p>
                {needsFullSsn ? (
                  <SsnFullField
                    value={ssnFull}
                    error={errors.ssnFull}
                    onChange={rememberFullSsn}
                    inputBorder={inputBorder}
                  />
                ) : null}
                <div id="year">
                  <label htmlFor="year-input" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Approximate Year of Incident *
                  </label>
                  <select
                    id="year-input"
                    value={year}
                    onChange={(event) => setYear(event.target.value)}
                    aria-invalid={Boolean(errors.year)}
                    className={inputBorder("year")}
                  >
                    <option value="">Select Year</option>
                    {years.map((value) => (
                      <option key={value} value={String(value)}>
                        {value}
                      </option>
                    ))}
                  </select>
                  <FieldError id="year-error" message={errors.year} />
                </div>
                <CasePacketFields
                  packet={packet}
                  errors={errors}
                  onChange={(patch) => setPacket((current) => ({ ...current, ...patch }))}
                  inputBorder={inputBorder}
                  serviceType={serviceType}
                  recordType={recordType}
                  countyConviction={countyConviction}
                  countyFiling={countyFiling}
                />
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div id="caseDescription">
                  <label htmlFor="case-description" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Describe the incident or case
                  </label>
                  <textarea
                    id="case-description"
                    maxLength={DESCRIPTION_MAX}
                    value={caseDescription}
                    onChange={(event) => setCaseDescription(event.target.value)}
                    className={`${inputBorder("caseDescription")} min-h-[120px]`}
                  />
                  <div className="text-right text-xs text-gray-500">
                    <span>{caseDescription.length}</span> / 5,000
                  </div>
                  <FieldError id="caseDescription-error" message={errors.caseDescription} />
                </div>
                <div className="space-y-4">
                  {YES_NO_QUESTIONS.map((question) => (
                    <div key={question.key} id={question.key}>
                      <YesNoControl
                        label={`${question.label} *`}
                        value={yesNoValue(question.key)}
                        onChange={(value) => setYesNo(question.key, value)}
                        error={errors[question.key]}
                        errorId={`${question.key}-error`}
                      />
                    </div>
                  ))}
                </div>
                <RequestFields
                  packet={packet}
                  errors={errors}
                  onChange={(patch) => setPacket((current) => ({ ...current, ...patch }))}
                  inputBorder={inputBorder}
                  serviceType={serviceType}
                />
                {reliefConflicts.length > 0 ? (
                  <ReliefConflictWarning
                    conflicts={reliefConflicts}
                    hold={holdForConflict}
                    onFix={jumpToConflictFix}
                    onContinue={() => {
                      if (!validateStep(step)) return;
                      setConflictAcknowledged(true);
                      setHoldForConflict(false);
                      setStep((current) => Math.min(current + 1, LAST_INTAKE_STEP));
                    }}
                    continueLabel="I checked this, continue"
                  />
                ) : null}
                {multipleCases === "yes" && (
                  <div id="additionalCases">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 tabIndex={-1} data-error-focus="" className="text-sm font-semibold text-gray-800">
                        Additional Cases
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          setAdditionalCases((current) =>
                            current.length >= MAX_ADDITIONAL_CASES
                              ? current
                              : [...current, emptyCase()]
                          )
                        }
                        className="rounded-lg border border-green-600 px-3 py-1.5 text-xs font-medium text-green-700"
                      >
                        Add Case
                      </button>
                    </div>
                    <div className="space-y-4">
                      {additionalCases.map((item, index) => (
                        <div key={item.id} className="space-y-3 rounded-xl bg-gray-50 p-4">
                          <input
                            aria-label={`Additional case ${index + 1} case number`}
                            placeholder="Case Number"
                            value={item.caseNumber}
                            onChange={(event) =>
                              updateCase(setAdditionalCases, item.id, {
                                caseNumber: event.target.value,
                              })
                            }
                            className={controlClass}
                          />
                          <select
                            aria-label={`Additional case ${index + 1} county`}
                            value={item.county}
                            onChange={(event) => {
                              const county = event.target.value;
                              const sanDiegoBranch = [
                                "Central",
                                "Kearny Mesa",
                                "East",
                                "North",
                                "South",
                              ].includes(item.courtBranch);
                              const courtBranch =
                                county !== "San Diego" && sanDiegoBranch ? "" : item.courtBranch;
                              const nextCases = additionalCases.map((row) =>
                                row.id === item.id ? { ...row, county, courtBranch } : row
                              );
                              setAdditionalCases(nextCases);
                              keepLast4AndDropFullNumber(countyFiling, countyConviction, nextCases);
                            }}
                            className={controlClass}
                          >
                            <option value="">Select County</option>
                            {CA_COUNTIES.map((county) => (
                              <option key={county} value={county}>
                                {county}
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label={`Additional case ${index + 1} year`}
                            placeholder="Year"
                            inputMode="numeric"
                            maxLength={4}
                            value={item.year}
                            onChange={(event) =>
                              updateCase(setAdditionalCases, item.id, {
                                year: event.target.value.replace(/\D/g, "").slice(0, 4),
                              })
                            }
                            className={controlClass}
                          />
                          <select
                            aria-label={`Additional case ${index + 1} record type`}
                            value={item.recordType}
                            onChange={(event) =>
                              updateCase(setAdditionalCases, item.id, {
                                recordType: event.target.value,
                              })
                            }
                            className={controlClass}
                          >
                            <option value="">Record Type</option>
                            {RECORD_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {type}
                              </option>
                            ))}
                          </select>
                          <label className="block text-xs font-medium text-gray-700" htmlFor={`extra-date-${item.id}`}>
                            Date of conviction
                          </label>
                          <input
                            id={`extra-date-${item.id}`}
                            type="date"
                            aria-label={`Additional case ${index + 1} conviction date`}
                            value={item.convictionDate}
                            onChange={(event) =>
                              updateCase(setAdditionalCases, item.id, {
                                convictionDate: event.target.value,
                              })
                            }
                            className={controlClass}
                          />
                          {!item.caseNumber.trim() ? (
                            <p className="text-xs text-amber-800" role="status">
                              Add this case number when you have it. Each case needs its own petition.
                            </p>
                          ) : null}
                          {item.county === "San Diego" ? (
                            <select
                              aria-label={`Additional case ${index + 1} courthouse`}
                              value={item.courtBranch}
                              onChange={(event) =>
                                updateCase(setAdditionalCases, item.id, {
                                  courtBranch: event.target.value,
                                })
                              }
                              className={controlClass}
                            >
                              <option value="">San Diego courthouse</option>
                              <option value="Central">Central (downtown San Diego)</option>
                              <option value="Kearny Mesa">Kearny Mesa</option>
                              <option value="East">East County (El Cajon)</option>
                              <option value="North">North County (Vista)</option>
                              <option value="South">South County (Chula Vista)</option>
                            </select>
                          ) : item.county ? (
                            <input
                              aria-label={`Additional case ${index + 1} courthouse`}
                              placeholder="Courthouse, if that county has more than one"
                              value={item.courtBranch}
                              onChange={(event) =>
                                updateCase(setAdditionalCases, item.id, {
                                  courtBranch: event.target.value,
                                })
                              }
                              className={controlClass}
                            />
                          ) : null}
                          {item.recordType === "Felony" ? (
                            <div className="space-y-2">
                              <p className="text-xs font-medium text-gray-700">
                                Ask the court to reduce this felony to a misdemeanor?
                              </p>
                              <div className="flex gap-2">
                                {(["yes", "no"] as const).map((option) => (
                                  <button
                                    key={option}
                                    type="button"
                                    aria-pressed={item.reduceToMisdemeanor === option}
                                    onClick={() =>
                                      updateCase(setAdditionalCases, item.id, {
                                        reduceToMisdemeanor: option,
                                      })
                                    }
                                    className={
                                      "min-w-[70px] rounded-lg border-2 px-4 py-2 text-sm font-medium " +
                                      (item.reduceToMisdemeanor === option
                                        ? "border-indigo-700 bg-indigo-50 text-indigo-800"
                                        : "border-gray-200 bg-white text-gray-700")
                                    }
                                  >
                                    {option === "yes" ? "Yes" : "No"}
                                  </button>
                                ))}
                              </div>
                              <p className="text-xs font-medium text-gray-700">
                                Ask the court to reduce it to an infraction?
                              </p>
                              <div className="flex gap-2">
                                {(["yes", "no"] as const).map((option) => (
                                  <button
                                    key={option}
                                    type="button"
                                    aria-pressed={item.reduceToInfraction === option}
                                    onClick={() =>
                                      updateCase(setAdditionalCases, item.id, {
                                        reduceToInfraction: option,
                                      })
                                    }
                                    className={
                                      "min-w-[70px] rounded-lg border-2 px-4 py-2 text-sm font-medium " +
                                      (item.reduceToInfraction === option
                                        ? "border-indigo-700 bg-indigo-50 text-indigo-800"
                                        : "border-gray-200 bg-white text-gray-700")
                                    }
                                  >
                                    {option === "yes" ? "Yes" : "No"}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ) : null}
                          <OffenseEditor
                            offenses={item.offenses.length ? item.offenses : [emptyOffense()]}
                            onChange={(offenses) =>
                              updateCase(setAdditionalCases, item.id, { offenses })
                            }
                            inputBorder={controlClass}
                            required={serviceType !== "Record Sealing"}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setAdditionalCases((current) =>
                                current.filter((row) => row.id !== item.id)
                              )
                            }
                            className="text-xs text-red-600"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                    <FieldError id="additionalCases-error" message={errors.additionalCases} />
                  </div>
                )}
                {needsFullSsn && countyFiling !== "San Diego" && countyConviction !== "San Diego" ? (
                  <SsnFullField
                    value={ssnFull}
                    error={errors.ssnFull}
                    onChange={rememberFullSsn}
                    inputBorder={inputBorder}
                  />
                ) : null}
                <fieldset id="flags">
                  <legend className="mb-3 text-sm font-semibold text-gray-800">
                    Eligibility flags
                  </legend>
                  {FLAG_KEYS.map((key) => (
                    <label key={key} className="mb-2 flex items-start gap-3 text-sm text-gray-800">
                      <input
                        type="checkbox"
                        checked={flags[key]}
                        onChange={() =>
                          setFlags((previous) => ({ ...previous, [key]: !previous[key] }))
                        }
                        className="mt-0.5"
                      />
                      <span>{FLAG_LABELS[key]}</span>
                    </label>
                  ))}
                  <FieldError id="flags-error" message={errors.flags} />
                </fieldset>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <UploadZone
                  id="courtDocs"
                  title="Court Documents"
                  optional
                  hint="Drag & drop files here or click to browse"
                  detail="PDF, JPG, PNG, DOCX - Max 25MB each"
                  multiple
                  dragging={dragKind === "court"}
                  onDrag={(active) => setDragKind(active ? "court" : null)}
                  onPick={(files) => void acceptFiles(files, "court")}
                  error={errors.courtDocs}
                />
                <FileList
                  files={courtDocs}
                  onRemove={(pathname) => void removeStoredFile(pathname, "court")}
                />
                <UploadZone
                  id="governmentId"
                  title="Government-Issued ID"
                  optional
                  hint="Drag & drop file or click to browse"
                  detail="Single file - PDF, JPG, PNG, DOCX"
                  multiple={false}
                  dragging={dragKind === "id"}
                  onDrag={(active) => setDragKind(active ? "id" : null)}
                  onPick={(files) => void acceptFiles(files, "id")}
                  error={errors.governmentId}
                />
                <FileList
                  files={governmentId ? [governmentId] : []}
                  onRemove={(pathname) => void removeStoredFile(pathname, "id")}
                />
                <fieldset id="veteran" className="space-y-3">
                  <legend className="text-sm font-medium text-gray-800">
                    I am a U.S. military veteran{" "}
                    <span className="text-xs font-normal text-gray-500">(optional)</span>
                  </legend>
                  <div className="flex gap-4 text-sm text-gray-800">
                    {(["yes", "no"] as const).map((value) => (
                      <label key={value} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="veteran"
                          value={value}
                          checked={veteran === value}
                          onChange={() => {
                            setVeteran(value);
                            setErrors((current) => {
                              const next = { ...current };
                              delete next.veteran;
                              return next;
                            });
                          }}
                        />
                        {value === "yes" ? "Yes" : "No"}
                      </label>
                    ))}
                  </div>
                  <FieldError id="veteran-error" message={errors.veteran} />
                  {veteran === "yes" && (
                    <div className="space-y-3">
                      <p className="text-sm text-gray-700">{VETERAN_REFUND_NOTE}</p>
                      <UploadZone
                        id="dd214"
                        title="DD214"
                        optional
                        hint="Drag & drop file or click to browse"
                        detail="Single file - PDF, JPG, PNG, DOCX - Max 25MB"
                        multiple={false}
                        dragging={dragKind === "dd214"}
                        onDrag={(active) => setDragKind(active ? "dd214" : null)}
                        onPick={(files) => void acceptFiles(files, "dd214")}
                        error={errors.dd214}
                      />
                      <FileList
                        files={dd214 ? [dd214] : []}
                        onRemove={(pathname) => void removeStoredFile(pathname, "dd214")}
                      />
                    </div>
                  )}
                </fieldset>
                {uploading > 0 && (
                  <p className="text-sm text-gray-600" role="status">
                    Uploading…
                  </p>
                )}
                {uploadError && (
                  <p role="alert" className="text-sm text-red-600">
                    {uploadError}
                  </p>
                )}
              </div>
            )}

            {step === 4 && (
              <ServerFields
                packet={packet}
                errors={errors}
                onChange={(patch) => setPacket((current) => ({ ...current, ...patch }))}
                inputBorder={inputBorder}
                serverSignature={serverSignature}
                onSignature={setServerSignature}
                serviceDateWarning={serviceDateWarning(packet.serviceDate)}
              />
            )}

            {step === 5 && (
              <div id="referralSource">
                <label htmlFor="referral-source" className="mb-1.5 block text-sm font-medium text-gray-800">
                  How did you hear about My-Clean-Slate?
                </label>
                <select
                  id="referral-source"
                  value={referralSource}
                  onChange={(event) => setReferralSource(event.target.value)}
                  className={inputBorder("referralSource")}
                >
                  <option value="">Select</option>
                  {REFERRAL_SOURCES.map((source) => (
                    <option key={source} value={source}>
                      {source}
                    </option>
                  ))}
                </select>
                <FieldError id="referralSource-error" message={errors.referralSource} />
              </div>
            )}

            {step === 6 && (
              <div className="space-y-5">
                <div className="max-h-40 overflow-y-auto rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm leading-relaxed text-gray-700">
                  {TERMS_TEXT}
                </div>
                <div id="agreedToTerms">
                  <label className="flex items-start gap-3 text-sm text-gray-800">
                    <input
                      type="checkbox"
                      checked={agreedToTerms}
                      onChange={(event) => setAgreedToTerms(event.target.checked)}
                      className="mt-0.5"
                    />
                    <span>I have read and agree to the Terms & Conditions above. *</span>
                  </label>
                  <FieldError id="agreedToTerms-error" message={errors.agreedToTerms} />
                </div>
                <div id="signature">
                  <h3 className="mb-1.5 text-sm font-medium text-gray-800">Electronic Signature *</h3>
                  <p id="signature-help" className="mb-3 text-sm text-gray-600">
                    Sign below using your mouse or finger. A keyboard-only signature is not available on this form.
                    If you reload this page, sign again. The drawing is not kept in this browser.
                  </p>
                  <SignaturePad value={signature} onChange={setSignature} />
                  <FieldError id="signature-error" message={errors.signature} />
                </div>
                <div>
                  <label htmlFor="sign-date" className="mb-1.5 block text-sm font-medium text-gray-800">
                    Date
                  </label>
                  <input
                    id="sign-date"
                    type="text"
                    readOnly
                    value={signDate}
                    className={`${controlClass} bg-gray-50`}
                  />
                </div>
                <label id="acknowledged" className="flex items-start gap-3 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                    className="mt-1"
                  />
                  <span>
                    I understand that My-Clean-Slate is an automated document
                    generation system, not a law firm; that it does not provide
                    legal advice; and that no attorney-client relationship is
                    created. I have read the{" "}
                    <Link href="/terms" className="underline" target="_blank" rel="noopener noreferrer">
                      Terms of Service
                      <span className="sr-only"> (opens in a new tab)</span>
                    </Link>{" "}
                    and{" "}
                    <Link href="/privacy" className="underline" target="_blank" rel="noopener noreferrer">
                      Privacy Policy
                      <span className="sr-only"> (opens in a new tab)</span>
                    </Link>
                    .
                  </span>
                </label>
                <FieldError id="acknowledged-error" message={errors.acknowledged} />
              </div>
            )}
          </div>

          {step === LAST_INTAKE_STEP && reliefConflicts.length > 0 ? (
            <div className="mt-6">
              <ReliefConflictWarning
                conflicts={reliefConflicts}
                hold={holdForConflict}
                onFix={jumpToConflictFix}
                onContinue={() => {
                  setConflictAcknowledged(true);
                  setHoldForConflict(false);
                  void finish(true);
                }}
                continueLabel="Submit anyway"
              />
            </div>
          ) : null}

          <div className="mt-8 flex items-center justify-between gap-3 border-t border-gray-100 pt-5">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((current) => Math.max(current - 1, 0))}
                className="rounded-xl border-2 border-indigo-800 px-4 py-2.5 text-sm font-semibold text-indigo-800 sm:px-5 sm:text-base"
              >
                Back
              </button>
            ) : (
              <span />
            )}
            {step < LAST_INTAKE_STEP ? (
              <button
                type="submit"
                className="rounded-xl bg-indigo-800 px-4 py-2.5 text-sm font-semibold text-white sm:px-6 sm:text-base"
              >
                Next
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting}
                className="rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:bg-green-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800 disabled:opacity-50 sm:px-6 sm:text-base"
              >
                {submitting ? "Submitting…" : "Submit intake"}
              </button>
            )}
          </div>
        </form>
        )}
      </div>
    </main>
  );
}

function ReliefConflictWarning({
  conflicts,
  hold,
  onFix,
  onContinue,
  continueLabel,
}: {
  conflicts: ReliefAnswerConflict[];
  hold: boolean;
  onFix: (fix: ReliefConflictFix) => void;
  onContinue: () => void;
  continueLabel: string;
}) {
  const firstFix = conflicts[0]?.fix ?? "reliefStatute";
  return (
    <div
      id="relief-conflict-warning"
      role="alert"
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-4 text-sm text-amber-950"
    >
      <p className="font-semibold">Please check one answer before you continue</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {conflicts.map((conflict) => (
          <li key={conflict.message}>{conflict.message}</li>
        ))}
      </ul>
      <p className="mt-3">
        The easiest fix is to go back and correct the answer that does not match.
        {hold ? " You can still continue if you are sure these answers are right." : ""}
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => onFix(firstFix)}
          className="min-h-11 rounded-xl bg-indigo-800 px-4 py-2.5 text-sm font-semibold text-white"
        >
          Go back and fix this
        </button>
        <button
          type="button"
          onClick={onContinue}
          className="min-h-11 rounded-xl border-2 border-indigo-800 px-4 py-2.5 text-sm font-semibold text-indigo-800"
        >
          {continueLabel}
        </button>
      </div>
    </div>
  );
}

function updateCase(
  setCases: Dispatch<SetStateAction<DraftCase[]>>,
  id: string,
  patch: Partial<DraftCase>
) {
  setCases((current) =>
    current.map((row) => (row.id === id ? { ...row, ...patch } : row))
  );
}

function SsnFullField({
  value,
  error,
  onChange,
  inputBorder,
}: {
  value: string;
  error?: string;
  onChange: (formatted: string) => void;
  inputBorder: (key: string) => string;
}) {
  return (
    <div id="ssnFull" className="min-w-0">
      <label htmlFor="ssn-full-input" className="mb-1.5 block text-sm font-medium text-gray-800">
        Social Security number *
        <span id="ssn-full-help" className="mt-0.5 block text-xs font-normal text-gray-600">
          San Diego Superior Court requires a full Social Security number on local form CRM-205.
          Enter all 9 digits. We use this only to fill that form. It is not saved in this browser,
          and it is not written to our Notion workspace. Enter it again if you reload the page.
        </span>
      </label>
      <input
        id="ssn-full-input"
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={11}
        placeholder="XXX-XX-XXXX"
        value={value}
        onChange={(event) => onChange(formatSsnInput(event.target.value))}
        aria-describedby="ssn-full-help"
        aria-invalid={Boolean(error)}
        aria-required="true"
        className={`${inputBorder("ssnFull")} tracking-widest`}
      />
      <FieldError id="ssnFull-error" message={error} />
    </div>
  );
}

function CountySelect({
  id,
  inputId,
  label,
  value,
  error,
  onChange,
}: {
  id: string;
  inputId: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div id={id} className="min-w-0">
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-gray-800">
        {label}
      </label>
      <select
        id={inputId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        className={error ? `${controlClass} border-red-500` : controlClass}
      >
        <option value="">Select County</option>
        {CA_COUNTIES.map((county) => (
          <option key={county} value={county}>
            {county}
          </option>
        ))}
      </select>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function UploadZone({
  id,
  title,
  optional,
  hint,
  detail,
  multiple,
  dragging,
  onDrag,
  onPick,
  error,
}: {
  id: string;
  title: string;
  optional?: boolean;
  hint: string;
  detail: string;
  multiple: boolean;
  dragging: boolean;
  onDrag: (active: boolean) => void;
  onPick: (files: File[]) => void;
  error?: string;
}) {
  return (
    <div id={id} className="min-w-0">
      <p className="mb-1.5 text-sm font-medium text-gray-800">
        {title}{" "}
        {optional ? <span className="text-xs font-normal text-gray-500">(optional)</span> : null}
      </p>
      <label
        className={
          "block cursor-pointer rounded-xl border-2 border-dashed px-4 py-8 text-center " +
          (dragging ? "border-green-600 bg-green-50" : "border-gray-300 bg-gray-50")
        }
        onDragOver={(event) => {
          event.preventDefault();
          onDrag(true);
        }}
        onDragLeave={() => onDrag(false)}
        onDrop={(event) => {
          event.preventDefault();
          onDrag(false);
          onPick(Array.from(event.dataTransfer.files));
        }}
      >
        <span className="block text-sm font-medium text-gray-600">{hint}</span>
        <span className="mt-1 block text-xs text-gray-500">{detail}</span>
        <input
          type="file"
          className="sr-only"
          multiple={multiple}
          accept=".pdf,.jpg,.jpeg,.png,.docx"
          onChange={(event) => {
            onPick(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </label>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function FileList({
  files,
  onRemove,
}: {
  files: StoredFile[];
  onRemove: (pathname: string) => void;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="space-y-1.5">
      {files.map((file) => (
        <li
          key={file.pathname}
          className="flex items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2 text-sm"
        >
          <span className="min-w-0 break-all">{file.name}</span>
          <button
            type="button"
            onClick={() => onRemove(file.pathname)}
            className="shrink-0 text-xs text-red-600"
          >
            Remove
          </button>
        </li>
      ))}
    </ul>
  );
}
