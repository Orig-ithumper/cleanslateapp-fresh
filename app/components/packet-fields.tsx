"use client";

import SignaturePad from "./SignaturePad";
import {
  FELONY_REDUCTION_ONLY,
  OFFENSE_CODES,
  OFFENSE_TYPES,
  RESTITUTION_CHOICES,
  SAN_DIEGO_BRANCHES,
  SEALING_BASES,
  SERVER_ADDRESS_KINDS,
  SERVICE_METHODS,
  US_STATES,
  reliefChoicesFor,
  type ReliefChoice,
} from "../../lib/filing-contract";
import type { YesNo } from "../../lib/intake-validation";

const controlClass =
  "w-full min-w-0 rounded-md border border-gray-300 px-3 py-2 text-base";

export type OffenseDraft = {
  id: string;
  code: string;
  section: string;
  offenseType: string;
  description: string;
};

export type AgencyDraft = {
  id: string;
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
};

export type PacketFormState = {
  mailingStreet: string;
  mailingCity: string;
  mailingState: string;
  mailingZip: string;
  alias: string;
  driverLicense: string;
  placeOfBirth: string;
  probationNumber: string;
  daCaseNumber: string;
  convictionDate: string;
  courtBranch: string;
  offenses: OffenseDraft[];
  reliefStatute: string;
  reliefBasis: string;
  interestsOfJusticeExplanation: string;
  reduceToMisdemeanor: YesNo;
  reduceToInfraction: YesNo;
  arrestDate: string;
  arrestLocation: string;
  arrestAgency: string;
  arrestReportNumber: string;
  arrestOffenses: string;
  prosecutorFiled: YesNo;
  prosecutorCharges: string;
  sealingBasis: string;
  earlyTerminationReasons: string;
  probationStartDate: string;
  probationLength: string;
  restitution: string;
  noNewOffenses: YesNo;
  employment: string;
  education: string;
  serverName: string;
  serverStreet: string;
  serverCity: string;
  serverState: string;
  serverZip: string;
  serverAddressKind: string;
  serviceMethod: string;
  serviceDate: string;
  serviceCity: string;
  serviceState: string;
  agencies: AgencyDraft[];
};

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function emptyOffense(): OffenseDraft {
  return { id: newId(), code: "", section: "", offenseType: "", description: "" };
}

export function emptyAgency(): AgencyDraft {
  return { id: newId(), name: "", street: "", city: "", state: "CA", zip: "" };
}

export function emptyPacket(): PacketFormState {
  return {
    mailingStreet: "",
    mailingCity: "",
    mailingState: "CA",
    mailingZip: "",
    alias: "",
    driverLicense: "",
    placeOfBirth: "",
    probationNumber: "",
    daCaseNumber: "",
    convictionDate: "",
    courtBranch: "",
    offenses: [emptyOffense()],
    reliefStatute: "",
    reliefBasis: "",
    interestsOfJusticeExplanation: "",
    reduceToMisdemeanor: "",
    reduceToInfraction: "",
    arrestDate: "",
    arrestLocation: "",
    arrestAgency: "",
    arrestReportNumber: "",
    arrestOffenses: "",
    prosecutorFiled: "",
    prosecutorCharges: "",
    sealingBasis: "",
    earlyTerminationReasons: "",
    probationStartDate: "",
    probationLength: "",
    restitution: "",
    noNewOffenses: "",
    employment: "",
    education: "",
    serverName: "",
    serverStreet: "",
    serverCity: "",
    serverState: "CA",
    serverZip: "",
    serverAddressKind: "",
    serviceMethod: "",
    serviceDate: "",
    serviceCity: "",
    serviceState: "",
    agencies: [],
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asText(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function asYesNo(value: unknown): YesNo {
  return value === "yes" || value === "no" ? value : "";
}

export function packetFromUnknown(value: unknown): PacketFormState {
  const base = emptyPacket();
  const record = asRecord(value);
  if (!record) return base;
  const mailing = asRecord(record.mailingAddress);
  const offenses = Array.isArray(record.offenses)
    ? record.offenses.slice(0, 5).flatMap((item) => {
        const row = asRecord(item);
        if (!row) return [];
        return [
          {
            id: asText(row.id, 80) || newId(),
            code: asText(row.code, 40),
            section: asText(row.section, 40),
            offenseType: asText(row.offenseType, 40),
            description: asText(row.description, 200),
          },
        ];
      })
    : [];
  const agencies = Array.isArray(record.agencies)
    ? record.agencies
    : Array.isArray(record.serviceAgencies)
      ? record.serviceAgencies
      : [];
  return {
    ...base,
    mailingStreet: asText(record.mailingStreet ?? mailing?.street, 120),
    mailingCity: asText(record.mailingCity ?? mailing?.city, 60),
    mailingState: asText(record.mailingState ?? mailing?.state, 2) || "CA",
    mailingZip: asText(record.mailingZip ?? mailing?.zip, 10),
    alias: asText(record.alias, 120),
    driverLicense: asText(record.driverLicense, 20),
    placeOfBirth: asText(record.placeOfBirth, 80),
    probationNumber: asText(record.probationNumber, 40),
    daCaseNumber: asText(record.daCaseNumber, 40),
    convictionDate: asText(record.convictionDate, 10),
    courtBranch: asText(record.courtBranch, 80),
    offenses: offenses.length ? offenses : [emptyOffense()],
    reliefStatute: asText(record.reliefStatute, 20),
    reliefBasis: asText(record.reliefBasis, 40),
    interestsOfJusticeExplanation: asText(record.interestsOfJusticeExplanation, 1500),
    reduceToMisdemeanor: asYesNo(record.reduceToMisdemeanor),
    reduceToInfraction: asYesNo(record.reduceToInfraction),
    arrestDate: asText(record.arrestDate, 10),
    arrestLocation: asText(record.arrestLocation, 120),
    arrestAgency: asText(record.arrestAgency, 120),
    arrestReportNumber: asText(record.arrestReportNumber, 40),
    arrestOffenses: asText(record.arrestOffenses, 500),
    prosecutorFiled: asYesNo(record.prosecutorFiled),
    prosecutorCharges: asText(record.prosecutorCharges, 500),
    sealingBasis: asText(record.sealingBasis, 40),
    earlyTerminationReasons: asText(record.earlyTerminationReasons, 2000),
    probationStartDate: asText(record.probationStartDate, 10),
    probationLength: asText(record.probationLength, 80),
    restitution: asText(record.restitution, 20),
    noNewOffenses: asYesNo(record.noNewOffenses),
    employment: asText(record.employment, 500),
    education: asText(record.education, 500),
    serverName: asText(record.serverName, 120),
    serverStreet: asText(record.serverStreet, 120),
    serverCity: asText(record.serverCity, 60),
    serverState: asText(record.serverState, 2) || "CA",
    serverZip: asText(record.serverZip, 10),
    serverAddressKind: asText(record.serverAddressKind, 20),
    serviceMethod: asText(record.serviceMethod, 20),
    serviceDate: asText(record.serviceDate, 10),
    serviceCity: asText(record.serviceCity, 60),
    serviceState: asText(record.serviceState, 2),
    agencies: agencies.slice(0, 4).flatMap((item) => {
      const row = asRecord(item);
      if (!row) return [];
      const address = asRecord(row.address);
      return [
        {
          id: asText(row.id, 80) || newId(),
          name: asText(row.name, 120),
          street: asText(row.street ?? address?.street, 120),
          city: asText(row.city ?? address?.city, 60),
          state: asText(row.state ?? address?.state, 2) || "CA",
          zip: asText(row.zip ?? address?.zip, 10),
        },
      ];
    }),
  };
}

export function packetPayload(packet: PacketFormState) {
  return {
    mailingAddress: {
      street: packet.mailingStreet,
      city: packet.mailingCity,
      state: packet.mailingState,
      zip: packet.mailingZip,
    },
    alias: packet.alias,
    driverLicense: packet.driverLicense,
    placeOfBirth: packet.placeOfBirth,
    probationNumber: packet.probationNumber,
    daCaseNumber: packet.daCaseNumber,
    convictionDate: packet.convictionDate,
    courtBranch: packet.courtBranch,
    offenses: packet.offenses.map(({ code, section, offenseType, description }) => ({
      code,
      section,
      offenseType,
      description,
    })),
    reliefStatute: packet.reliefStatute,
    reliefBasis: packet.reliefBasis,
    interestsOfJusticeExplanation: packet.interestsOfJusticeExplanation,
    reduceToMisdemeanor: packet.reduceToMisdemeanor,
    reduceToInfraction: packet.reduceToInfraction,
    arrestDate: packet.arrestDate,
    arrestLocation: packet.arrestLocation,
    arrestAgency: packet.arrestAgency,
    arrestReportNumber: packet.arrestReportNumber,
    arrestOffenses: packet.arrestOffenses,
    prosecutorFiled: packet.prosecutorFiled,
    prosecutorCharges: packet.prosecutorCharges,
    sealingBasis: packet.sealingBasis,
    earlyTerminationReasons: packet.earlyTerminationReasons,
    probationStartDate: packet.probationStartDate,
    probationLength: packet.probationLength,
    restitution: packet.restitution,
    noNewOffenses: packet.noNewOffenses,
    employment: packet.employment,
    education: packet.education,
    serverName: packet.serverName,
    serverStreet: packet.serverStreet,
    serverCity: packet.serverCity,
    serverState: packet.serverState,
    serverZip: packet.serverZip,
    serverAddressKind: packet.serverAddressKind,
    serviceMethod: packet.serviceMethod,
    serviceDate: packet.serviceDate,
    serviceCity: packet.serviceCity,
    serviceState: packet.serviceState,
    serviceAgencies: packet.agencies.map(({ name, street, city, state, zip }) => ({
      name,
      address: { street, city, state, zip },
    })),
  };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-red-600">
      {message}
    </p>
  );
}

function FieldWarning({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-amber-800" role="status">
      {message}
    </p>
  );
}

function Help({ id, children }: { id?: string; children: string }) {
  return (
    <p id={id} className="mb-2 text-xs text-gray-600">
      {children}
    </p>
  );
}

function Label({ htmlFor, children }: { htmlFor: string; children: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-gray-800">
      {children}
    </label>
  );
}

type PacketProps = {
  packet: PacketFormState;
  errors: Partial<Record<string, string>>;
  onChange: (patch: Partial<PacketFormState>) => void;
  inputBorder: (key: string) => string;
};

export function MailingFields({ packet, errors, onChange, inputBorder }: PacketProps) {
  return (
    <fieldset id="mailingAddress" className="space-y-4">
      <legend className="text-sm font-semibold text-gray-800">Mailing address *</legend>
      <Help>
        This is printed in the “party without attorney” box. Use the address where you get mail.
        We never ask for your full Social Security number.
      </Help>
      <div>
        <Label htmlFor="mailing-street">Street</Label>
        <input
          id="mailing-street"
          autoComplete="street-address"
          value={packet.mailingStreet}
          onChange={(event) => onChange({ mailingStreet: event.target.value })}
          className={inputBorder("mailingAddress")}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <Label htmlFor="mailing-city">City</Label>
          <input
            id="mailing-city"
            autoComplete="address-level2"
            value={packet.mailingCity}
            onChange={(event) => onChange({ mailingCity: event.target.value })}
            className={inputBorder("mailingAddress")}
          />
        </div>
        <div>
          <Label htmlFor="mailing-state">State</Label>
          <select
            id="mailing-state"
            autoComplete="address-level1"
            value={packet.mailingState}
            onChange={(event) => onChange({ mailingState: event.target.value })}
            className={inputBorder("mailingAddress")}
          >
            {US_STATES.map(([code, name]) => (
              <option key={code} value={code}>
                {code} — {name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="mailing-zip">ZIP code</Label>
          <input
            id="mailing-zip"
            inputMode="numeric"
            autoComplete="postal-code"
            value={packet.mailingZip}
            onChange={(event) => onChange({ mailingZip: event.target.value })}
            className={inputBorder("mailingAddress")}
          />
        </div>
      </div>
      <FieldError id="mailingAddress-error" message={errors.mailingAddress} />
      <div className="space-y-3 rounded-md bg-gray-50 p-3">
        <p className="text-sm font-medium text-gray-800">
          A few courts ask for these <span className="font-normal text-gray-500">(optional)</span>
        </p>
        <Help>Leave a box blank if you do not have it. Do not enter a Social Security number.</Help>
        <div>
          <Label htmlFor="alias">Other names you have used</Label>
          <input
            id="alias"
            value={packet.alias}
            onChange={(event) => onChange({ alias: event.target.value })}
            className={inputBorder("alias")}
          />
          <FieldError id="alias-error" message={errors.alias} />
        </div>
        <div>
          <Label htmlFor="driver-license">Driver license number</Label>
          <input
            id="driver-license"
            autoComplete="off"
            value={packet.driverLicense}
            onChange={(event) => onChange({ driverLicense: event.target.value })}
            className={inputBorder("driverLicense")}
          />
          <FieldError id="driverLicense-error" message={errors.driverLicense} />
        </div>
        <div>
          <Label htmlFor="place-of-birth">Place of birth</Label>
          <input
            id="place-of-birth"
            value={packet.placeOfBirth}
            onChange={(event) => onChange({ placeOfBirth: event.target.value })}
            className={inputBorder("placeOfBirth")}
          />
          <FieldError id="placeOfBirth-error" message={errors.placeOfBirth} />
        </div>
      </div>
    </fieldset>
  );
}

export function OffenseEditor({
  offenses,
  errors,
  onChange,
  inputBorder,
  required,
}: {
  offenses: OffenseDraft[];
  errors?: string;
  onChange: (offenses: OffenseDraft[]) => void;
  inputBorder: string;
  required: boolean;
}) {
  function patch(id: string, partial: Partial<OffenseDraft>) {
    onChange(offenses.map((row) => (row.id === id ? { ...row, ...partial } : row)));
  }
  return (
    <div id="offenses" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-800">
          Code and section {required ? "*" : ""}
        </h3>
        <button
          type="button"
          onClick={() => {
            if (offenses.length >= 5) return;
            onChange([...offenses, emptyOffense()]);
          }}
          className="rounded-lg border border-green-600 px-3 py-1.5 text-xs font-medium text-green-700"
        >
          Add another
        </button>
      </div>
      <Help>
        {required
          ? "Example: Penal Code 484(a). The court form has room for five."
          : "Optional for an arrest with no conviction. Add a code section if you know it."}
      </Help>
      {offenses.map((offense, index) => (
        <div key={offense.id} className="space-y-3 rounded-xl bg-gray-50 p-4">
          <label className="block text-xs font-medium text-gray-700" htmlFor={`offense-code-${offense.id}`}>
            Code {index + 1}
          </label>
          <select
            id={`offense-code-${offense.id}`}
            value={offense.code}
            onChange={(event) => patch(offense.id, { code: event.target.value })}
            className={inputBorder}
          >
            <option value="">Select a code</option>
            {OFFENSE_CODES.map((code) => (
              <option key={code.value} value={code.value}>
                {code.label}
              </option>
            ))}
          </select>
          <label className="block text-xs font-medium text-gray-700" htmlFor={`offense-section-${offense.id}`}>
            Section
          </label>
          <input
            id={`offense-section-${offense.id}`}
            placeholder="484(a)"
            value={offense.section}
            onChange={(event) => patch(offense.id, { section: event.target.value })}
            className={inputBorder}
          />
          <label className="block text-xs font-medium text-gray-700" htmlFor={`offense-type-${offense.id}`}>
            Misdemeanor, felony, or infraction
          </label>
          <select
            id={`offense-type-${offense.id}`}
            value={offense.offenseType}
            onChange={(event) => patch(offense.id, { offenseType: event.target.value })}
            className={inputBorder}
          >
            <option value="">Select</option>
            {OFFENSE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
          <label className="block text-xs font-medium text-gray-700" htmlFor={`offense-note-${offense.id}`}>
            Short description (optional)
          </label>
          <input
            id={`offense-note-${offense.id}`}
            value={offense.description}
            onChange={(event) => patch(offense.id, { description: event.target.value })}
            className={inputBorder}
          />
          {offenses.length > 1 ? (
            <button
              type="button"
              onClick={() => onChange(offenses.filter((row) => row.id !== offense.id))}
              className="text-xs text-red-600"
            >
              Remove
            </button>
          ) : null}
        </div>
      ))}
      <FieldError id="offenses-error" message={errors} />
    </div>
  );
}

export function CasePacketFields({
  packet,
  errors,
  onChange,
  inputBorder,
  serviceType,
  recordType,
  countyConviction,
  countyFiling,
  caseNumberWarning,
}: PacketProps & {
  serviceType: string;
  recordType: string;
  countyConviction: string;
  countyFiling: string;
  caseNumberWarning?: string;
}) {
  const sealing = serviceType === "Record Sealing";
  const askReduction = serviceType === "Felony Reduction (17(b))" || recordType === "Felony";
  const showBranchText =
    countyConviction && countyConviction !== "San Diego" && countyConviction !== countyFiling;
  return (
    <div className="space-y-5">
      <FieldWarning id="caseNumber-warning" message={caseNumberWarning} />
      {countyConviction === "San Diego" ? (
        <div id="courtBranch">
          <Label htmlFor="court-branch">San Diego courthouse *</Label>
          <Help id="court-branch-help">
            The local petition has a checkbox for the courthouse that handled the case.
          </Help>
          <select
            id="court-branch"
            value={packet.courtBranch}
            onChange={(event) => onChange({ courtBranch: event.target.value })}
            aria-describedby="court-branch-help"
            className={inputBorder("courtBranch")}
          >
            <option value="">Select a courthouse</option>
            {SAN_DIEGO_BRANCHES.map((branch) => (
              <option key={branch.value} value={branch.value}>
                {branch.label}
              </option>
            ))}
          </select>
          <FieldError id="courtBranch-error" message={errors.courtBranch} />
        </div>
      ) : null}
      {showBranchText ? (
        <div id="courtBranch">
          <Label htmlFor="court-branch">Courthouse or branch</Label>
          <Help>
            Only if the county of conviction has more than one courthouse and it is not the county
            where you are filing. Leave this blank if you are not sure.
          </Help>
          <input
            id="court-branch"
            value={packet.courtBranch}
            onChange={(event) => onChange({ courtBranch: event.target.value })}
            className={inputBorder("courtBranch")}
          />
          <FieldError id="courtBranch-error" message={errors.courtBranch} />
        </div>
      ) : null}
      {sealing ? null : (
        <div id="convictionDate">
          <Label htmlFor="conviction-date">Date of conviction *</Label>
          <Help id="conviction-help">Use the date on the minute order or docket, not the arrest date.</Help>
          <input
            id="conviction-date"
            type="date"
            value={packet.convictionDate}
            onChange={(event) => onChange({ convictionDate: event.target.value })}
            aria-describedby="conviction-help"
            className={inputBorder("convictionDate")}
          />
          <FieldError id="convictionDate-error" message={errors.convictionDate} />
        </div>
      )}
      <OffenseEditor
        offenses={packet.offenses}
        errors={errors.offenses}
        onChange={(offenses) => onChange({ offenses })}
        inputBorder={inputBorder("offenses")}
        required={!sealing}
      />
      {askReduction ? (
        <div className="space-y-4">
          <div id="reduceToMisdemeanor">
            <YesNoRow
              label="Ask the court to reduce a felony to a misdemeanor? *"
              value={packet.reduceToMisdemeanor}
              onChange={(reduceToMisdemeanor) => onChange({ reduceToMisdemeanor })}
              error={errors.reduceToMisdemeanor}
            />
          </div>
          <div id="reduceToInfraction">
            <YesNoRow
              label="Ask the court to reduce it to an infraction? *"
              value={packet.reduceToInfraction}
              onChange={(reduceToInfraction) => onChange({ reduceToInfraction })}
              error={errors.reduceToInfraction}
            />
          </div>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div id="probationNumber">
          <Label htmlFor="probation-number">Probation number (optional)</Label>
          <input
            id="probation-number"
            value={packet.probationNumber}
            onChange={(event) => onChange({ probationNumber: event.target.value })}
            className={inputBorder("probationNumber")}
          />
          <FieldError id="probationNumber-error" message={errors.probationNumber} />
        </div>
        <div id="daCaseNumber">
          <Label htmlFor="da-case-number">District attorney case number (optional)</Label>
          <input
            id="da-case-number"
            value={packet.daCaseNumber}
            onChange={(event) => onChange({ daCaseNumber: event.target.value })}
            className={inputBorder("daCaseNumber")}
          />
          <FieldError id="daCaseNumber-error" message={errors.daCaseNumber} />
        </div>
      </div>
    </div>
  );
}

function choiceValue(choice: ReliefChoice): string {
  return `${choice.statute}|${choice.basis}`;
}

export function RequestFields({
  packet,
  errors,
  onChange,
  inputBorder,
  serviceType,
}: PacketProps & { serviceType: string }) {
  const choices = reliefChoicesFor(serviceType);
  const selected = choices.find(
    (choice) => choice.statute === packet.reliefStatute && choice.basis === packet.reliefBasis
  );
  const sealing = serviceType === "Record Sealing";
  const early = serviceType === "Early Termination of Probation";
  const showExplanation = Boolean(selected?.needsExplanation);
  return (
    <div className="space-y-5">
      {choices.length > 0 ? (
        <div id="reliefStatute">
          <Label htmlFor="relief-choice">What are you asking the court to do? *</Label>
          <Help id="relief-help">
            Pick the sentence that matches your case. It checks the matching box on the court form.
          </Help>
          <select
            id="relief-choice"
            value={selected ? choiceValue(selected) : ""}
            onChange={(event) => {
              const [statute, basis = ""] = event.target.value.split("|");
              onChange({ reliefStatute: statute, reliefBasis: basis });
            }}
            aria-describedby="relief-help"
            className={inputBorder("reliefStatute")}
          >
            <option value="">Choose one</option>
            {choices.map((choice) => (
              <option key={choiceValue(choice)} value={choiceValue(choice)}>
                {choice.label}
              </option>
            ))}
          </select>
          {selected ? <p className="mt-2 text-sm text-gray-700">{selected.label}</p> : null}
          <FieldError id="reliefStatute-error" message={errors.reliefStatute} />
          {serviceType === "Felony Reduction (17(b))" ? (
            <p className="mt-2 text-xs text-gray-600">
              Choosing a dismissal still asks for the felony reduction. “{FELONY_REDUCTION_ONLY.label}”{" "}
              leaves the dismissal boxes blank.
            </p>
          ) : null}
        </div>
      ) : null}
      {sealing ? (
        <fieldset id="sealingBasis" className="space-y-2">
          <legend className="text-sm font-medium text-gray-800">How should the court seal this arrest? *</legend>
          {SEALING_BASES.map((option) => (
            <label key={option.value} className="flex items-start gap-3 text-sm text-gray-800">
              <input
                type="radio"
                name="sealingBasis"
                value={option.value}
                checked={packet.sealingBasis === option.value}
                onChange={() => onChange({ sealingBasis: option.value })}
                className="mt-1"
              />
              <span>{option.label}</span>
            </label>
          ))}
          <FieldError id="sealingBasis-error" message={errors.sealingBasis} />
        </fieldset>
      ) : null}
      {sealing ? (
        <div className="space-y-4">
          <div id="arrestDate">
            <Label htmlFor="arrest-date">Date of arrest *</Label>
            <input
              id="arrest-date"
              type="date"
              value={packet.arrestDate}
              onChange={(event) => onChange({ arrestDate: event.target.value })}
              className={inputBorder("arrestDate")}
            />
            <FieldError id="arrestDate-error" message={errors.arrestDate} />
          </div>
          <div id="arrestLocation">
            <Label htmlFor="arrest-location">City and county of the arrest *</Label>
            <input
              id="arrest-location"
              value={packet.arrestLocation}
              onChange={(event) => onChange({ arrestLocation: event.target.value })}
              className={inputBorder("arrestLocation")}
            />
            <FieldError id="arrestLocation-error" message={errors.arrestLocation} />
          </div>
          <div id="arrestAgency">
            <Label htmlFor="arrest-agency">Arresting agency *</Label>
            <input
              id="arrest-agency"
              placeholder="Example Police Department"
              value={packet.arrestAgency}
              onChange={(event) => onChange({ arrestAgency: event.target.value })}
              className={inputBorder("arrestAgency")}
            />
            <FieldError id="arrestAgency-error" message={errors.arrestAgency} />
          </div>
          <div id="arrestReportNumber">
            <Label htmlFor="arrest-report">Police report number</Label>
            <input
              id="arrest-report"
              value={packet.arrestReportNumber}
              onChange={(event) => onChange({ arrestReportNumber: event.target.value })}
              className={inputBorder("arrestReportNumber")}
            />
            <FieldWarning
              id="arrestReport-warning"
              message={
                packet.arrestReportNumber.trim()
                  ? undefined
                  : "The report number helps the court find the arrest. You can continue without it."
              }
            />
            <FieldError id="arrestReportNumber-error" message={errors.arrestReportNumber} />
          </div>
          <div id="arrestOffenses">
            <Label htmlFor="arrest-offenses">What were you arrested for? *</Label>
            <textarea
              id="arrest-offenses"
              value={packet.arrestOffenses}
              onChange={(event) => onChange({ arrestOffenses: event.target.value })}
              className={`${inputBorder("arrestOffenses")} min-h-[90px]`}
            />
            <FieldError id="arrestOffenses-error" message={errors.arrestOffenses} />
          </div>
          <div id="prosecutorFiled">
            <YesNoRow
              label="Did the prosecutor file charges? *"
              value={packet.prosecutorFiled}
              onChange={(prosecutorFiled) => onChange({ prosecutorFiled })}
              error={errors.prosecutorFiled}
            />
          </div>
          {packet.prosecutorFiled === "yes" ? (
            <div id="prosecutorCharges">
              <Label htmlFor="prosecutor-charges">Charges the prosecutor filed *</Label>
              <textarea
                id="prosecutor-charges"
                value={packet.prosecutorCharges}
                onChange={(event) => onChange({ prosecutorCharges: event.target.value })}
                className={`${inputBorder("prosecutorCharges")} min-h-[90px]`}
              />
              <FieldError id="prosecutorCharges-error" message={errors.prosecutorCharges} />
            </div>
          ) : null}
        </div>
      ) : null}
      {early ? (
        <div className="space-y-4">
          <p className="text-sm text-gray-700">
            These facts are printed in the request to end probation early. Write what is true for you.
          </p>
          <div id="earlyTerminationReasons">
            <Label htmlFor="early-reasons">Why are you asking to end probation early? *</Label>
            <textarea
              id="early-reasons"
              value={packet.earlyTerminationReasons}
              onChange={(event) => onChange({ earlyTerminationReasons: event.target.value })}
              className={`${inputBorder("earlyTerminationReasons")} min-h-[120px]`}
            />
            <FieldError id="earlyTerminationReasons-error" message={errors.earlyTerminationReasons} />
          </div>
          <div id="probationStartDate">
            <Label htmlFor="probation-start">Date probation started (optional)</Label>
            <input
              id="probation-start"
              type="date"
              value={packet.probationStartDate}
              onChange={(event) => onChange({ probationStartDate: event.target.value })}
              className={inputBorder("probationStartDate")}
            />
            <FieldError id="probationStartDate-error" message={errors.probationStartDate} />
          </div>
          <div id="probationLength">
            <Label htmlFor="probation-length">How long was probation? (optional)</Label>
            <input
              id="probation-length"
              placeholder="2 years"
              value={packet.probationLength}
              onChange={(event) => onChange({ probationLength: event.target.value })}
              className={inputBorder("probationLength")}
            />
            <FieldError id="probationLength-error" message={errors.probationLength} />
          </div>
          <div id="restitution">
            <Label htmlFor="restitution">Restitution (optional)</Label>
            <select
              id="restitution"
              value={packet.restitution}
              onChange={(event) => onChange({ restitution: event.target.value })}
              className={inputBorder("restitution")}
            >
              <option value="">Select if you want this on the form</option>
              {RESTITUTION_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
            <FieldError id="restitution-error" message={errors.restitution} />
          </div>
          <div id="noNewOffenses">
            <YesNoRow
              label="Have you stayed free of new convictions while on probation?"
              value={packet.noNewOffenses}
              onChange={(noNewOffenses) => onChange({ noNewOffenses })}
              error={errors.noNewOffenses}
            />
          </div>
          <div id="employment">
            <Label htmlFor="employment">Work and support (optional)</Label>
            <textarea
              id="employment"
              value={packet.employment}
              onChange={(event) => onChange({ employment: event.target.value })}
              className={`${inputBorder("employment")} min-h-[80px]`}
            />
            <FieldError id="employment-error" message={errors.employment} />
          </div>
          <div id="education">
            <Label htmlFor="education">School or training (optional)</Label>
            <textarea
              id="education"
              value={packet.education}
              onChange={(event) => onChange({ education: event.target.value })}
              className={`${inputBorder("education")} min-h-[80px]`}
            />
            <FieldError id="education-error" message={errors.education} />
          </div>
        </div>
      ) : null}
      {showExplanation || selected?.needsExplanation ? (
        <div id="interestsOfJusticeExplanation">
          <Label htmlFor="relief-explanation">Short explanation for the court *</Label>
          <textarea
            id="relief-explanation"
            value={packet.interestsOfJusticeExplanation}
            onChange={(event) => onChange({ interestsOfJusticeExplanation: event.target.value })}
            className={`${inputBorder("interestsOfJusticeExplanation")} min-h-[100px]`}
          />
          <FieldError
            id="interestsOfJusticeExplanation-error"
            message={errors.interestsOfJusticeExplanation}
          />
        </div>
      ) : null}
      {sealing && packet.sealingBasis === "interests_of_justice" ? (
        <div id="interestsOfJusticeExplanation">
          <Label htmlFor="seal-explanation">Why is sealing in the interests of justice? *</Label>
          <textarea
            id="seal-explanation"
            value={packet.interestsOfJusticeExplanation}
            onChange={(event) => onChange({ interestsOfJusticeExplanation: event.target.value })}
            className={`${inputBorder("interestsOfJusticeExplanation")} min-h-[100px]`}
          />
          <FieldError
            id="interestsOfJusticeExplanation-error"
            message={errors.interestsOfJusticeExplanation}
          />
        </div>
      ) : null}
    </div>
  );
}

export function ServerFields({
  packet,
  errors,
  onChange,
  inputBorder,
  serverSignature,
  onSignature,
  serviceDateWarning,
}: PacketProps & {
  serverSignature: string | null;
  onSignature: (value: string | null) => void;
  serviceDateWarning?: string;
}) {
  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-700">
        Someone 18 or older, other than you, has to mail or deliver the papers and sign the proof of
        service. This is not your signature.
      </p>
      <div id="serverName">
        <Label htmlFor="server-name">Full name of the person who will mail the papers *</Label>
        <input
          id="server-name"
          autoComplete="name"
          value={packet.serverName}
          onChange={(event) => onChange({ serverName: event.target.value })}
          className={inputBorder("serverName")}
        />
        <FieldError id="serverName-error" message={errors.serverName} />
      </div>
      <fieldset id="serverAddress" className="space-y-3">
        <legend className="text-sm font-medium text-gray-800">Their mailing address *</legend>
        <input
          aria-label="Street of the person who will mail the papers"
          autoComplete="street-address"
          placeholder="Street"
          value={packet.serverStreet}
          onChange={(event) => onChange({ serverStreet: event.target.value })}
          className={inputBorder("serverAddress")}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            aria-label="City of the person who will mail the papers"
            placeholder="City"
            value={packet.serverCity}
            onChange={(event) => onChange({ serverCity: event.target.value })}
            className={inputBorder("serverAddress")}
          />
          <select
            aria-label="State of the person who will mail the papers"
            value={packet.serverState}
            onChange={(event) => onChange({ serverState: event.target.value })}
            className={inputBorder("serverAddress")}
          >
            {US_STATES.map(([code, name]) => (
              <option key={code} value={code}>
                {code} — {name}
              </option>
            ))}
          </select>
          <input
            aria-label="ZIP code of the person who will mail the papers"
            inputMode="numeric"
            placeholder="ZIP"
            value={packet.serverZip}
            onChange={(event) => onChange({ serverZip: event.target.value })}
            className={inputBorder("serverAddress")}
          />
        </div>
        <FieldError id="serverAddress-error" message={errors.serverAddress} />
      </fieldset>
      <fieldset id="serverAddressKind" className="space-y-2">
        <legend className="text-sm font-medium text-gray-800">Is that a home or a business? *</legend>
        {SERVER_ADDRESS_KINDS.map((option) => (
          <label key={option.value} className="flex items-center gap-3 text-sm text-gray-800">
            <input
              type="radio"
              name="serverAddressKind"
              value={option.value}
              checked={packet.serverAddressKind === option.value}
              onChange={() => onChange({ serverAddressKind: option.value })}
            />
            {option.label}
          </label>
        ))}
        <FieldError id="serverAddressKind-error" message={errors.serverAddressKind} />
      </fieldset>
      <fieldset id="serviceMethod" className="space-y-2">
        <legend className="text-sm font-medium text-gray-800">How will they send the papers? *</legend>
        {SERVICE_METHODS.map((option) => (
          <label key={option.value} className="flex items-center gap-3 text-sm text-gray-800">
            <input
              type="radio"
              name="serviceMethod"
              value={option.value}
              checked={packet.serviceMethod === option.value}
              onChange={() => onChange({ serviceMethod: option.value })}
            />
            {option.label}
          </label>
        ))}
        <FieldError id="serviceMethod-error" message={errors.serviceMethod} />
      </fieldset>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div id="serviceCity">
          <Label htmlFor="service-city">City where they will mail or deliver (optional)</Label>
          <input
            id="service-city"
            value={packet.serviceCity}
            onChange={(event) => onChange({ serviceCity: event.target.value })}
            className={inputBorder("serviceCity")}
          />
          <Help>Leave blank to use that person&apos;s city and state.</Help>
          <FieldError id="serviceCity-error" message={errors.serviceCity} />
        </div>
        <div>
          <Label htmlFor="service-state">State</Label>
          <select
            id="service-state"
            value={packet.serviceState}
            onChange={(event) => onChange({ serviceState: event.target.value })}
            className={inputBorder("serviceCity")}
          >
            <option value="">Same as the mailer</option>
            {US_STATES.map(([code, name]) => (
              <option key={code} value={code}>
                {code} — {name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div id="serviceDate">
        <Label htmlFor="service-date">Date the papers were mailed (optional)</Label>
        <input
          id="service-date"
          type="date"
          value={packet.serviceDate}
          onChange={(event) => onChange({ serviceDate: event.target.value })}
          className={inputBorder("serviceDate")}
        />
        <FieldWarning id="serviceDate-warning" message={serviceDateWarning} />
        <FieldError id="serviceDate-error" message={errors.serviceDate} />
      </div>
      <AgencyList
        agencies={packet.agencies}
        error={errors.serviceAgencies}
        onChange={(agencies) => onChange({ agencies })}
        inputBorder={inputBorder("serviceAgencies")}
      />
      <div id="serverSignature">
        <h3 className="mb-1.5 text-sm font-medium text-gray-800">Signature of the person who will mail the papers *</h3>
        <p className="mb-3 text-sm text-gray-600">
          The person named above signs here with a finger or mouse. If they are not with you, finish
          this step with them before you pay. The drawing is not kept in this browser.
        </p>
        <SignaturePad value={serverSignature} onChange={onSignature} />
        <FieldError id="serverSignature-error" message={errors.serverSignature} />
      </div>
    </div>
  );
}

function AgencyList({
  agencies,
  error,
  onChange,
  inputBorder,
}: {
  agencies: AgencyDraft[];
  error?: string;
  onChange: (agencies: AgencyDraft[]) => void;
  inputBorder: string;
}) {
  return (
    <div id="serviceAgencies" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-800">Offices that should get a copy</h3>
        <button
          type="button"
          onClick={() => {
            if (agencies.length >= 4) return;
            onChange([...agencies, emptyAgency()]);
          }}
          className="rounded-lg border border-green-600 px-3 py-1.5 text-xs font-medium text-green-700"
        >
          Add an office
        </button>
      </div>
      <Help>
        Optional. If you leave this blank, the packet uses the prosecutor’s office already on file
        for the county, and the probation office when the case had probation. Do not guess an address.
      </Help>
      {agencies.map((agency, index) => (
        <div key={agency.id} className="space-y-2 rounded-xl bg-gray-50 p-4">
          <label className="block text-xs font-medium text-gray-700" htmlFor={`agency-name-${agency.id}`}>
            Office {index + 1} name
          </label>
          <input
            id={`agency-name-${agency.id}`}
            value={agency.name}
            onChange={(event) =>
              onChange(agencies.map((row) => (row.id === agency.id ? { ...row, name: event.target.value } : row)))
            }
            className={inputBorder}
          />
          <input
            aria-label={`Office ${index + 1} street`}
            placeholder="Street"
            value={agency.street}
            onChange={(event) =>
              onChange(agencies.map((row) => (row.id === agency.id ? { ...row, street: event.target.value } : row)))
            }
            className={inputBorder}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              aria-label={`Office ${index + 1} city`}
              placeholder="City"
              value={agency.city}
              onChange={(event) =>
                onChange(agencies.map((row) => (row.id === agency.id ? { ...row, city: event.target.value } : row)))
              }
              className={inputBorder}
            />
            <select
              aria-label={`Office ${index + 1} state`}
              value={agency.state}
              onChange={(event) =>
                onChange(agencies.map((row) => (row.id === agency.id ? { ...row, state: event.target.value } : row)))
              }
              className={inputBorder}
            >
              {US_STATES.map(([code, name]) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <input
              aria-label={`Office ${index + 1} ZIP`}
              placeholder="ZIP"
              value={agency.zip}
              onChange={(event) =>
                onChange(agencies.map((row) => (row.id === agency.id ? { ...row, zip: event.target.value } : row)))
              }
              className={inputBorder}
            />
          </div>
          <button
            type="button"
            onClick={() => onChange(agencies.filter((row) => row.id !== agency.id))}
            className="text-xs text-red-600"
          >
            Remove
          </button>
        </div>
      ))}
      <FieldError id="serviceAgencies-error" message={error} />
    </div>
  );
}

function YesNoRow({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: YesNo;
  onChange: (value: YesNo) => void;
  error?: string;
}) {
  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm text-gray-800">{label}</span>
        <div className="flex gap-2">
          {(["yes", "no"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={value === option}
              onClick={() => onChange(option)}
              className={
                "min-w-[70px] rounded-lg border-2 px-4 py-2 text-sm font-medium " +
                (value === option
                  ? "border-indigo-700 bg-indigo-50 text-indigo-800"
                  : "border-gray-200 bg-white text-gray-700")
              }
            >
              {option === "yes" ? "Yes" : "No"}
            </button>
          ))}
        </div>
      </div>
      <FieldError id={`${label}-error`} message={error} />
    </div>
  );
}
