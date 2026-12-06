import React, { useState, useMemo, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ChevronDown, Upload, CheckCircle, X } from "lucide-react";
import { usePublicForm } from "../hooks/usePublicFormById";
import { useSubmitForm } from "../hooks/useSubmitForm";
import FormSubmissionSuccessModal from "../components/guest/forms/FormSubmissionSuccessModal";
import RequiredAsterisk from "../components/ui/RequiredAsterisk";
import FooterAlt from "../components/layout/FooterAlt";
import { useAuth } from "../context/AuthContext";
import api from "../utils/api";
import {
  ACCEPTED_FILE_EXTENSIONS,
  useFileUpload,
} from "../utils/fileUploadUtils";
import { validateSubmission } from "../utils/formValidation";
import { isOtherOption } from "../data/fieldTypes";
import { prefillIdentityAnswers } from "../utils/formIdentity";
import {
  FORM_TYPE_BADGE,
  DEFAULT_FORM_TYPE_BADGE,
} from "../data/formTypes";

const SUBMIT_DESTINATION = "__submit__";

function getBadgeInfo(formType) {
  return FORM_TYPE_BADGE[formType] || DEFAULT_FORM_TYPE_BADGE;
}

/**
 * The free-text box revealed by choosing "Other".
 */
function OtherSpecifyInput({ field, value, onChange, showError }) {
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <label
        htmlFor={`other-${field.id}`}
        className="text-[11px] font-bold uppercase tracking-wider text-muted"
      >
        Please specify
        <RequiredAsterisk color="text-primary" />
      </label>

      <input
        id={`other-${field.id}`}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={200}
        placeholder={`Your answer for ${field.label.toLowerCase()}`}
        aria-invalid={showError || undefined}
        className={`w-full rounded-lg border bg-input px-4 py-3 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-primary transition-colors ${
          showError
            ? "border-red-500 focus:ring-red-500/30"
            : "border-border"
        }`}
      />

      {showError && (
        <span className="text-xs text-red-500">
          Tell us what you mean by &ldquo;Other&rdquo;
        </span>
      )}
    </div>
  );
}

export default function FormSubmissionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { form, isLoading, error: fetchError } = usePublicForm(id);

  const {
    submit,
    loading: submitting,
    error: submitError,
    alreadySubmitted: alreadySubmittedViaSubmit,
    emailHasAccount,
  } = useSubmitForm();

  const [typedAnswers, setTypedAnswers] = useState({});
  const [otherAnswers, setOtherAnswers] = useState({});
  const [errors, setErrors] = useState({});
  const [files, setFiles] = useState({});

  const fileInputRefs = React.useRef({});
  const submittingRef = React.useRef(false);

  const [showSuccess, setShowSuccess] = useState(false);
  const [alreadySubmitted, setAlreadySubmitted] = useState(false);
  const [checkingSubmission, setCheckingSubmission] = useState(true);

  // Page navigation state.
  // This stores the actual path followed by the current user.
  const [activeSectionIndex, setActiveSectionIndex] = useState(0);
  const [visitedSectionIds, setVisitedSectionIds] = useState([]);

  // Reset form state when opening another form.
  useEffect(() => {
    setTypedAnswers({});
    setOtherAnswers({});
    setErrors({});
    setFiles({});
    setActiveSectionIndex(0);
    setVisitedSectionIds([]);
    setShowSuccess(false);
    setAlreadySubmitted(false);
    setCheckingSubmission(true);
    submittingRef.current = false;
  }, [id]);

  // Check whether the signed-in member has already submitted this form.
  useEffect(() => {
    if (!user?._id || !id) {
      setCheckingSubmission(false);
      return;
    }

    let cancelled = false;

    api
      .get(`/submissions/${user._id}/${id}`)
      .then(() => {
        if (!cancelled) setAlreadySubmitted(true);
      })
      .catch(() => {
        // A 404 is expected when the member has not submitted yet.
      })
      .finally(() => {
        if (!cancelled) setCheckingSubmission(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?._id, id]);

  // Support both the new sections structure and older flat forms.
  // The backend still uses "sections"; the public UI calls them Pages.
  const sections = useMemo(() => {
    if (form?.sections?.length) {
      return form.sections;
    }

    if (form?.fields?.length) {
      return [
        {
          id: "default",
          title: "",
          fields: form.fields,
        },
      ];
    }

    return [];
  }, [form]);

  const allFields = useMemo(
    () => sections.flatMap((section) => section.fields || []),
    [sections]
  );

  const currentSection = sections[activeSectionIndex] || null;
  const currentFields = useMemo(
    () => currentSection?.fields || [],
    [currentSection]
  );

  // Prefill identity fields for signed-in members.
  const answers = useMemo(
    () => ({
      ...prefillIdentityAnswers(allFields, user, typedAnswers),
      ...typedAnswers,
    }),
    [allFields, user, typedAnswers]
  );

  const badgeInfo = useMemo(
    () => (form ? getBadgeInfo(form.type) : null),
    [form]
  );

  // Get the user's current path up to the active page.
  // This excludes pages that the user visited and then went back from.
  const currentPath = useMemo(() => {
    if (!currentSection) return [];

    const currentPathIndex = visitedSectionIds.indexOf(
      currentSection.id
    );

    if (currentPathIndex === -1) {
      return [currentSection.id];
    }

    return visitedSectionIds.slice(0, currentPathIndex + 1);
  }, [currentSection, visitedSectionIds]);

  // Determine where the current page should go.
  // Matches backend sectionFlow.js: choice routes in option order take priority
  // over section.nextSection, which takes priority over sequential order.
  const nextDestination = useMemo(() => {
    if (!currentSection) return SUBMIT_DESTINATION;

    const resolveTarget = (candidate) => {
      if (!candidate) return null;
      if (candidate === SUBMIT_DESTINATION) return SUBMIT_DESTINATION;
      const targetIndex = sections.findIndex((s) => s.id === candidate);
      return targetIndex > activeSectionIndex ? candidate : null;
    };

    let routeDestination = null;

    for (const field of currentFields) {
      const routes = Array.isArray(field.routes) ? field.routes : [];
      if (routes.length === 0) continue;

      const selectedValue = answers[field.id];
      if (
        selectedValue === undefined ||
        selectedValue === null ||
        selectedValue === ""
      ) {
        continue;
      }

      const selected = Array.isArray(selectedValue)
        ? selectedValue
        : [selectedValue];

      const orderedOptions = Array.isArray(field.options) && field.options.length
        ? field.options
        : routes.map((r) => r.option);

      for (const opt of orderedOptions) {
        if (!selected.includes(opt)) continue;
        const match = routes.find((r) => r?.option === opt);
        if (match?.goToSection) {
          routeDestination = resolveTarget(match.goToSection);
          if (routeDestination) break;
        }
      }

      if (routeDestination) break;
    }

    return (
      routeDestination ||
      resolveTarget(currentSection.nextSection) ||
      sections[activeSectionIndex + 1]?.id ||
      SUBMIT_DESTINATION
    );
  }, [
    currentSection,
    currentFields,
    answers,
    sections,
    activeSectionIndex,
  ]);

  const isFinalStep = nextDestination === SUBMIT_DESTINATION;

  // Dynamic progress:
  // The total grows only when the next page becomes known.
  const currentPageNumber = Math.max(1, currentPath.length);

  const totalKnownPages =
    currentPageNumber + (isFinalStep ? 0 : 1);

  const progressPercentage = Math.round(
    (currentPageNumber / totalKnownPages) * 100
  );

  const handleChange = (fieldId, value) => {
    setTypedAnswers((prev) => ({
      ...prev,
      [fieldId]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [fieldId]: "",
    }));
  };

  const handleOtherChange = (fieldId, value) => {
    setOtherAnswers((prev) => ({
      ...prev,
      [fieldId]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [fieldId]: "",
    }));
  };

  const clearOtherText = (fieldId) => {
    setOtherAnswers((prev) => {
      if (!(fieldId in prev)) return prev;

      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  const {
    handleFileSelect,
    handleFileDrop,
    handleFileRemove,
  } = useFileUpload(setFiles, setErrors);

  // Submit only the fields belonging to the path the member actually followed.
  const submitCurrentPath = async (sectionPath) => {
    if (submittingRef.current) return;

    const pathFields = sections
      .filter((section) => sectionPath.includes(section.id))
      .flatMap((section) => section.fields || []);

    const fieldIds = new Set(pathFields.map((field) => field.id));

    const pathAnswers = Object.fromEntries(
      Object.entries(answers).filter(([fieldId]) =>
        fieldIds.has(fieldId)
      )
    );

    const pathFiles = Object.fromEntries(
      Object.entries(files).filter(([fieldId]) =>
        fieldIds.has(fieldId)
      )
    );

    const pathOtherAnswers = Object.fromEntries(
      Object.entries(otherAnswers).filter(([fieldId]) =>
        fieldIds.has(fieldId)
      )
    );

    const errs = validateSubmission(
      pathFields,
      pathAnswers,
      pathFiles,
      {
        otherAnswers: pathOtherAnswers,
      }
    );

    if (Object.keys(errs).length > 0) {
      setErrors(errs);

      const invalidFieldId = Object.keys(errs)[0];

      const invalidSectionIndex = sections.findIndex((section) =>
        section.fields?.some(
          (field) => field.id === invalidFieldId
        )
      );

      if (invalidSectionIndex !== -1) {
        const invalidSectionId = sections[invalidSectionIndex].id;
        const invalidPathIndex = sectionPath.indexOf(invalidSectionId);

        setActiveSectionIndex(invalidSectionIndex);

        if (invalidPathIndex !== -1) {
          setVisitedSectionIds(
            sectionPath.slice(0, invalidPathIndex + 1)
          );
        }
      }

      return;
    }

    submittingRef.current = true;

    try {
      const result = await submit(
        id,
        pathAnswers,
        pathFiles,
        pathOtherAnswers
      );

      if (result) {
        setShowSuccess(true);
      }
    } finally {
      submittingRef.current = false;
    }
  };

  // Validate the current page, then navigate or submit.
  const handleNext = async (e) => {
    e.preventDefault();

    if (!currentSection) return;

    const errs = validateSubmission(
      currentFields,
      answers,
      files,
      { otherAnswers }
    );

    if (Object.keys(errs).length > 0) {
      setErrors((prev) => ({
        ...prev,
        ...errs,
      }));
      return;
    }

    setErrors({});

    // Keep only the path up to the current page.
    const currentPathIndex = visitedSectionIds.indexOf(
      currentSection.id
    );

    const pathSoFar =
      currentPathIndex === -1
        ? [currentSection.id]
        : visitedSectionIds.slice(0, currentPathIndex + 1);

    // Final page: submit only the answers from the actual path.
    if (nextDestination === SUBMIT_DESTINATION) {
      await submitCurrentPath(pathSoFar);
      return;
    }

    const nextIndex = sections.findIndex(
      (section) => section.id === nextDestination
    );

    // Prevent invalid destinations and navigation loops.
    if (
      nextIndex === -1 ||
      pathSoFar.includes(nextDestination)
    ) {
      setErrors({
        form:
          "The next page could not be found. Please contact the form administrator.",
      });
      return;
    }

    // Add the destination to the user's actual path.
    setVisitedSectionIds([...pathSoFar, nextDestination]);
    setActiveSectionIndex(nextIndex);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Navigate back along the path the member actually followed.
  const handleBack = () => {
    if (!currentSection) return;

    const currentPathIndex = visitedSectionIds.indexOf(
      currentSection.id
    );

    if (currentPathIndex <= 0) return;

    const previousSectionId =
      visitedSectionIds[currentPathIndex - 1];

    const previousIndex = sections.findIndex(
      (section) => section.id === previousSectionId
    );

    if (previousIndex !== -1) {
      // Remove pages after the previous page.
      // This is important if the user changes their routing answer.
      setVisitedSectionIds(
        visitedSectionIds.slice(0, currentPathIndex)
      );

      setActiveSectionIndex(previousIndex);
      setErrors({});
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const renderField = (field) => {
    const showError = errors[field.id];

    switch (field.type) {
      case "TextArea":
        return (
          <div key={field.id} className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted">
              {field.label}
              {field.required && (
                <RequiredAsterisk color="text-primary" />
              )}
            </label>

            <textarea
              value={answers[field.id] || ""}
              onChange={(e) =>
                handleChange(field.id, e.target.value)
              }
              placeholder={field.placeholder || "Your answer"}
              rows={4}
              className={`w-full rounded-lg border bg-input px-4 py-3 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-primary transition-colors resize-none ${
                showError
                  ? "border-red-500 focus:ring-red-500/30"
                  : "border-border"
              }`}
            />

            {showError && (
              <span className="text-xs text-red-500">
                {showError}
              </span>
            )}
          </div>
        );

      case "Dropdown": {
        const pickedOther = isOtherOption(answers[field.id]);

        return (
          <div key={field.id} className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted">
              {field.label}
              {field.required && (
                <RequiredAsterisk color="text-primary" />
              )}
            </label>

            <div className="relative">
              <select
                value={answers[field.id] || ""}
                onChange={(e) => {
                  const value = e.target.value;

                  if (!isOtherOption(value)) {
                    clearOtherText(field.id);
                  }

                  handleChange(field.id, value);
                }}
                className={`w-full appearance-none rounded-lg border bg-input px-4 py-3 pr-10 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors ${
                  showError
                    ? "border-red-500 focus:ring-red-500/30"
                    : "border-border"
                }`}
              >
                <option value="" disabled>
                  Select {field.label.toLowerCase()}
                </option>

                {field.options?.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>

              <ChevronDown
                size={16}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
              />
            </div>

            {pickedOther && (
              <OtherSpecifyInput
                field={field}
                value={otherAnswers[field.id] || ""}
                onChange={(value) =>
                  handleOtherChange(field.id, value)
                }
                showError={
                  Boolean(showError) &&
                  !String(otherAnswers[field.id] || "").trim()
                }
              />
            )}

            {showError && (
              <span className="text-xs text-red-500">
                {showError}
              </span>
            )}
          </div>
        );
      }

      case "Checkbox": {
        const chosen = answers[field.id] || [];
        const pickedOther = chosen.some(isOtherOption);

        return (
          <div key={field.id} className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
              {field.label}
              {field.required && (
                <RequiredAsterisk color="text-primary" />
              )}
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
              {field.options?.map((opt) => {
                const checked = (
                  answers[field.id] || []
                ).includes(opt);

                return (
                  <label
                    key={opt}
                    className={`flex items-center gap-3 px-4 py-3 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? "border-primary bg-primary/5 dark:bg-primary/10"
                        : "border-border bg-input hover:border-primary/50"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? "bg-primary border-primary"
                          : "border-muted"
                      }`}
                    >
                      {checked && (
                        <svg
                          className="w-3 h-3 text-white"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={3}
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                      )}
                    </div>

                    <input
                      type="checkbox"
                      value={opt}
                      checked={checked}
                      onChange={(e) => {
                        const current = answers[field.id] || [];

                        if (
                          isOtherOption(opt) &&
                          !e.target.checked
                        ) {
                          clearOtherText(field.id);
                        }

                        const next = e.target.checked
                          ? [...current, opt]
                          : current.filter((value) => value !== opt);

                        handleChange(field.id, next);
                      }}
                      className="sr-only"
                    />

                    <span className="text-sm text-foreground font-medium">
                      {opt}
                    </span>
                  </label>
                );
              })}
            </div>

            {pickedOther && (
              <OtherSpecifyInput
                field={field}
                value={otherAnswers[field.id] || ""}
                onChange={(value) =>
                  handleOtherChange(field.id, value)
                }
                showError={
                  Boolean(showError) &&
                  !String(otherAnswers[field.id] || "").trim()
                }
              />
            )}

            {showError && (
              <span className="text-xs text-red-500">
                {showError}
              </span>
            )}
          </div>
        );
      }

      case "FileUpload": {
        const selectedFile = files[field.id];

        return (
          <div key={field.id} className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted">
              {field.label}
              {field.required && (
                <RequiredAsterisk color="text-primary" />
              )}
            </label>

            {selectedFile ? (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-input px-4 py-3">
                <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
                  <Upload size={14} className="text-primary" />
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-sm text-foreground font-medium truncate">
                    {selectedFile.name}
                  </p>

                  <p className="text-xs text-muted">
                    {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleFileRemove(field.id)}
                  className="p-1.5 rounded-full hover:bg-red-50 dark:hover:bg-red-900/20 text-muted hover:text-red-500 transition-colors"
                  aria-label="Remove file"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleFileDrop(field.id, e)}
                onClick={() =>
                  fileInputRefs.current[field.id]?.click()
                }
                className="flex flex-col items-center justify-center gap-2 py-6 rounded-lg border-2 border-dashed border-border bg-input hover:border-primary/50 hover:bg-primary/5 transition-colors cursor-pointer"
              >
                <Upload size={18} className="text-muted" />

                <span className="text-sm text-muted font-medium">
                  Drop your file here
                </span>

                <span className="text-[11px] text-muted/60">
                  PDF, Images, Docs · Max 10 MB
                </span>
              </div>
            )}

            <input
              ref={(el) => {
                fileInputRefs.current[field.id] = el;
              }}
              type="file"
              accept={ACCEPTED_FILE_EXTENSIONS}
              className="hidden"
              onChange={(e) =>
                handleFileSelect(field.id, e.target.files[0])
              }
            />

            {showError && (
              <span className="text-xs text-red-500">
                {showError}
              </span>
            )}
          </div>
        );
      }

      default:
        return (
          <div key={field.id} className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted">
              {field.label}
              {field.required && (
                <RequiredAsterisk color="text-primary" />
              )}
            </label>

            <input
              type="text"
              value={answers[field.id] || ""}
              onChange={(e) =>
                handleChange(field.id, e.target.value)
              }
              placeholder={field.placeholder || "Your answer"}
              className={`w-full rounded-lg border bg-input px-4 py-3 text-sm text-foreground placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-primary transition-colors ${
                showError
                  ? "border-red-500 focus:ring-red-500/30"
                  : "border-border"
              }`}
            />

            {showError && (
              <span className="text-xs text-red-500">
                {showError}
              </span>
            )}
          </div>
        );
    }
  };

  // Loading skeleton.
  if (isLoading) {
    return (
      <section className="py-20 px-4">
        <div className="max-w-lg mx-auto animate-pulse space-y-5">
          <div className="h-5 w-24 rounded-md bg-card-alt" />
          <div className="h-8 w-3/4 rounded bg-card-alt" />
          <div className="h-4 w-full rounded bg-card-alt" />
          <div className="border-t border-border my-4" />

          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-4 w-20 rounded bg-card-alt" />
              <div className="h-11 w-full rounded-lg bg-card-alt" />
            </div>
          ))}

          <div className="h-11 w-full rounded-lg bg-card-alt" />
        </div>
      </section>
    );
  }

  // Error state.
  if (fetchError) {
    return (
      <section className="py-20 px-4">
        <div className="max-w-lg mx-auto text-center">
          <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center mx-auto mb-4">
            <span className="text-red-500 text-xl font-bold">!</span>
          </div>

          <h2 className="text-xl font-bold text-foreground mb-2">
            Form Not Found
          </h2>

          <p className="text-muted text-sm">{fetchError}</p>

          <button
            type="button"
            onClick={() => navigate("/applications")}
            className="mt-6 px-5 py-2 text-sm font-medium text-primary border border-primary/20 rounded-lg hover:bg-primary/5 transition-colors"
          >
            ← Back to Forms
          </button>
        </div>
      </section>
    );
  }

  if (!form) return null;

  // Login requirement.
  if (form.requiresLogin && !user) {
    return (
      <section className="min-h-[60vh] flex flex-col items-center justify-center px-4 py-16">
        <div className="max-w-md w-full text-center bg-card-alt border border-border rounded-xl p-8">
          <h1 className="text-xl font-bold text-foreground mb-2">
            Login required
          </h1>

          <p className="text-sm text-muted leading-relaxed mb-6">
            This form requires an account before you can submit your response.
          </p>

          <button
            type="button"
            onClick={() => navigate("/login")}
            className="w-full py-3 rounded-lg text-sm font-semibold text-white bg-primary hover:bg-primary-dark transition-colors duration-200"
          >
            Go to Login
          </button>
        </div>
      </section>
    );
  }

  const hasSubmitted =
    alreadySubmitted || alreadySubmittedViaSubmit;

  return (
    <section className="py-20 px-4">
      <div className="max-w-lg mx-auto">
        <div className="bg-card-alt border border-border rounded-xl p-8">
          {checkingSubmission ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            </div>
          ) : hasSubmitted ? (
            <div className="flex flex-col items-center text-center py-6">
              <div className="w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-5">
                <CheckCircle
                  size={32}
                  className="text-green-600 dark:text-green-400"
                />
              </div>

              <h2 className="text-xl font-bold text-foreground mb-2">
                Already Submitted
              </h2>

              <p className="text-sm text-muted max-w-sm">
                You have already submitted <strong>{form.title}</strong>. If you need to make changes, please contact the branch committee.
              </p>

              <button
                type="button"
                onClick={() => navigate("/applications")}
                className="mt-6 px-5 py-2 text-sm font-medium text-primary border border-primary/20 rounded-lg hover:bg-primary/5 transition-colors"
              >
                ← Back to Forms
              </button>
            </div>
          ) : (
            <>
              {/* Badge */}
              {badgeInfo && (
                <span
                  className={`inline-block text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full mb-4 ${badgeInfo.badge}`}
                  style={badgeInfo.badgeStyle}
                >
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full shrink-0 mr-2"
                    style={{ backgroundColor: badgeInfo.dotColor }}
                  />
                  {badgeInfo.label}
                </span>
              )}

              {/* Title */}
              <h1 className="text-2xl font-bold text-foreground mb-2">
                {form.title}
              </h1>

              {/* Description */}
              {form.description && (
                <p className="text-sm text-muted leading-relaxed mb-4">
                  {form.description}
                </p>
              )}

              {/* Required fields note */}
              <div className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-border bg-input text-xs text-muted mb-6">
                Fields marked with{" "}
                <RequiredAsterisk color="text-primary" /> are required
              </div>

              <div className="border-t border-border mb-6" />

              {/* Form */}
              <form
                onSubmit={handleNext}
                className="flex flex-col gap-5"
              >
                {/* Dynamic Page Progress */}
                {sections.length > 1 && (
                  <div className="mb-2">
                    <div className="flex items-center justify-between text-xs text-muted mb-2">
                      <span>
                        Page {currentPageNumber} of {totalKnownPages}
                      </span>

                      <span>{progressPercentage}%</span>
                    </div>

                    <div className="h-1.5 rounded-full bg-border overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all duration-300"
                        style={{
                          width: `${progressPercentage}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Current Page Title */}
                {currentSection?.title && (
                  <div className="mb-1">
                    <h2 className="text-lg font-bold text-foreground">
                      {currentSection.title}
                    </h2>

                    {currentSection.description && (
                      <p className="text-sm text-muted mt-1">
                        {currentSection.description}
                      </p>
                    )}
                  </div>
                )}

                {/* Current Page Fields Only */}
                {currentFields.map((field) => renderField(field))}

                {errors.form && (
                  <p className="text-sm text-red-500">
                    {errors.form}
                  </p>
                )}

                {/* Submit error */}
                {submitError && (
                  <div className="rounded-lg border border-red-400/30 bg-red-50 dark:bg-red-900/20 p-3">
                    <p className="text-sm font-medium text-red-600 dark:text-red-400">
                      {submitError}
                    </p>

                    {emailHasAccount && (
                      <button
                        type="button"
                        onClick={() => navigate("/login")}
                        className="mt-2 w-full py-2 rounded-lg text-sm font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors duration-200"
                      >
                        Go to Login
                      </button>
                    )}
                  </div>
                )}

                <div className="border-t border-border" />

                {/* Navigation buttons */}
                <div className="flex gap-3">
                  {currentPath.length > 1 && (
                    <button
                      type="button"
                      onClick={handleBack}
                      disabled={submitting}
                      className="flex-1 py-3 rounded-lg text-sm font-semibold text-foreground border border-border hover:bg-input transition-colors disabled:opacity-60"
                    >
                      ← Back
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-3 rounded-lg text-sm font-semibold text-white bg-primary hover:bg-primary-dark transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed bg-primary-linear"
                  >
                    {submitting
                      ? "Submitting..."
                      : isFinalStep
                        ? "Submit Application →"
                        : "Continue →"}
                  </button>
                </div>
              </form>
            </>
          )}

          {/* Expiration notice */}
          {form.endDate && (
            <p className="mt-3 text-xs md:text-sm text-muted mb-4">
              This form will not accept responses after{" "}
              {new Date(form.endDate).toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
              .
            </p>
          )}
        </div>

        {/* Footer microcopy */}
        <p className="text-[11px] mt-3 text-muted/60 text-center leading-relaxed">
          Your data is handled in accordance with IEEE privacy policy.
        </p>
      </div>

      <FooterAlt tagline="Keep an eye on your email for responses" />

      {/* Success Modal */}
      <FormSubmissionSuccessModal
        isOpen={showSuccess}
        formTitle={form.title}
        onBackToHome={() => navigate("/applications")}
      />
    </section>
  );
}