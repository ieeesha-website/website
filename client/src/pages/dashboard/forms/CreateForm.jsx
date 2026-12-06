import React, { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  GripVertical,
  Check,
  Trash2,
  Loader2,
  ArrowLeft,
  Lock,
  Sparkles,
  Eye,
  MoreVertical,
  Plus,
  ChevronDown,
  Copy,
  ArrowUp,
  ArrowDown,
} from "lucide-react";

import { useCreateForm } from "../../../hooks/dashboard/forms/useCreateForm";
import { FIELD_TYPE_OPTIONS } from "../../../data/fieldTypes";
import { FORM_TYPE_OPTIONS } from "../../../data/formTypes";
import {
  templatesForCategory,
  fillSubject,
} from "../../../data/emailTemplates";

import SectionCard from "../../../components/ui/SectionCard";
import RequiredAsterisk from "../../../components/ui/RequiredAsterisk";
import ToggleSwitch from "../../../components/ui/ToggleSwitch";
import Modal from "../../../components/ui/Modal";
import EmailPreviewModal from "../../../components/dashboard/EmailPreviewModal";
import { isIdentityField } from "../../../utils/formIdentity";

const EMAIL_BODY_MAX = 5000;
const SUBMIT_DESTINATION = "__submit__";

const QUICK_TOKENS = [
  { label: "+name", token: "db-user[name]", hint: "The member's full name" },
  { label: "+email", token: "db-user[email]", hint: "The member's email" },
  { label: "+phone", token: "db-user[phone]", hint: "The member's phone" },
  { label: "+university", token: "db-user[university]", hint: "Their university" },
  { label: "+college", token: "db-user[college]", hint: "Their college" },
  { label: "+year", token: "db-user[yearOfStudy]", hint: "Their year of study" },
  { label: "+committee", token: "db-user[committee]", hint: "The committee they applied to" },
  { label: "+interests", token: "db-user[interests]", hint: "Their interests, comma separated" },
  { label: "+formTitle", token: "db-submissions[formTitle]", hint: "This form's title" },
  { label: "+formType", token: "db-submissions[formType]", hint: "This form's type" },
  { label: "+ticketCode", token: "db-submissions[ticketCode]", hint: "The submitter's ticket code" },
  { label: "+submittedAt", token: "db-submissions[submittedAt]", hint: "When they submitted" },
  {
    label: "+qrCode",
    token: "db-submissions[qrCode]",
    hint: "The ticket QR image, as an img tag",
    attendanceOnly: true,
  },
  {
    label: "+qrUrl",
    token: "db-submissions[qrUrl]",
    hint: "The raw QR image address",
    attendanceOnly: true,
  },
];

const tokenMatches = (query, label, token, hint) => {
  const q = query.trim().toLowerCase();

  if (!q) return true;

  return [label, token, hint || ""].some((value) =>
    value.toLowerCase().includes(q)
  );
};

const isChoiceType = (type) => type === "Dropdown" || type === "Checkbox";

const normalize = (value) => String(value || "").trim().toLowerCase();

const FIELD_INPUT_CLASS =
  "w-full h-[30px] rounded-[5px] border border-gray-200 dark:border-[#222938] bg-white dark:bg-[#121929] px-2.5 text-[11px] text-foreground dark:text-[#e8eaf0] placeholder:text-muted/60 focus:outline-none focus:border-[#0096ff] transition-colors";

const FIELD_SELECT_CLASS =
  "w-full h-[30px] appearance-none rounded-[5px] border border-gray-200 dark:border-[#202738] bg-white dark:bg-[#121929] pl-2.5 pr-7 text-[11px] text-foreground dark:text-[#e8eaf0] focus:outline-none focus:border-[#0096ff] transition-colors disabled:opacity-50 disabled:cursor-not-allowed";

/* -------------------------------------------------------------------------- */
/*                                  Field Row                                 */
/* -------------------------------------------------------------------------- */

function FieldRow({
  field,
  sectionIndex,
  index,
  sections,
  isExpanded,
  onToggleExpand,
  otherRoutingFieldLabel,
  updateFieldAt,
  removeFieldAt,
  dragIndex,
  setDragIndex,
  moveField,
  error,
}) {
  const isChoice = isChoiceType(field.type);
  const locked = isIdentityField(field);
  const routingOn = isChoice && Boolean(field.conditionalLogicEnabled);
  const expanded = isChoice && (isExpanded || routingOn || Boolean(error));
  const [menuOpen, setMenuOpen] = useState(false);

  const isDragging =
    dragIndex?.sectionIndex === sectionIndex &&
    dragIndex?.fieldIndex === index;

  const update = (patch) => updateFieldAt(sectionIndex, index, patch);

  const handleOptionChange = (optionIndex, value) => {
    const options = [...(field.options || [])];
    const oldValue = options[optionIndex];
    options[optionIndex] = value;

    const oldTrimmed = String(oldValue || "").trim();
    const newTrimmed = String(value || "").trim();

    const routes = (field.routes || [])
      .map((route) => {
        const routeOpt = String(route.option || "").trim();
        if (routeOpt === oldTrimmed) {
          return newTrimmed ? { ...route, option: value } : null;
        }
        return route;
      })
      .filter(Boolean);

    update({ options, routes });
  };

  const addOption = () => update({ options: [...(field.options || []), ""] });

  const removeOption = (optionIndex) => {
    const removedOption = String(field.options?.[optionIndex] || "").trim();

    update({
      options: (field.options || []).filter(
        (_, position) => position !== optionIndex
      ),
      routes: (field.routes || []).filter(
        (route) => String(route.option || "").trim() !== removedOption
      ),
    });
  };

  const updateRoute = (option, destination) => {
    const trimmed = String(option || "").trim();
    const routes = (field.routes || []).filter(
      (route) => normalize(route.option) !== normalize(trimmed)
    );
    if (destination && trimmed) {
      routes.push({ option: trimmed, goToSection: destination });
    }
    update({ routes });
  };

  const routeForOption = (option) => {
    const key = normalize(option);
    if (!key) return "";
    return (
      (field.routes || []).find((route) => normalize(route.option) === key)
        ?.goToSection || ""
    );
  };

  const handleTypeChange = (type) => {
    if (!isChoiceType(type)) {
      update({
        type,
        options: undefined,
        routes: [],
        conditionalLogicEnabled: false,
      });
      return;
    }
    const existing = field.options?.length ? field.options : ["Option 1"];
    update({
      type,
      options: existing,
      routes: field.routes || [],
      conditionalLogicEnabled: Boolean(field.conditionalLogicEnabled),
    });
    if (!isExpanded) {
      onToggleExpand(field.id, true);
    }
  };

  const handleToggleRouting = () => {
    setMenuOpen(false);

    if (!routingOn && otherRoutingFieldLabel) {
      toast.error(
        `Only one question per section can control navigation. Disable it on "${otherRoutingFieldLabel}" first.`
      );
      return;
    }

    const nextEnabled = !routingOn;
    update({
      conditionalLogicEnabled: nextEnabled,
      ...(nextEnabled ? {} : { routes: [] }),
    });

    if (nextEnabled) {
      onToggleExpand(field.id, true);
    }
  };

  const visibleOptions = field.options || [];
  const laterSections = sections
    .map((section, idx) => ({ section, idx }))
    .filter(({ idx }) => idx > sectionIndex);

  return (
    <div
      draggable={!locked}
      onDragStart={() => {
        if (!locked) setDragIndex({ sectionIndex, fieldIndex: index });
      }}
      onDragOver={(event) => {
        if (
          locked ||
          !dragIndex ||
          dragIndex.sectionIndex !== sectionIndex ||
          dragIndex.fieldIndex === index
        ) {
          return;
        }
        event.preventDefault();
        moveField(sectionIndex, dragIndex.fieldIndex, index);
        setDragIndex({ sectionIndex, fieldIndex: index });
      }}
      onDragEnd={() => setDragIndex(null)}
      className={`border-b transition-colors last:border-b-0 ${
        error
          ? "border-red-300 dark:border-red-800/60 bg-red-50/40 dark:bg-red-950/20"
          : "border-gray-200 dark:border-[#222938]"
      } ${isDragging ? "opacity-40" : ""}`}
    >
      {/* Main row */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2.5">
        {/* Col 1: Drag handle */}
        <div
          className={`w-[13px] shrink-0 flex items-center justify-center ${
            locked
              ? "text-muted/35 dark:text-[#444e63] cursor-default"
              : "text-muted/70 dark:text-[#636d83] cursor-grab"
          }`}
        >
          <GripVertical size={12} />
        </div>

        {/* Col 2: Question label input */}
        <div className="flex-1 min-w-[140px]">
          <input
            value={field.label || ""}
            onChange={(event) => update({ label: event.target.value })}
            onFocus={() => {
              if (isChoice && !expanded) {
                onToggleExpand(field.id, true);
              }
            }}
            placeholder="Question label"
            readOnly={locked}
            className={`${FIELD_INPUT_CLASS} ${
              locked ? "cursor-default opacity-90" : ""
            }`}
          />
        </div>

        {/* Col 3: Answer type select */}
        <div className="relative w-[116px] shrink-0">
          <select
            value={field.type}
            onChange={(event) => handleTypeChange(event.target.value)}
            disabled={locked}
            aria-label="Answer type"
            className={`${FIELD_SELECT_CLASS} ${
              locked ? "cursor-default opacity-90" : "cursor-pointer"
            }`}
          >
            {FIELD_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            size={12}
            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted dark:text-[#8a93a6]"
          />
        </div>

        {/* Col 4: Required state (Switch when expanded choice row, Pill badge otherwise) */}
        <div className="w-[48px] shrink-0 flex items-center justify-center">
          {expanded ? (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(field.required)}
              aria-label="Required question"
              title={field.required ? "Required" : "Optional"}
              onClick={() => update({ required: !field.required })}
              className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#0096ff]/40 ${
                field.required
                  ? "bg-[#0096ff]"
                  : "bg-gray-300 dark:bg-[#2a3346]"
              }`}
            >
              <span
                className={`inline-block h-[16px] w-[16px] transform rounded-full bg-white shadow-sm transition-transform ${
                  field.required ? "translate-x-[19px]" : "translate-x-[3px]"
                }`}
              />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => !locked && update({ required: !field.required })}
              disabled={locked}
              className={`inline-flex items-center justify-center h-[23px] px-2.5 rounded-[12px] border text-[10px] font-medium leading-none transition-colors ${
                field.required
                  ? "bg-emerald-500/15 dark:bg-[#17322e] border-emerald-500/30 dark:border-[#1c3b33] text-emerald-600 dark:text-[#35ce93]"
                  : "bg-gray-100 dark:bg-[#202634] border-gray-200 dark:border-[#2a3346] text-gray-500 dark:text-[#8a93a6]"
              } ${locked ? "cursor-default" : "cursor-pointer hover:opacity-85"}`}
            >
              {field.required ? "Yes" : "No"}
            </button>
          )}
        </div>

        {/* Col 5: Action column (Lock / More options menu for choice types / Trash) */}
        <div className="w-[18px] shrink-0 flex items-center justify-center">
          {locked ? (
            <span
              className="text-muted dark:text-[#6b7489]"
              title="Built-in required field"
            >
              <Lock size={13} />
            </span>
          ) : isChoice ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-label="More question options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="p-0.5 rounded text-muted dark:text-[#8a93a6] hover:text-foreground dark:hover:text-[#e8eaf0] transition-colors"
              >
                <MoreVertical size={15} />
              </button>

              {menuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close menu"
                    onClick={() => setMenuOpen(false)}
                    className="fixed inset-0 z-20 cursor-default"
                  />

                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1.5 z-30 w-[235px] rounded-[7px] border border-gray-200 dark:border-[#222938] bg-white dark:bg-[#191f2d] p-1.5 shadow-xl"
                  >
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={routingOn}
                      onClick={handleToggleRouting}
                      className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-foreground dark:text-[#e8eaf0] hover:bg-gray-100 dark:hover:bg-[#202634] transition-colors"
                    >
                      <span className="w-3.5 shrink-0 text-[#0096ff]">
                        {routingOn ? <Check size={12} /> : null}
                      </span>
                      <span>Go to section based on answer</span>
                    </button>

                    {!routingOn && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onToggleExpand(field.id, !expanded);
                        }}
                        className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-foreground dark:text-[#e8eaf0] hover:bg-gray-100 dark:hover:bg-[#202634] transition-colors"
                      >
                        <span className="w-3.5 shrink-0" />
                        <span>{expanded ? "Collapse options" : "Edit options"}</span>
                      </button>
                    )}

                    <div className="my-1 border-t border-gray-200 dark:border-[#222938]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        removeFieldAt(sectionIndex, index);
                      }}
                      className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                    >
                      <Trash2 size={12} className="shrink-0" />
                      <span>Delete question</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-muted dark:text-[#8a93a6] hover:bg-gray-100 dark:hover:bg-[#202634] transition-colors"
                    >
                      <span className="w-3.5 shrink-0" />
                      <span>Close menu</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => removeFieldAt(sectionIndex, index)}
              aria-label="Delete question"
              className="text-muted dark:text-[#6b7489] hover:text-red-500 transition-colors"
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Expanded Choice Options + Optional Answer-Based Section Routing */}
      {expanded && (
        <div className="pl-[34px] pr-[12px] pb-[12px]">
          <div className="flex flex-col gap-2">
            {routingOn && (
              <p className="text-[11px] font-medium text-[#0096ff] leading-[15px]">
                Go to section based on answer
              </p>
            )}

            {visibleOptions.map((option, optionIndex) => (
              <div
                key={`${field.id}-option-${optionIndex}`}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full"
              >
                <span className="w-4 text-right text-[11px] text-muted dark:text-[#8a93a6] shrink-0">
                  {optionIndex + 1}.
                </span>

                <input
                  value={option}
                  onChange={(event) =>
                    handleOptionChange(optionIndex, event.target.value)
                  }
                  placeholder={`Option ${optionIndex + 1}`}
                  className={`flex-1 min-w-[120px] ${FIELD_INPUT_CLASS}`}
                />

                {routingOn && (
                  <div className="relative w-full sm:w-[240px] shrink-0">
                    <select
                      value={routeForOption(option)}
                      onChange={(event) =>
                        updateRoute(option, event.target.value)
                      }
                      disabled={!String(option || "").trim()}
                      aria-label={`Destination for ${option || `option ${optionIndex + 1}`}`}
                      className={FIELD_SELECT_CLASS}
                    >
                      <option value="">Continue to next section</option>

                      {laterSections.map(({ section: target, idx }) => (
                        <option key={target.id} value={target.id}>
                          Go to section {idx + 1} ({target.title || `Section ${idx + 1}`})
                        </option>
                      ))}

                      <option value={SUBMIT_DESTINATION}>Submit form</option>
                    </select>
                    <ChevronDown
                      size={12}
                      className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted dark:text-[#8a93a6]"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => removeOption(optionIndex)}
                  aria-label="Remove option"
                  className="w-[18px] shrink-0 flex items-center justify-center text-muted dark:text-[#6b7489] hover:text-red-500 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addOption}
              className="inline-flex items-center gap-1.5 pl-6 py-1 text-[11px] font-medium text-[#0096ff] hover:text-[#33b5ff] transition-colors w-fit"
            >
              <Plus size={12} /> Add option
            </button>

            {routingOn && laterSections.length === 0 && (
              <p className="pl-6 text-[10px] text-muted dark:text-[#8a93a6]">
                Add another section above to route answers to a specific section, or choose Submit form.
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="px-3 pb-2.5 pl-[34px] text-[11px] text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Add Field Row                               */
/* -------------------------------------------------------------------------- */

function AddFieldRow({
  sectionIndex,
  addField,
  onFieldAdded,
  buttonLabel = "Add question",
}) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState("TextInput");
  const [editing, setEditing] = useState(false);

  const handleAdd = () => {
    if (!label.trim()) return;
    const newId = addField(sectionIndex, {
      label: label.trim(),
      type,
      required: false,
      ...(isChoiceType(type)
        ? { options: ["Option 1"], routes: [], conditionalLogicEnabled: false }
        : {}),
    });
    if (isChoiceType(type) && onFieldAdded) {
      onFieldAdded(newId);
    }
    setLabel("");
    setType("TextInput");
    setEditing(false);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAdd();
    } else if (event.key === "Escape") {
      setEditing(false);
    }
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="inline-flex items-center gap-1.5 px-1.5 py-1.5 text-[11px] font-medium text-[#0096ff] hover:text-[#33b5ff] transition-colors"
      >
        <Plus size={12} /> {buttonLabel}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 w-full">
      <input
        type="text"
        autoFocus
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="New question label"
        className={`flex-1 min-w-[140px] ${FIELD_INPUT_CLASS}`}
      />
      <div className="relative w-[116px] shrink-0">
        <select
          value={type}
          onChange={(event) => setType(event.target.value)}
          aria-label="New question type"
          className={FIELD_SELECT_CLASS}
        >
          {FIELD_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={12}
          className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted dark:text-[#8a93a6]"
        />
      </div>
      <button
        type="button"
        onClick={handleAdd}
        disabled={!label.trim()}
        aria-label={buttonLabel}
        className="inline-flex items-center justify-center gap-1 px-3 h-[30px] rounded-[5px] bg-[#0096ff] hover:bg-[#0084e0] text-white text-[11px] font-medium transition-colors disabled:opacity-40"
      >
        <Check size={12} /> Add
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="px-2 h-[30px] text-[11px] text-muted dark:text-[#8a93a6] hover:text-foreground transition-colors"
      >
        Cancel
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Create Form                                */
/* -------------------------------------------------------------------------- */

export default function CreateForm() {
  const navigate = useNavigate();

  const {
    formData,
    updateField,
    sections,
    fieldsList,
    updateSectionAt,
    removeSectionAt,
    duplicateSectionAt,
    moveSection,
    addSection,
    addField,
    updateFieldAt,
    removeFieldAt,
    moveField,
    handleSubmit,
    isSubmitting,
    errors,
  } = useCreateForm();

  const [dragIndex, setDragIndex] = useState(null);
  const [menuSectionId, setMenuSectionId] = useState(null);
  const [expandedFieldIds, setExpandedFieldIds] = useState(() => new Set());

  const handleToggleExpandField = (fieldId, forceValue) => {
    if (!fieldId) return;
    setExpandedFieldIds((prev) => {
      const next = new Set(prev);
      const shouldExpand =
        typeof forceValue === "boolean" ? forceValue : !next.has(fieldId);
      if (shouldExpand) {
        next.add(fieldId);
      } else {
        next.delete(fieldId);
      }
      return next;
    });
  };

  const emailBodyRef = useRef(null);

  const [pendingTemplate, setPendingTemplate] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [tokenQuery, setTokenQuery] = useState("");

  /* --------------------------- Email Body Editor -------------------------- */

  const insertAtCursor = (snippet) => {
    const current = formData.submissionEmailBody || "";

    if (current.length + snippet.length > EMAIL_BODY_MAX) {
      toast.error(
        `That would make the message ${
          current.length + snippet.length
        } characters, over the ${EMAIL_BODY_MAX} limit.`
      );
      return;
    }

    const element = emailBodyRef.current;

    const position =
      element && element.selectionStart !== null
        ? element.selectionStart
        : current.length;

    const next = current.slice(0, position) + snippet + current.slice(position);

    updateField("submissionEmailBody", next);

    requestAnimationFrame(() => {
      if (element) {
        element.focus();
        element.setSelectionRange(position + snippet.length, position + snippet.length);
      }
    });
  };

  /* ---------------------------- Email Templates --------------------------- */

  const applyEmailTemplate = (template, mode = "apply") => {
    const current = formData.submissionEmailBody || "";
    const hasSubject = (formData.submissionEmailSubject || "").trim();

    if (mode === "apply" && (current.trim() || hasSubject)) {
      setPendingTemplate({ template, mode });
      return;
    }

    commitEmailTemplate(template, mode);
  };

  const commitEmailTemplate = (template, mode) => {
    const current = formData.submissionEmailBody || "";

    const nextSubject = fillSubject(template.subject, formData.title);

    let next;
    let where;

    if (mode === "insert") {
      const element = emailBodyRef.current;

      const start =
        element && element.selectionStart !== null
          ? element.selectionStart
          : current.length;

      const end =
        element && element.selectionEnd !== null
          ? element.selectionEnd
          : current.length;

      const before = current.slice(0, start);
      const after = current.slice(end);

      const openGap = before && !/\n\s*$/.test(before) ? "\n\n" : "";
      const closeGap = after && !/^\s*\n/.test(after) ? "\n\n" : "";

      next = before + openGap + template.body + closeGap + after;

      where = "inserted at your cursor";
    } else {
      next = template.body;

      where = current.trim()
        ? "replaced your subject and message"
        : "applied to your subject and message";
    }

    if (next.length > EMAIL_BODY_MAX) {
      toast.error(
        `That template would make the message ${next.length} characters. The limit is ${EMAIL_BODY_MAX}.`
      );
      return;
    }

    updateField("submissionEmailBody", next);

    if (mode !== "insert") {
      updateField("submissionEmailSubject", nextSubject);
    }

    toast.success(`${template.label} ${where}.`);

    if (mode === "insert") {
      const element = emailBodyRef.current;

      if (element) {
        const caret = current.indexOf(template.body) + template.body.length;

        requestAnimationFrame(() => {
          element.focus();
          element.setSelectionRange(caret, caret);
        });
      }
    }
  };

  /* ------------------------------------------------------------------------ */
  /*                                  Render                                  */
  /* ------------------------------------------------------------------------ */

  return (
    <div className="min-h-screen bg-main p-4 md:p-6 space-y-5 mx-auto max-w-4xl">

      {/* Page Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate("/dashboard/forms")}
          aria-label="Back to forms"
          className="p-1.5 text-muted hover:text-foreground hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded-lg transition-colors"
        >
          <ArrowLeft size={18} />
        </button>

        <div>
          <h1 className="text-lg font-bold text-foreground">Create New Form</h1>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/*                            Form Details                            */}
      {/* ------------------------------------------------------------------ */}

      <SectionCard>
        <h2 className="text-base font-bold text-foreground mb-5">Form Details</h2>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="form-title"
              className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
            >
              Form Title <RequiredAsterisk />
            </label>

            <input
              id="form-title"
              type="text"
              value={formData.title || ""}
              onChange={(event) => updateField("title", event.target.value)}
              placeholder="e.g. Volunteer Application"
              className={`w-full px-3 py-2.5 rounded-lg border bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:ring-1 transition-colors ${
                errors?.title
                  ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
                  : "border-gray-200 dark:border-[#222936] focus:border-primary focus:ring-primary/30"
              }`}
            />

            {errors?.title && <p className="mt-1 text-xs text-red-500">{errors.title}</p>}
          </div>

          <div>
            <label
              htmlFor="form-type"
              className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
            >
              Form Type <RequiredAsterisk />
            </label>

            <select
              id="form-type"
              value={formData.type || ""}
              onChange={(event) => updateField("type", event.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary"
            >
              <option value="">Select form type</option>

              {FORM_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {errors?.type && <p className="mt-1 text-xs text-red-500">{errors.type}</p>}
          </div>

          <div>
            <label
              htmlFor="form-description"
              className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
            >
              Description
            </label>

            <textarea
              id="form-description"
              value={formData.description || ""}
              onChange={(event) => updateField("description", event.target.value)}
              placeholder="Describe what this form is for..."
              rows={3}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary resize-y"
            />
          </div>

          <div className="rounded-lg border border-gray-200 dark:border-[#222936] bg-gray-50 dark:bg-white/[0.03] p-4">
            <ToggleSwitch
              id="form-requires-login"
              checked={Boolean(formData.requiresLogin)}
              onChange={(value) => updateField("requiresLogin", value)}
              label="Require login"
              description="Only logged-in users can submit this form."
              onLabel="Required"
              offLabel="Optional"
            />
          </div>
        </div>
      </SectionCard>

      {/* ------------------------------------------------------------------ */}
      {/*                          Schedule & Limits                          */}
      {/* ------------------------------------------------------------------ */}

      <SectionCard>
        <h2 className="text-base font-bold text-foreground mb-5">Schedule & Limits</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="form-start-date"
              className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
            >
              Start Date
            </label>

            <input
              id="form-start-date"
              type="date"
              value={formData.startDate || ""}
              onChange={(event) => updateField("startDate", event.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
            />

            <p className="mt-1 text-xs text-muted">Defaults to now if left empty</p>
          </div>

          <div>
            <label
              htmlFor="form-end-date"
              className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
            >
              End Date
            </label>

            <input
              id="form-end-date"
              type="date"
              value={formData.endDate || ""}
              onChange={(event) => updateField("endDate", event.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
            />

            {errors?.endDate && <p className="mt-1 text-xs text-red-500">{errors.endDate}</p>}

            <p className="mt-1 text-xs text-muted">Defaults to +7 days if left empty</p>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="form-max-submissions"
              className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
            >
              Max Submissions
            </label>

            <input
              id="form-max-submissions"
              type="number"
              min={1}
              value={formData.maxSubmissions ?? ""}
              onChange={(event) => updateField("maxSubmissions", event.target.value)}
              placeholder="e.g., 100"
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
            />

            {errors?.maxSubmissions && (
              <p className="mt-1 text-xs text-red-500">{errors.maxSubmissions}</p>
            )}

            <p className="mt-1 text-xs text-muted">Leave empty for unlimited</p>
          </div>
        </div>
      </SectionCard>

      {/* ------------------------------------------------------------------ */}
      {/*                             Form Fields                             */}
      {/* ------------------------------------------------------------------ */}

      <div className="space-y-4">
        {/* Summary + Add section (sits above the first section) */}
        <div className="flex items-center justify-between gap-2.5">
          <p className="text-[11px] text-muted dark:text-[#8a93a6] leading-4">
            {fieldsList.length}{" "}
            {fieldsList.length === 1 ? "question" : "questions"}
            {" · "}
            {sections.length}{" "}
            {sections.length === 1 ? "section" : "sections"}
          </p>

          <button
            type="button"
            onClick={addSection}
            className="inline-flex items-center justify-center h-[33px] px-4 rounded-[6px] text-xs font-medium text-foreground dark:text-[#e8eaf0] bg-white dark:bg-[#202634] border border-gray-200 dark:border-transparent hover:bg-gray-50 dark:hover:bg-[#293142] transition-colors shrink-0"
          >
            Add section
          </button>
        </div>

        {sections.map((section, sectionIndex) => {
          const canDelete = sectionIndex !== 0;
          const canMoveUp = sectionIndex > 1;
          const canMoveDown =
            sectionIndex > 0 && sectionIndex < sections.length - 1;
          const questionCount = section.fields?.length || 0;
          const laterSections = sections
            .map((target, idx) => ({ target, idx }))
            .filter(({ idx }) => idx > sectionIndex);

          const activeRoutingField = (section.fields || []).find(
            (f) => isChoiceType(f.type) && Boolean(f.conditionalLogicEnabled)
          );

          return (
            <div
              key={section.id}
              className="bg-white dark:bg-[#191f2d] rounded-[10px] border border-gray-200 dark:border-[#222938] shadow-sm p-5 flex flex-col gap-3"
            >
              {/* Section header */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-[#0096ff] tracking-wide uppercase leading-[13px]">
                    SECTION {sectionIndex + 1} OF {sections.length}
                  </span>

                  <div className="relative flex items-center gap-2 text-[11px] text-muted dark:text-[#8a93a6]">
                    <span>
                      {questionCount}{" "}
                      {questionCount === 1 ? "question" : "questions"}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setMenuSectionId(
                          menuSectionId === section.id ? null : section.id
                        )
                      }
                      aria-label="Section options"
                      aria-haspopup="menu"
                      aria-expanded={menuSectionId === section.id}
                      className="p-0.5 rounded text-muted dark:text-[#8a93a6] hover:text-foreground dark:hover:text-[#e8eaf0] transition-colors"
                    >
                      <MoreVertical size={15} />
                    </button>

                    {menuSectionId === section.id && (
                      <>
                        <button
                          type="button"
                          aria-label="Close menu"
                          onClick={() => setMenuSectionId(null)}
                          className="fixed inset-0 z-20 cursor-default"
                        />

                        <div
                          role="menu"
                          className="absolute right-0 top-full mt-1.5 z-30 min-w-[175px] rounded-[7px] border border-gray-200 dark:border-[#222938] bg-white dark:bg-[#191f2d] p-1.5 shadow-xl"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuSectionId(null);
                              duplicateSectionAt(sectionIndex);
                            }}
                            className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-foreground dark:text-[#e8eaf0] hover:bg-gray-100 dark:hover:bg-[#202634] transition-colors"
                          >
                            <Copy size={12} /> Duplicate section
                          </button>

                          {canMoveUp && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuSectionId(null);
                                moveSection(sectionIndex, sectionIndex - 1);
                              }}
                              className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-foreground dark:text-[#e8eaf0] hover:bg-gray-100 dark:hover:bg-[#202634] transition-colors"
                            >
                              <ArrowUp size={12} /> Move section up
                            </button>
                          )}

                          {canMoveDown && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setMenuSectionId(null);
                                moveSection(sectionIndex, sectionIndex + 1);
                              }}
                              className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-foreground dark:text-[#e8eaf0] hover:bg-gray-100 dark:hover:bg-[#202634] transition-colors"
                            >
                              <ArrowDown size={12} /> Move section down
                            </button>
                          )}

                          {canDelete && (
                            <>
                              <div className="my-1 border-t border-gray-200 dark:border-[#222938]" />
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuSectionId(null);
                                  removeSectionAt(sectionIndex);
                                }}
                                className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[11px] text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                              >
                                <Trash2 size={12} /> Delete section
                              </button>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Section title */}
                <input
                  value={section.title || ""}
                  onChange={(event) =>
                    updateSectionAt(sectionIndex, { title: event.target.value })
                  }
                  placeholder="Section title"
                  aria-label="Section title"
                  className="w-full bg-transparent text-[15px] font-bold leading-5 text-foreground dark:text-[#e8eaf0] placeholder:text-muted/60 border-b border-transparent hover:border-gray-200 dark:hover:border-[#2c3549] focus:border-[#0096ff] focus:outline-none py-0.5 transition-colors"
                />
              </div>

              {errors?.sectionErrors?.[sectionIndex] && (
                <p className="text-xs text-red-500">
                  {errors.sectionErrors[sectionIndex]}
                </p>
              )}

              {/* Questions table */}
              <div className="rounded-[6px] border border-gray-200 dark:border-[#222938] bg-white/60 dark:bg-[#191f2d]">
                <div className="hidden sm:flex items-center gap-2 px-3 py-2.5 bg-gray-50 dark:bg-[#202634] border-b border-gray-200 dark:border-[#222938] rounded-t-[5px]">
                  <div className="w-[13px] shrink-0" />

                  <div className="flex-1 text-[9px] font-medium text-muted dark:text-[#8a93a6] uppercase tracking-wider">
                    Field Label
                  </div>

                  <div className="w-[116px] shrink-0 text-[9px] font-medium text-muted dark:text-[#8a93a6] uppercase tracking-wider">
                    Type
                  </div>

                  <div className="w-[48px] shrink-0 text-center text-[9px] font-medium text-muted dark:text-[#8a93a6] uppercase tracking-wider">
                    Required
                  </div>

                  <div className="w-[18px] shrink-0" />
                </div>

                {section.fields.length === 0 ? (
                  <p className="px-3 py-4 text-center text-[11px] text-muted dark:text-[#8a93a6]">
                    No questions in this section yet. Click{" "}
                    <span className="text-[#0096ff] font-medium">
                      + Add question
                    </span>{" "}
                    below.
                  </p>
                ) : (
                  section.fields.map((field, fieldIndex) => {
                    const otherRouting =
                      activeRoutingField && activeRoutingField.id !== field.id
                        ? activeRoutingField.label || "another question"
                        : null;

                    return (
                      <FieldRow
                        key={field.id || `${section.id}-${fieldIndex}`}
                        field={field}
                        sectionIndex={sectionIndex}
                        index={fieldIndex}
                        sections={sections}
                        isExpanded={expandedFieldIds.has(field.id)}
                        onToggleExpand={handleToggleExpandField}
                        otherRoutingFieldLabel={otherRouting}
                        updateFieldAt={updateFieldAt}
                        removeFieldAt={removeFieldAt}
                        dragIndex={dragIndex}
                        setDragIndex={setDragIndex}
                        moveField={moveField}
                        error={errors?.fieldErrors?.[sectionIndex]?.[fieldIndex]}
                      />
                    );
                  })
                )}
              </div>

              {/* Section footer: + Add question & After-section destination */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <AddFieldRow
                  sectionIndex={sectionIndex}
                  addField={addField}
                  onFieldAdded={(newId) => handleToggleExpandField(newId, true)}
                />

                {sections.length > 1 && sectionIndex < sections.length - 1 && (
                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-[10px] text-muted dark:text-[#8a93a6] whitespace-nowrap">
                      After section {sectionIndex + 1}
                    </span>

                    <div className="relative w-[200px]">
                      <select
                        value={section.nextSection || ""}
                        onChange={(event) =>
                          updateSectionAt(sectionIndex, {
                            nextSection: event.target.value,
                          })
                        }
                        aria-label={`After section ${sectionIndex + 1} destination`}
                        className={FIELD_SELECT_CLASS}
                      >
                        <option value="">Continue to next section</option>

                        {laterSections.map(({ target, idx }) => (
                          <option key={target.id} value={target.id}>
                            Go to section {idx + 1} ({target.title || `Section ${idx + 1}`})
                          </option>
                        ))}

                        <option value={SUBMIT_DESTINATION}>Submit form</option>
                      </select>
                      <ChevronDown
                        size={12}
                        className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted dark:text-[#8a93a6]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        <p className="text-[11px] text-muted dark:text-[#8a93a6] leading-[15px]">
          Full Name and Email are always collected, required, and cannot be removed or renamed.
        </p>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/*                         Confirmation Email                          */}
      {/* ------------------------------------------------------------------ */}

      <SectionCard>
        <div className="flex items-start justify-between gap-3 mb-1">
          <h2 className="text-base font-bold text-foreground">Confirmation Email</h2>

          {formData.sendEmailOnSubmission && (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-medium text-foreground border border-gray-200 dark:border-[#222936] hover:border-primary hover:text-primary transition-colors"
            >
              <Eye size={13} />
              Preview
            </button>
          )}
        </div>

        <p className="text-xs text-muted mb-5">
          Sent to the address the submitter typed into the form.
        </p>

        <div className="rounded-lg border border-gray-200 dark:border-[#222936] bg-gray-50 dark:bg-white/[0.03] p-4">
          <ToggleSwitch
            id="form-send-email"
            checked={Boolean(formData.sendEmailOnSubmission)}
            onChange={(value) => updateField("sendEmailOnSubmission", value)}
            onLabel="Sent"
            offLabel="Off"
            label="Send an email after submission"
            description={
              formData.sendEmailOnSubmission
                ? "Your own message below is sent instead of the standard receipt."
                : 'Off — submitters get the standard "We received your application" receipt.'
            }
          />
        </div>

        {formData.sendEmailOnSubmission && (
          <div className="mt-4 space-y-4">

            {/* Email Templates */}
            <div className="rounded-lg border border-primary/25 dark:border-primary-light/20 bg-primary/5 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-foreground uppercase tracking-wide mb-2">
                <Sparkles size={13} className="text-primary" />
                Start from a template
              </p>

              <p className="text-[11px] text-muted mb-2.5 leading-relaxed">
                Picking a template sets the subject and the message together,
                using this form's own fields. If you have already written
                something it will ask before replacing it. Use{" "}
                <span className="font-semibold text-foreground">+ insert</span>{" "}
                to add a template without touching the subject.
              </p>

              <div className="flex flex-col gap-1.5">
                {templatesForCategory(formData.type, fieldsList).map((template) => (
                  <div
                    key={template.id}
                    className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => applyEmailTemplate(template)}
                      title={template.description}
                      className="flex-1 text-left group"
                    >
                      <span className="block text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                        {template.label}
                      </span>

                      <span className="block text-[11px] text-muted leading-snug">
                        {template.description}

                        {template.nextStep
                          ? ` Asks them to: ${template.nextStep[0].toLowerCase()}`
                          : ""}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => applyEmailTemplate(template, "insert")}
                      title="Insert this template into the current message"
                      className="shrink-0 px-2 py-1 rounded-md text-[10px] font-bold uppercase tracking-wide text-muted border border-gray-200 dark:border-[#222936] hover:border-primary hover:text-primary transition-colors"
                    >
                      + insert
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Subject */}
            <div>
              <label
                htmlFor="form-email-subject"
                className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
              >
                Subject{" "}
                <span className="font-normal normal-case tracking-normal text-muted/70">
                  (optional)
                </span>
              </label>

              <input
                id="form-email-subject"
                type="text"
                value={formData.submissionEmailSubject || ""}
                onChange={(event) =>
                  updateField("submissionEmailSubject", event.target.value)
                }
                maxLength={200}
                placeholder={`We received your submission for ${formData.title || "this form"}`}
                className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground placeholder:text-muted/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
              />
            </div>

            {/* Email Body */}
            <div>
              <label
                htmlFor="form-email-body"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5"
              >
                Message <RequiredAsterisk />
              </label>

              <textarea
                id="form-email-body"
                ref={emailBodyRef}
                value={formData.submissionEmailBody || ""}
                onChange={(event) =>
                  updateField("submissionEmailBody", event.target.value)
                }
                rows={7}
                maxLength={EMAIL_BODY_MAX}
                placeholder={`<p>Thanks for applying to db-submissions[formTitle]. We'll be in touch soon.</p>`}
                className={`w-full px-3 py-2.5 rounded-lg border bg-white dark:bg-[#111827] text-sm text-foreground placeholder:text-muted/60 focus:outline-none focus:ring-1 transition-colors resize-y font-mono text-[13px] leading-relaxed ${
                  errors?.submissionEmailBody
                    ? "border-red-400 dark:border-red-700 focus:border-red-500 focus:ring-red-500/30"
                    : "border-gray-200 dark:border-[#222936] focus:border-primary focus:ring-primary/30"
                }`}
              />

              {errors?.submissionEmailBody && (
                <p className="mt-1 text-xs text-red-500">{errors.submissionEmailBody}</p>
              )}

              {/* Placeholder Tokens */}
              <div className="mt-2 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-white/[0.02] p-2.5">
                <p className="text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5">
                  Click to insert into the message
                </p>

                <p className="text-[11px] text-muted leading-relaxed mb-2.5">
                  A chip inserts its placeholder where your cursor is. Fields marked{" "}
                  <span className="font-semibold text-foreground">from the account</span>{" "}
                  come from a registered member's profile and stay as written for
                  guests. Anything that does not resolve is sent exactly as you typed it.
                </p>

                {(() => {
                  const isAttendance = formData.type === "attendance";

                  const curated = QUICK_TOKENS.filter(
                    (token) =>
                      (isAttendance || !token.attendanceOnly) &&
                      tokenMatches(tokenQuery, token.label, token.token, token.hint)
                  );

                  const ownFields = fieldsList.filter((field) =>
                    tokenMatches(
                      tokenQuery,
                      `+${field.label}`,
                      `db-submissions[${field.label}]`,
                      "An answer from this form"
                    )
                  );

                  const nothing = curated.length === 0 && ownFields.length === 0;

                  return (
                    <>
                      <div className="flex flex-wrap gap-1">
                        {curated.map((token) => (
                          <button
                            key={token.token}
                            type="button"
                            onClick={() => insertAtCursor(token.token)}
                            title={`${token.hint} — inserts ${token.token}`}
                            className="px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors font-mono text-[11px]"
                          >
                            {token.label}
                          </button>
                        ))}

                        {ownFields.map((field) => (
                          <button
                            key={field.id || field.label}
                            type="button"
                            onClick={() => insertAtCursor(`db-submissions[${field.label}]`)}
                            title={`An answer from this form — inserts db-submissions[${field.label}]`}
                            className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors font-mono text-[11px]"
                          >
                            +{field.label}
                          </button>
                        ))}
                      </div>

                      {nothing && (
                        <p className="text-[11px] text-muted py-1.5">
                          Nothing matches “{tokenQuery}”.
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 mt-2.5">
                        <input
                          type="text"
                          value={tokenQuery}
                          onChange={(event) => setTokenQuery(event.target.value)}
                          placeholder="+field name"
                          aria-label="Search placeholders by name"
                          className="flex-1 px-2 py-1.5 rounded border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-[12px] font-mono text-foreground placeholder:text-muted/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
                        />

                        {tokenQuery && (
                          <button
                            type="button"
                            onClick={() => setTokenQuery("")}
                            className="text-[11px] text-muted hover:text-foreground transition-colors shrink-0"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-muted/70 mt-1.5">
                        {ownFields.length === 0
                          ? "Fields from this form appear here once you add them."
                          : "+green chips are answers from this form."}
                      </p>
                    </>
                  );
                })()}
              </div>

              <p className="mt-1 text-[11px] text-muted/70 text-right">
                {(formData.submissionEmailBody || "").length}/5000
              </p>
            </div>
          </div>
        )}
      </SectionCard>

      {/* ------------------------------------------------------------------ */}
      {/*                                Errors                               */}
      {/* ------------------------------------------------------------------ */}

      {(errors?.general || errors?.fields) && (
        <div
          role="alert"
          className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700/40 px-4 py-3"
        >
          {errors.fields && (
            <p className="text-sm text-red-600 dark:text-red-400">{errors.fields}</p>
          )}

          {errors.general && (
            <p
              className={`text-sm text-red-600 dark:text-red-400 ${
                errors.fields ? "mt-1" : ""
              }`}
            >
              {errors.general}
            </p>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/*                            Footer Actions                           */}
      {/* ------------------------------------------------------------------ */}

      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => navigate("/dashboard/forms")}
          className="px-4 py-2 text-sm font-medium text-foreground bg-white dark:bg-[#1a1f2e] border border-gray-200 dark:border-[#222936] rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
        >
          Cancel
        </button>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitting || !formData.title?.trim() || !formData.type}
          className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSubmitting && <Loader2 size={16} className="animate-spin" />}

          {isSubmitting ? "Creating..." : "Create Form"}
        </button>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/*                        Template Confirmation                        */}
      {/* ------------------------------------------------------------------ */}

      <Modal
        open={Boolean(pendingTemplate)}
        onClose={() => setPendingTemplate(null)}
        title="Replace your message?"
      >
        {pendingTemplate && (
          <div>
            <p className="text-sm text-muted leading-relaxed">
              <span className="font-semibold text-foreground">
                {pendingTemplate.template.label}
              </span>{" "}
              sets both the subject and the message, so anything you have
              written will be replaced.
            </p>

            <p className="text-sm text-muted leading-relaxed mt-2">
              To keep your text and add this on top instead, cancel and use{" "}
              <span className="font-semibold text-foreground">+ insert</span> on
              the template.
            </p>

            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setPendingTemplate(null)}
                className="px-4 py-2 text-sm font-medium text-foreground bg-white dark:bg-[#1a1f2e] border border-gray-200 dark:border-[#222936] rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                Keep my text
              </button>

              <button
                type="button"
                onClick={() => {
                  commitEmailTemplate(pendingTemplate.template, pendingTemplate.mode);
                  setPendingTemplate(null);
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark transition-colors"
              >
                Replace it
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Email Preview */}
      <EmailPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        formTitle={formData.title}
        formType={formData.type}
        fields={fieldsList}
        subject={formData.submissionEmailSubject}
        messageBody={formData.submissionEmailBody}
      />
    </div>
  );
}