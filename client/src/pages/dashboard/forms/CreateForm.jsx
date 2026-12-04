
import React, { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  X,
  GripVertical,
  Check,
  Trash2,
  Loader2,
  ArrowLeft,
  Lock,
  Sparkles,
  Eye,
  GitBranch,
  ChevronDown,
  ChevronRight,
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
  {
    label: "+name",
    token: "db-user[name]",
    hint: "The member's full name",
  },
  {
    label: "+email",
    token: "db-user[email]",
    hint: "The member's email",
  },
  {
    label: "+phone",
    token: "db-user[phone]",
    hint: "The member's phone",
  },
  {
    label: "+university",
    token: "db-user[university]",
    hint: "Their university",
  },
  {
    label: "+college",
    token: "db-user[college]",
    hint: "Their college",
  },
  {
    label: "+year",
    token: "db-user[yearOfStudy]",
    hint: "Their year of study",
  },
  {
    label: "+committee",
    token: "db-user[committee]",
    hint: "The committee they applied to",
  },
  {
    label: "+interests",
    token: "db-user[interests]",
    hint: "Their interests, comma separated",
  },
  {
    label: "+formTitle",
    token: "db-submissions[formTitle]",
    hint: "This form's title",
  },
  {
    label: "+formType",
    token: "db-submissions[formType]",
    hint: "This form's type",
  },
  {
    label: "+ticketCode",
    token: "db-submissions[ticketCode]",
    hint: "The submitter's ticket code",
  },
  {
    label: "+submittedAt",
    token: "db-submissions[submittedAt]",
    hint: "When they submitted",
  },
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

const isChoiceType = (type) =>
  type === "Dropdown" || type === "Checkbox";

/* -------------------------------------------------------------------------- */
/*                                  Field Row                                 */
/* -------------------------------------------------------------------------- */

function FieldRow({
  field,
  sectionIndex,
  index,
  sections,
  updateFieldAt,
  removeFieldAt,
  addField,
  dragIndex,
  setDragIndex,
  moveField,
  error,
  compact = false,
}) {
  const hasOptions = isChoiceType(field.type);
  const isDropdown = field.type === "Dropdown";
  const locked = isIdentityField(field);
  const [expandedOptions, setExpandedOptions] = useState({});

  const isDragging =
    dragIndex?.sectionIndex === sectionIndex &&
    dragIndex?.fieldIndex === index;

  const update = (patch) => updateFieldAt(sectionIndex, index, patch);

  const handleOptionChange = (optionIndex, value) => {
    const options = [...(field.options || [])];
    const oldValue = options[optionIndex];
    options[optionIndex] = value;
    const routes = (field.routes || []).map((route) =>
      route.option === oldValue ? { ...route, option: value } : route
    );
    update({ options, routes });
  };

  const addOption = () => update({ options: [...(field.options || []), ""] });

  const removeOption = (optionIndex) => {
    const removedOption = field.options[optionIndex];
    update({
      options: field.options.filter((_, position) => position !== optionIndex),
      routes: (field.routes || []).filter((route) => route.option !== removedOption),
    });
  };

  const updateRoute = (option, destination) => {
    const routes = (field.routes || []).filter((route) => route.option !== option);
    if (destination) routes.push({ option, goToSection: destination });
    update({ routes });
  };

  const routeForOption = (option) =>
    (field.routes || []).find((route) => route.option === option)?.goToSection || "";

  const handleTypeChange = (type) => {
    if (!isChoiceType(type)) {
      update({ type, options: undefined, routes: [] });
      return;
    }
    update({ type, options: field.options?.length ? field.options : ["Option 1"], routes: [] });
  };

  const getOptionSection = (option) =>
    sections.find((section) =>
      section.generatedByFieldId === field.id &&
      String(section.generatedForOption || "").trim().toLowerCase() === String(option || "").trim().toLowerCase()
    );

  // Keep empty options visible while the user is typing; filtering them here
  // unmounts the input immediately after Add Option.
  const visibleOptions = field.options || [];

  return (
    <div
      draggable={!locked && !compact}
      onDragStart={() => !compact && setDragIndex({ sectionIndex, fieldIndex: index })}
      onDragOver={(event) => {
        if (compact || !dragIndex || dragIndex.sectionIndex !== sectionIndex || dragIndex.fieldIndex === index) return;
        event.preventDefault();
        moveField(sectionIndex, dragIndex.fieldIndex, index);
        setDragIndex({ sectionIndex, fieldIndex: index });
      }}
      onDragEnd={() => !compact && setDragIndex(null)}
      className={`border-b transition-opacity ${error ? "border-red-300 dark:border-red-800/60 bg-red-50/40 dark:bg-red-950/20" : "border-gray-200 dark:border-[#222936]"} last:border-b-0 ${isDragging ? "opacity-40" : ""}`}
    >
      <div className={`flex flex-wrap sm:flex-nowrap items-start gap-2 ${compact ? "px-2 py-2" : "px-3 py-2.5"}`}>
        <div className="pt-2 text-muted shrink-0 cursor-grab">
          <GripVertical size={13} />
        </div>

        <div className="flex-1 min-w-[130px]">
          <input
            value={field.label || ""}
            onChange={(event) => update({ label: event.target.value })}
            placeholder="Field label"
            readOnly={locked}
            className="w-full h-8 rounded-md border border-gray-200 dark:border-[#273449] bg-white dark:bg-[#111827] px-2.5 text-[11px] text-foreground focus:outline-none focus:border-primary"
          />

          {hasOptions && !compact && !isDropdown && (
            <div className="mt-2 space-y-2">
              {visibleOptions.map((option, optionIndex) => (
                <div key={optionIndex} className="flex items-center gap-2">
                  <input value={option} onChange={(event) => handleOptionChange(optionIndex, event.target.value)} placeholder={`Option ${optionIndex + 1}`} className="flex-1 h-8 rounded-md border border-gray-200 dark:border-[#273449] bg-white dark:bg-[#111827] px-2.5 text-[11px] text-foreground" />
                  <button type="button" onClick={() => removeOption(optionIndex)} aria-label="Remove option" className="text-muted hover:text-red-500"><X size={13} /></button>
                </div>
              ))}
              <button type="button" onClick={addOption} className="text-[11px] font-medium text-primary">+ Add Option</button>
            </div>
          )}

          {isDropdown && !compact && (
            <div className="mt-3">
              <div className="flex items-center justify-between gap-3 px-1 py-1.5">
                <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">Conditional Logic</span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-gray-500 dark:text-gray-400">Optional</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={field.conditionalLogicEnabled !== false}
                    aria-label="Optional conditional logic"
                    onClick={() => update({ conditionalLogicEnabled: field.conditionalLogicEnabled === false })}
                    className={`relative inline-flex h-[18px] w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${field.conditionalLogicEnabled !== false ? "bg-[#2563EB]" : "bg-gray-300 dark:bg-gray-600"}`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${field.conditionalLogicEnabled !== false ? "translate-x-[18px]" : "translate-x-[2px]"}`}
                    />
                  </button>
                </div>
              </div>

              {field.conditionalLogicEnabled !== false && (
                <div className="space-y-1.5 pb-1">
                  {visibleOptions.map((option, optionIndex) => {
                    const optionSection = getOptionSection(option);
                    const optionSectionIndex = sections.findIndex((section) => section.id === optionSection?.id);
                    const questionCount = optionSection?.fields?.length || 0;
                    const optionKey = String(option).trim().toLowerCase();
                    const expansionKey = String(optionIndex);
                    const isExpanded = expandedOptions[expansionKey] ?? optionIndex === 0;
                    const isOther = optionKey === "other";

                    return (
                      <div key={`${field.id}-option-${optionIndex}`} className="overflow-hidden">
                        <div className="flex items-center gap-2">
                          <input
                            value={option}
                            onChange={(event) => handleOptionChange(optionIndex, event.target.value)}
                            className="flex-1 h-8 rounded-md border border-gray-200 dark:border-[#273449] bg-white dark:bg-[#111827] px-2.5 text-[11px] text-foreground focus:outline-none focus:border-primary"
                          />
                          <span className="min-w-[62px] flex items-center justify-end gap-1 text-[10px] text-gray-500 dark:text-gray-400 whitespace-nowrap">
                            {isOther ? "Submit" : `${questionCount} questions`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedOptions((previous) => ({ ...previous, [expansionKey]: !isExpanded }))}
                            aria-label={isExpanded ? "Collapse questions" : "Expand questions"}
                            aria-expanded={isExpanded}
                            className="text-gray-500 hover:text-primary"
                          >
                            {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          </button>
                          <button type="button" onClick={() => removeOption(optionIndex)} aria-label="Remove option" className="text-gray-500 hover:text-red-500"><Trash2 size={13} /></button>
                        </div>

                        {isExpanded && !isOther && optionSection && (
                          <div className="ml-3 mt-1.5 mb-2 rounded-md border border-gray-200 dark:border-[#273449] p-2.5">
                            <p className="text-[10px] text-gray-400 mb-2">{option} - specific questions ({questionCount})</p>
                            {optionSection.fields.map((branchField, branchFieldIndex) => (
                              <FieldRow
                                key={branchField.id || `${optionSection.id}-${branchFieldIndex}`}
                                field={branchField}
                                sectionIndex={optionSectionIndex}
                                index={branchFieldIndex}
                                sections={sections}
                                updateFieldAt={updateFieldAt}
                                removeFieldAt={removeFieldAt}
                                addField={addField}
                                dragIndex={dragIndex}
                                setDragIndex={setDragIndex}
                                moveField={moveField}
                                error={null}
                                compact
                              />
                            ))}
                            <AddFieldRow sectionIndex={optionSectionIndex} addField={addField} buttonLabel="Add Question" linkOnly />
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <button type="button" onClick={addOption} className="inline-flex items-center gap-1 px-1 pt-1 text-[11px] font-medium text-primary hover:text-blue-400">
                    <span className="text-sm">＋</span> Add Option
                  </button>
                </div>
              )}
            </div>
          )}

          {field.type === "Checkbox" && !compact && (
            <div className="mt-3 rounded-lg border border-gray-200 dark:border-[#273449] p-3">
              <div className="flex items-center gap-2 mb-2"><GitBranch size={13} className="text-primary" /><span className="text-[11px] font-semibold text-foreground">Conditional Logic</span></div>
              <p className="text-[10px] text-muted mb-2">Choose where each answer should take the user.</p>
              {visibleOptions.map((option, optionIndex) => (
                <div key={`${option}-${optionIndex}`} className="flex items-center gap-2 mb-2">
                  <span className="flex-1 text-[11px] text-foreground">{option}</span>
                  <select value={routeForOption(option)} onChange={(event) => updateRoute(option, event.target.value)} className="w-40 rounded-md border border-gray-200 dark:border-[#273449] bg-white dark:bg-[#111827] px-2 py-1.5 text-[11px] text-foreground">
                    <option value="">Default flow</option>
                    {sections.slice(sectionIndex + 1).filter((section) => !section.generatedByFieldId).map((section) => <option key={section.id} value={section.id}>{section.title || section.id}</option>)}
                    <option value={SUBMIT_DESTINATION}>Submit form</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>

        <select value={field.type} onChange={(event) => handleTypeChange(event.target.value)} disabled={locked} className="w-[96px] sm:w-[96px] h-8 shrink-0 rounded-md border border-gray-200 dark:border-[#273449] bg-white dark:bg-[#111827] px-2 text-[10px] text-foreground">
          {FIELD_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>

        <div className="w-[46px] shrink-0 flex justify-center">
          <button type="button" onClick={() => update({ required: !field.required })} disabled={locked} className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${field.required ? "bg-emerald-900/50 text-emerald-400" : "bg-gray-100 dark:bg-gray-800 text-gray-400"}`}>
            {field.required ? "Yes" : "No"}
          </button>
        </div>

        {locked ? <span className="pt-2 text-gray-500"><Lock size={12} /></span> : (
          <button type="button" onClick={() => removeFieldAt(sectionIndex, index)} aria-label="Remove field" className="pt-2 text-gray-500 hover:text-red-500"><Trash2 size={13} /></button>
        )}
      </div>

      {error && <p className="px-5 pb-2 pl-10 text-[11px] text-red-500">{error}</p>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Add Field Row                               */
/* -------------------------------------------------------------------------- */

function AddFieldRow({
  sectionIndex,
  addField,
  buttonLabel = "Add Field",
  linkOnly = false,
}) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState("TextInput");
  const [editing, setEditing] = useState(false);

  const handleAdd = () => {
    if (!label.trim()) return;
    addField(sectionIndex, {
      label: label.trim(),
      type,
      required: false,
      ...(isChoiceType(type) ? { options: ["Option 1"], routes: [] } : {}),
    });
    setLabel("");
    setType("TextInput");
    setEditing(false);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAdd();
    }
  };

  if (linkOnly && !editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 px-1 pt-2 text-[11px] font-medium text-primary hover:text-blue-400">
        <span className="text-sm">＋</span> {buttonLabel}
      </button>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 ${linkOnly ? "pt-2" : "px-4 py-3 border-t border-gray-200 dark:border-[#222936]"}`}>
      <input type="text" value={label} onChange={(event) => setLabel(event.target.value)} onKeyDown={handleKeyDown} placeholder={linkOnly ? "New question label" : "New field label"} className="flex-1 min-w-[120px] h-8 rounded-md border border-gray-200 dark:border-[#273449] bg-white dark:bg-[#111827] px-3 text-[11px] text-foreground" />
      <select value={type} onChange={(event) => setType(event.target.value)} aria-label="New field type" className="w-[96px] h-8 rounded-md border border-gray-200 dark:border-[#273449] bg-white dark:bg-[#111827] px-2 text-[10px] text-foreground">
        {FIELD_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <button type="button" onClick={handleAdd} disabled={!label.trim()} aria-label={buttonLabel} className="inline-flex items-center justify-center gap-1 px-2.5 h-8 rounded-md bg-primary text-white text-[11px] font-semibold disabled:opacity-40"><Check size={13} />{linkOnly ? "Add" : ""}</button>
      {linkOnly && <button type="button" onClick={() => setEditing(false)} className="text-[11px] text-muted">Cancel</button>}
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
    fieldCount,
    updateSectionAt,
    removeSectionAt,
    addField,
    updateFieldAt,
    removeFieldAt,
    moveField,
    handleSubmit,
    isSubmitting,
    errors,
  } = useCreateForm();

  const [dragIndex, setDragIndex] = useState(null);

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

    const next =
      current.slice(0, position) +
      snippet +
      current.slice(position);

    updateField("submissionEmailBody", next);

    requestAnimationFrame(() => {
      if (element) {
        element.focus();
        element.setSelectionRange(
          position + snippet.length,
          position + snippet.length
        );
      }
    });
  };

  /* ---------------------------- Email Templates --------------------------- */

  const applyEmailTemplate = (template, mode = "apply") => {
    const current = formData.submissionEmailBody || "";
    const hasSubject = (
      formData.submissionEmailSubject || ""
    ).trim();

    if (mode === "apply" && (current.trim() || hasSubject)) {
      setPendingTemplate({ template, mode });
      return;
    }

    commitEmailTemplate(template, mode);
  };

  const commitEmailTemplate = (template, mode) => {
    const current = formData.submissionEmailBody || "";

    const nextSubject = fillSubject(
      template.subject,
      formData.title
    );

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

      const openGap =
        before && !/\n\s*$/.test(before) ? "\n\n" : "";

      const closeGap =
        after && !/^\s*\n/.test(after) ? "\n\n" : "";

      next =
        before +
        openGap +
        template.body +
        closeGap +
        after;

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
        const caret =
          current.indexOf(template.body) + template.body.length;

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

  // Generated option sections are displayed inside their Dropdown field.
  // They are not displayed as separate top-level cards.
  const visibleSections = sections
    .map((section, index) => ({
      section,
      originalIndex: index,
    }))
    .filter(({ section }) => !section.generatedByFieldId);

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
          <h1 className="text-lg font-bold text-foreground">
            Create New Form
          </h1>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/*                            Form Details                            */}
      {/* ------------------------------------------------------------------ */}

      <SectionCard>
        <h2 className="text-base font-bold text-foreground mb-5">
          Form Details
        </h2>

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
              onChange={(event) =>
                updateField("title", event.target.value)
              }
              placeholder="e.g. Volunteer Application"
              className={`w-full px-3 py-2.5 rounded-lg border bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:ring-1 transition-colors ${
                errors?.title
                  ? "border-red-400 focus:border-red-500 focus:ring-red-500/30"
                  : "border-gray-200 dark:border-[#222936] focus:border-primary focus:ring-primary/30"
              }`}
            />

            {errors?.title && (
              <p className="mt-1 text-xs text-red-500">
                {errors.title}
              </p>
            )}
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
              onChange={(event) =>
                updateField("type", event.target.value)
              }
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary"
            >
              <option value="">Select form type</option>

              {FORM_TYPE_OPTIONS.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>

            {errors?.type && (
              <p className="mt-1 text-xs text-red-500">
                {errors.type}
              </p>
            )}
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
              onChange={(event) =>
                updateField("description", event.target.value)
              }
              placeholder="Describe what this form is for..."
              rows={3}
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary resize-y"
            />
          </div>

          <div className="rounded-lg border border-gray-200 dark:border-[#222936] bg-gray-50 dark:bg-white/[0.03] p-4">
            <ToggleSwitch
              id="form-requires-login"
              checked={Boolean(formData.requiresLogin)}
              onChange={(value) =>
                updateField("requiresLogin", value)
              }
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
        <h2 className="text-base font-bold text-foreground mb-5">
          Schedule & Limits
        </h2>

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
              onChange={(event) =>
                updateField("startDate", event.target.value)
              }
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
            />

            <p className="mt-1 text-xs text-muted">
              Defaults to now if left empty
            </p>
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
              onChange={(event) =>
                updateField("endDate", event.target.value)
              }
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
            />

            {errors?.endDate && (
              <p className="mt-1 text-xs text-red-500">
                {errors.endDate}
              </p>
            )}

            <p className="mt-1 text-xs text-muted">
              Defaults to +7 days if left empty
            </p>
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
              onChange={(event) =>
                updateField("maxSubmissions", event.target.value)
              }
              placeholder="e.g., 100"
              className="w-full px-3 py-2.5 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] text-sm text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
            />

            {errors?.maxSubmissions && (
              <p className="mt-1 text-xs text-red-500">
                {errors.maxSubmissions}
              </p>
            )}

            <p className="mt-1 text-xs text-muted">
              Leave empty for unlimited
            </p>
          </div>
        </div>
      </SectionCard>

      {/* ------------------------------------------------------------------ */}
      {/*                             Form Fields                             */}
      {/* ------------------------------------------------------------------ */}

      <SectionCard>
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-foreground">
              Form Fields
            </h2>

            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20">
              {fieldCount} fields
            </span>
          </div>
        </div>

        <div className="space-y-4">
          {visibleSections.map(({ section, originalIndex }, visibleIndex) => (
            <div
              key={section.id}
              className="rounded-xl border border-gray-200 dark:border-[#222936] overflow-hidden"
            >
              {/* Section Header */}
              {originalIndex !== 0 && <div className="p-4 bg-gray-50 dark:bg-[#111827] border-b border-gray-200 dark:border-[#222936]">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-primary">
                    SECTION {visibleIndex + 1}
                  </span>

                  <span className="text-[10px] text-muted">
                    {section.fields.length} fields
                  </span>

                  <div className="flex-1" />

                  {originalIndex !== 0 && (
                    <button
                      type="button"
                      onClick={() => removeSectionAt(originalIndex)}
                      title="Delete section"
                      aria-label="Delete section"
                      className="text-muted hover:text-red-500"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>

                <input
                  value={section.title || ""}
                  onChange={(event) =>
                    updateSectionAt(originalIndex, {
                      title: event.target.value,
                    })
                  }
                  placeholder="Section title"
                  className="mt-3 w-full rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#0d1421] px-3 py-2 text-sm font-semibold text-foreground focus:outline-none focus:border-primary"
                />

                <textarea
                  value={section.description || ""}
                  onChange={(event) =>
                    updateSectionAt(originalIndex, {
                      description: event.target.value,
                    })
                  }
                  placeholder="Section description (optional)"
                  rows={2}
                  className="mt-2 w-full rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#0d1421] px-3 py-2 text-xs text-foreground focus:outline-none focus:border-primary resize-none"
                />

                {errors?.sectionErrors?.[originalIndex] && (
                  <p className="mt-2 text-xs text-red-500">
                    {errors.sectionErrors[originalIndex]}
                  </p>
                )}
              </div>}

              {/* Field Column Labels */}
              <div className="hidden sm:flex items-center gap-2 px-5 py-2 bg-gray-50/70 dark:bg-white/[0.02] border-b border-gray-200 dark:border-[#222936]">
                <div className="w-6" />

                <div className="flex-1 text-[11px] font-bold text-muted uppercase">
                  Field Label
                </div>

                <div className="w-[96px] text-[11px] font-bold text-muted uppercase">
                  Type
                </div>

                <div className="w-[46px] text-center text-[11px] font-bold text-muted uppercase">
                  Required
                </div>

                <div className="w-5" />
              </div>

              {/* Fields */}
              {section.fields.map((field, fieldIndex) => (
                <FieldRow
                  key={
                    field.id ||
                    `${section.id}-${fieldIndex}`
                  }
                  field={field}
                  sectionIndex={originalIndex}
                  index={fieldIndex}
                  sections={sections}
                  updateFieldAt={updateFieldAt}
                  removeFieldAt={removeFieldAt}
                  addField={addField}
                  dragIndex={dragIndex}
                  setDragIndex={setDragIndex}
                  moveField={moveField}
                  error={
                    errors?.fieldErrors?.[originalIndex]?.[
                      fieldIndex
                    ]
                  }
                />
              ))}

              {/* Add Field */}
              <AddFieldRow
                sectionIndex={originalIndex}
                addField={addField}
              />

              {/* Default Section Navigation
              <div className="p-4 border-t border-gray-200 dark:border-[#222936] bg-gray-50/50 dark:bg-white/[0.02]">
                <label className="block text-[11px] font-bold text-muted uppercase tracking-wide mb-2">
                  Default Next Section
                </label>

                <select
                  value={section.nextSection || ""}
                  onChange={(event) =>
                    updateSectionAt(originalIndex, {
                      nextSection: event.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] px-3 py-2 text-xs text-foreground"
                >
                  <option value="">
                    Continue to next section automatically
                  </option>

                  {sections
                    .slice(originalIndex + 1)
                    .filter(
                      (nextSection) => !nextSection.generatedByFieldId
                    )
                    .map((nextSection) => (
                      <option
                        key={nextSection.id}
                        value={nextSection.id}
                      >
                        {nextSection.title || nextSection.id}
                      </option>
                    ))}

                  <option value={SUBMIT_DESTINATION}>
                    Submit form
                  </option>
                </select>

                <p className="mt-1.5 text-[11px] text-muted">
                  Used when no conditional route matches the user's answer.
                </p>
              </div> */}
            </div>
          ))}
        </div>

        <p className="mt-3 text-xs text-muted">
          <Lock
            size={11}
            className="inline mr-1 -mt-0.5"
          />
          Full Name and Email are always collected, required,
          and cannot be removed or renamed.
        </p>
      </SectionCard>

      {/* ------------------------------------------------------------------ */}
      {/*                         Confirmation Email                          */}
      {/* ------------------------------------------------------------------ */}

      <SectionCard>
        <div className="flex items-start justify-between gap-3 mb-1">
          <h2 className="text-base font-bold text-foreground">
            Confirmation Email
          </h2>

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
            onChange={(value) =>
              updateField("sendEmailOnSubmission", value)
            }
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
                <span className="font-semibold text-foreground">
                  + insert
                </span>{" "}
                to add a template without touching the subject.
              </p>

              <div className="flex flex-col gap-1.5">
                {templatesForCategory(
                  formData.type,
                  fieldsList
                ).map((template) => (
                  <div
                    key={template.id}
                    className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-[#111827] px-2.5 py-2"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        applyEmailTemplate(template)
                      }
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
                      onClick={() =>
                        applyEmailTemplate(template, "insert")
                      }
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
                  updateField(
                    "submissionEmailSubject",
                    event.target.value
                  )
                }
                maxLength={200}
                placeholder={`We received your submission for ${
                  formData.title || "this form"
                }`}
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
                  updateField(
                    "submissionEmailBody",
                    event.target.value
                  )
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
                <p className="mt-1 text-xs text-red-500">
                  {errors.submissionEmailBody}
                </p>
              )}

              {/* Placeholder Tokens */}
              <div className="mt-2 rounded-lg border border-gray-200 dark:border-[#222936] bg-white dark:bg-white/[0.02] p-2.5">
                <p className="text-[11px] font-bold text-muted uppercase tracking-wide mb-1.5">
                  Click to insert into the message
                </p>

                <p className="text-[11px] text-muted leading-relaxed mb-2.5">
                  A chip inserts its placeholder where your cursor is.
                  Fields marked{" "}
                  <span className="font-semibold text-foreground">
                    from the account
                  </span>{" "}
                  come from a registered member's profile and stay as
                  written for guests. Anything that does not resolve is
                  sent exactly as you typed it.
                </p>

                {(() => {
                  const isAttendance =
                    formData.type === "attendance";

                  const curated = QUICK_TOKENS.filter(
                    (token) =>
                      (isAttendance || !token.attendanceOnly) &&
                      tokenMatches(
                        tokenQuery,
                        token.label,
                        token.token,
                        token.hint
                      )
                  );

                  const ownFields = fieldsList.filter((field) =>
                    tokenMatches(
                      tokenQuery,
                      `+${field.label}`,
                      `db-submissions[${field.label}]`,
                      "An answer from this form"
                    )
                  );

                  const nothing =
                    curated.length === 0 &&
                    ownFields.length === 0;

                  return (
                    <>
                      <div className="flex flex-wrap gap-1">
                        {curated.map((token) => (
                          <button
                            key={token.token}
                            type="button"
                            onClick={() =>
                              insertAtCursor(token.token)
                            }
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
                            onClick={() =>
                              insertAtCursor(
                                `db-submissions[${field.label}]`
                              )
                            }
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
                          onChange={(event) =>
                            setTokenQuery(event.target.value)
                          }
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
            <p className="text-sm text-red-600 dark:text-red-400">
              {errors.fields}
            </p>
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
          disabled={
            isSubmitting ||
            !formData.title?.trim() ||
            !formData.type
          }
          className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSubmitting && (
            <Loader2 size={16} className="animate-spin" />
          )}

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
              <span className="font-semibold text-foreground">
                + insert
              </span>{" "}
              on the template.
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
                  commitEmailTemplate(
                    pendingTemplate.template,
                    pendingTemplate.mode
                  );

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
