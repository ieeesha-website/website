import { useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../../utils/api";
import { useAuth } from "../../../context/AuthContext";
import { canWrite } from "../../../utils/roleAccess";
import {
  ALLOWED_TYPES,
  isOptionsType,
  entersOptionsType,
  withOtherOption,
} from "../../../data/fieldTypes";
import { slugifyFieldLabel } from "../../../utils/fieldId";
import {
  buildDefaultFields,
  isIdentityField,
} from "../../../utils/formIdentity";

const SUBMIT = "__submit__";
const SECTION_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const INITIAL_FORM_DATA = {
  title: "",
  type: "",
  description: "",
  startDate: "",
  endDate: "",
  maxSubmissions: "",
  requiresLogin: false,
  sendEmailOnSubmission: false,
  submissionEmailSubject: "",
  submissionEmailBody: "",
};

/* -------------------------------------------------------------------------- */
/*                              Helper Functions                              */
/* -------------------------------------------------------------------------- */

const createSectionId = (title, existingIds = []) => {
  const base = (slugifyFieldLabel(title) || "page").slice(0, 48);
  const used = new Set(existingIds);

  let candidate = base;
  let counter = 2;

  while (used.has(candidate) || candidate === SUBMIT) {
    candidate = `${base}_${counter++}`;
  }

  return candidate;
};

const normalizeOption = (option) =>
  String(option || "").trim().toLowerCase();

const isOtherOption = (option) =>
  normalizeOption(option) === "other";

const isConditionalDropdown = (field) =>
  field?.type === "Dropdown";

const createInitialSections = () => [
  {
    id: "about-you",
    title: "About You",
    description: "",
    nextSection: "",
    fields: buildDefaultFields(),
  },
];

/* -------------------------------------------------------------------------- */
/*                    Automatic Conditional Questions                         */
/* -------------------------------------------------------------------------- */

/**
 * Each Dropdown option gets its own generated section.
 *
 * Example:
 *
 * Status:
 *   Student  -> Student
 *   Graduate -> Graduate
 *   Employee -> Employee
 *   Other    -> Submit form
 *
 * Generated sections are normal backend sections.
 * The generatedByFieldId and generatedForOption properties
 * are internal metadata and are not included in the payload.
 *
 * The admin can override where each option goes through
 * field.optionDestinations (internal, not sent to the backend).
 */
function syncConditionalSections(sections, sourceFieldId) {
  if (!sourceFieldId) {
    return sections;
  }

  const existingGeneratedPages = sections.filter(
    (section) => section.generatedByFieldId === sourceFieldId
  );

  // Remove old generated sections before rebuilding them.
  const baseSections = sections.filter(
    (section) => section.generatedByFieldId !== sourceFieldId
  );

  const sourceSectionIndex = baseSections.findIndex((section) =>
    section.fields?.some((field) => field.id === sourceFieldId)
  );

  // The source field was removed.
  if (sourceSectionIndex === -1) {
    return baseSections;
  }

  const sourceSection = baseSections[sourceSectionIndex];

  const sourceFieldIndex = sourceSection.fields.findIndex(
    (field) => field.id === sourceFieldId
  );

  const sourceField = sourceSection.fields[sourceFieldIndex];
  const savedGeneratedPages = [
    ...existingGeneratedPages,
    ...(sourceField.conditionalSections || []),
  ];

  const existingPagesByOption = new Map(
    savedGeneratedPages.map((section) => [
      normalizeOption(section.generatedForOption),
      section,
    ])
  );

  // Turning the toggle off hides the generated pages without losing
  // the questions already entered for each option.
  if (
    !isConditionalDropdown(sourceField) ||
    sourceField.conditionalLogicEnabled === false
  ) {
    const removedIds = new Set(
      existingGeneratedPages.map((section) => section.id)
    );

    return baseSections.map((section) => ({
      ...section,
      nextSection: removedIds.has(section.nextSection)
        ? ""
        : section.nextSection,
      fields: (section.fields || []).map((field) =>
        field.id === sourceFieldId
          ? {
              ...field,
              routes: [],
              conditionalSections: isConditionalDropdown(field)
                ? savedGeneratedPages
                : undefined,
            }
          : {
              ...field,
              routes: (field.routes || []).filter(
                (route) => !removedIds.has(route.goToSection)
              ),
            }
      ),
    }));
  }

  const options = (sourceField.options || [])
    .map((option) => String(option).trim())
    .filter(Boolean);

  const conditionalOptions = options.filter(
    (option) => !isOtherOption(option)
  );

  const usedIds = new Set(
    baseSections.map((section) => section.id)
  );

  const generatedPages = conditionalOptions.map((option) => {
    const optionKey = normalizeOption(option);

    const existingPage = existingPagesByOption.get(optionKey);

    const title = option;

    const id =
      existingPage?.id ||
      createSectionId(title, usedIds);

    usedIds.add(id);

    return {
      id,
      title,
      description: existingPage?.description || "",
      nextSection: SUBMIT,
      fields: existingPage?.fields || [],

      // Internal metadata.
      generatedByFieldId: sourceFieldId,
      generatedForOption: option,
    };
  });

  // Connect each option to a destination.
  // Default: its own generated section ("Other" submits the form).
  // If the admin picked a destination for the option, that wins.
  const validIds = new Set([
    ...baseSections.map((section) => section.id),
    ...generatedPages.map((page) => page.id),
    SUBMIT,
  ]);

  const routes = options
    .map((option) => {
      const generated = generatedPages.find(
        (page) =>
          normalizeOption(page.generatedForOption) === normalizeOption(option)
      );

      const saved = sourceField.optionDestinations?.[normalizeOption(option)];

      const goToSection =
        saved !== undefined && (saved === "" || validIds.has(saved))
          ? saved
          : generated
            ? generated.id
            : SUBMIT;

      return goToSection ? { option, goToSection } : null;
    })
    .filter(Boolean);

  const updatedSourceSection = {
    ...sourceSection,

    fields: sourceSection.fields.map((field, index) =>
      index === sourceFieldIndex
        ? {
            ...field,
            routes,
            conditionalSections: undefined,
          }
        : field
    ),
  };

  const updatedSections = [...baseSections];

  updatedSections[sourceSectionIndex] = updatedSourceSection;

  // Keep the generated sections immediately after their Dropdown section.
  updatedSections.splice(
    sourceSectionIndex + 1,
    0,
    ...generatedPages
  );

  return updatedSections;
}

/* -------------------------------------------------------------------------- */
/*                                  Main Hook                                 */
/* -------------------------------------------------------------------------- */

export function useCreateForm() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    ...INITIAL_FORM_DATA,
  });

  const [sections, setSections] = useState(createInitialSections);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});

  const isAuthorized = canWrite(user?.role);

  const fieldsList = useMemo(
    () => sections.flatMap((section) => section.fields || []),
    [sections]
  );

  const fieldCount = sections
    .filter((section) => !section.generatedByFieldId)
    .reduce((total, section) => total + (section.fields || []).length, 0);

  const updateField = useCallback((key, value) => {
    setFormData((prev) => ({
      ...prev,
      [key]: value,
    }));
  }, []);

  /* ---------------------------------------------------------------------- */
  /*                              Section Operations                        */
  /* ---------------------------------------------------------------------- */

  const addSection = useCallback(() => {
    setSections((prev) => {
      const title = `Page ${prev.length + 1}`;

      return [
        ...prev,
        {
          id: createSectionId(
            title,
            prev.map((page) => page.id)
          ),
          title,
          description: "",
          nextSection: "",
          fields: [],
        },
      ];
    });
  }, []);

  const updateSectionAt = useCallback((sectionIndex, patch) => {
    setSections((prev) =>
      prev.map((section, index) =>
        index === sectionIndex
          ? {
              ...section,
              ...patch,
              id: section.id,
            }
          : section
      )
    );
  }, []);

  const removeSectionAt = useCallback((sectionIndex) => {
    setSections((prev) => {
      if (prev.length <= 1 || sectionIndex === 0) {
        return prev;
      }

      const removedSection = prev[sectionIndex];

      // Generated sections are managed by their Dropdown.
      if (removedSection?.generatedByFieldId) {
        return prev;
      }

      const removedId = removedSection?.id;

      const updated = prev.filter(
        (_, index) => index !== sectionIndex
      );

      return updated.map((section) => ({
        ...section,

        nextSection:
          section.nextSection === removedId
            ? ""
            : section.nextSection,

        fields: (section.fields || []).map((field) => ({
          ...field,
          routes: (field.routes || []).filter(
            (route) => route.goToSection !== removedId
          ),
        })),
      }));
    });
  }, []);

  const moveSection = useCallback((from, to) => {
    setSections((prev) => {
      if (
        from === to ||
        from < 0 ||
        to < 0 ||
        from >= prev.length ||
        to >= prev.length
      ) {
        return prev;
      }

      const updated = [...prev];
      const [moved] = updated.splice(from, 1);

      updated.splice(to, 0, moved);

      return updated;
    });
  }, []);

  /* ---------------------------------------------------------------------- */
  /*                              Field Operations                          */
  /* ---------------------------------------------------------------------- */

  const addField = useCallback((sectionIndex, field = {}) => {
    setSections((prev) => {
      const updated = prev.map((section, index) => {
        if (index !== sectionIndex) {
          return section;
        }

        const newField = {
          id: crypto.randomUUID(),
          label: "",
          type: "TextInput",
          required: false,
          ...field,
        };

        if (newField.type === "Dropdown") {
          newField.conditionalLogicEnabled =
            field.conditionalLogicEnabled !== false;
        }

        if (isOptionsType(newField.type)) {
          const initialOptions = newField.options?.length
            ? newField.options
            : ["Option 1"];

          newField.options =
            newField.type === "Dropdown"
              ? initialOptions
              : withOtherOption(initialOptions);

          newField.routes = newField.routes || [];
        }

        return {
          ...section,
          fields: [...section.fields, newField],
        };
      });

      const addedField = updated[sectionIndex]?.fields?.at(-1);

      if (isConditionalDropdown(addedField)) {
        return syncConditionalSections(
          updated,
          addedField.id
        );
      }

      return updated;
    });
  }, []);

  const updateFieldAt = useCallback(
    (sectionIndex, fieldIndex, patch) => {
      setSections((prev) => {
        const updatedSections = prev.map((section, sIndex) => {
          if (sIndex !== sectionIndex) {
            return section;
          }

          const current = section.fields[fieldIndex];

          if (!current) {
            return section;
          }

          const updatedFields = [...section.fields];

          const next = isIdentityField(current)
            ? {
                ...current,
                ...patch,
                label: current.label,
                type: current.type,
                required: true,
              }
            : {
                ...current,
                ...patch,
              };

          if (next.type === "Dropdown" && current.type !== "Dropdown") {
            next.conditionalLogicEnabled = true;
          }

          if (!isOptionsType(next.type)) {
            updatedFields[fieldIndex] = {
              ...next,
              options: undefined,
              routes: [],
            };
          } else if (entersOptionsType(current.type, next.type)) {
            updatedFields[fieldIndex] = {
              ...next,
              options:
                next.type === "Dropdown"
                  ? (next.options?.length ? next.options : ["Option 1"])
                  : withOtherOption(next.options),
              routes: [],
            };
          } else {
            const currentOptions = next.options || ["Option 1"];
            updatedFields[fieldIndex] = {
              ...next,
              options:
                next.type === "Dropdown"
                  ? currentOptions
                  : withOtherOption(currentOptions),
              routes: next.routes || [],
            };
          }

          return {
            ...section,
            fields: updatedFields,
          };
        });

        const updatedField =
          updatedSections[sectionIndex]?.fields?.[fieldIndex];

        if (updatedField?.id) {
          return syncConditionalSections(
            updatedSections,
            updatedField.id
          );
        }

        return updatedSections;
      });
    },
    []
  );

  const removeFieldAt = useCallback(
    (sectionIndex, fieldIndex) => {
      setSections((prev) => {
        const section = prev[sectionIndex];

        if (!section) {
          return prev;
        }

        const field = section.fields[fieldIndex];

        if (!field || isIdentityField(field)) {
          return prev;
        }

        const updated = prev.map((item, index) =>
          index === sectionIndex
            ? {
                ...item,
                fields: item.fields.filter(
                  (_, position) => position !== fieldIndex
                ),
              }
            : item
        );

        // Synchronize generated sections when their source field is removed.
        if (isConditionalDropdown(field)) {
          return syncConditionalSections(updated, field.id);
        }

        return updated;
      });
    },
    []
  );

  const moveField = useCallback(
    (sectionIndex, from, to) => {
      setSections((prev) =>
        prev.map((section, sIndex) => {
          if (sIndex !== sectionIndex) {
            return section;
          }

          if (
            from === to ||
            from < 0 ||
            to < 0 ||
            from >= section.fields.length ||
            to >= section.fields.length
          ) {
            return section;
          }

          const updated = [...section.fields];
          const [moved] = updated.splice(from, 1);

          updated.splice(to, 0, moved);

          return {
            ...section,
            fields: updated,
          };
        })
      );
    },
    []
  );

  /* ---------------------------------------------------------------------- */
  /*                                Validation                              */
  /* ---------------------------------------------------------------------- */

  const validate = useCallback(() => {
    const newErrors = {};
    const fieldErrors = {};
    const sectionErrors = {};

    if (!formData.title.trim()) {
      newErrors.title = "Form title is required";
    }

    if (!formData.type.trim()) {
      newErrors.type = "Form type is required";
    }

    if (formData.maxSubmissions !== "") {
      const num = Number(formData.maxSubmissions);

      if (!Number.isInteger(num) || num <= 0) {
        newErrors.maxSubmissions = "Must be a positive number";
      }
    }

    if (formData.startDate && formData.endDate) {
      if (
        new Date(formData.endDate) <
        new Date(formData.startDate)
      ) {
        newErrors.endDate =
          "End date cannot be before start date";
      }
    }

    if (
      formData.sendEmailOnSubmission &&
      !formData.submissionEmailBody.trim()
    ) {
      newErrors.submissionEmailBody =
        "Write the message to send, or turn the email off";
    }

    if (sections.length === 0) {
      newErrors.sections = "Add at least one page";

      return {
        ...newErrors,
        fieldErrors,
        sectionErrors,
      };
    }

    const sectionIds = new Set();
    const fieldIds = new Map();

    sections.forEach((section, sectionIndex) => {
      const sectionProblems = [];

      if (!section.title.trim()) {
        sectionProblems.push("Page title is required");
      }

      if (
        !section.id ||
        !SECTION_ID_RE.test(section.id) ||
        section.id === SUBMIT
      ) {
        sectionProblems.push("Invalid page ID");
      }

      if (sectionIds.has(section.id)) {
        sectionProblems.push("Page IDs must be unique");
      }

      sectionIds.add(section.id);

      if (
        !Array.isArray(section.fields) ||
        section.fields.length === 0
      ) {
        sectionProblems.push(
          "Add at least one field to this section"
        );
      }

      if (section.nextSection) {
        const targetIndex = sections.findIndex(
          (item) => item.id === section.nextSection
        );

        if (
          section.nextSection !== SUBMIT &&
          (targetIndex === -1 || targetIndex <= sectionIndex)
        ) {
          sectionProblems.push(
            "Default destination must be a later section or Submit"
          );
        }
      }

      let routingFieldCount = 0;

      (section.fields || []).forEach((field, fieldIndex) => {
        const label = String(field.label ?? "").trim();

        if (!fieldErrors[sectionIndex]) {
          fieldErrors[sectionIndex] = {};
        }

        if (!label) {
          fieldErrors[sectionIndex][fieldIndex] =
            "Field label is required";
          return;
        }

        if (!ALLOWED_TYPES.includes(field.type)) {
          fieldErrors[sectionIndex][fieldIndex] =
            "Choose a valid field type";
          return;
        }

        const generatedId = slugifyFieldLabel(label);

        if (!generatedId) {
          fieldErrors[sectionIndex][fieldIndex] =
            "Use a label containing at least one letter or number";
          return;
        }

        if (fieldIds.has(generatedId)) {
          fieldErrors[sectionIndex][fieldIndex] =
            "Duplicates an earlier field label";

          const previous = fieldIds.get(generatedId);

          fieldErrors[previous.sectionIndex][
            previous.fieldIndex
          ] = "This field label is duplicated";
        } else {
          fieldIds.set(generatedId, {
            sectionIndex,
            fieldIndex,
          });
        }

        if (isOptionsType(field.type)) {
          const options = (field.options || [])
            .map((option) => String(option).trim())
            .filter(Boolean);

          if (options.length === 0) {
            fieldErrors[sectionIndex][fieldIndex] =
              "Add at least one option";
          } else if (
            new Set(options.map(normalizeOption)).size !==
            options.length
          ) {
            fieldErrors[sectionIndex][fieldIndex] =
              "Options must be unique";
          }
        }

        const routes = field.routes || [];

        if (routes.length > 0) {
          routingFieldCount++;

          if (!["Dropdown", "Checkbox"].includes(field.type)) {
            fieldErrors[sectionIndex][fieldIndex] =
              "Only Dropdown and Checkbox fields can have routes";
          }

          const seenOptions = new Set();

          routes.forEach((route) => {
            if (
              !route.option ||
              !(field.options || []).includes(route.option)
            ) {
              fieldErrors[sectionIndex][fieldIndex] =
                "Each route must use an existing option";
            }

            const normalizedRouteOption = normalizeOption(
              route.option
            );

            if (seenOptions.has(normalizedRouteOption)) {
              fieldErrors[sectionIndex][fieldIndex] =
                "An option cannot have more than one route";
            }

            seenOptions.add(normalizedRouteOption);

            const targetIndex =
              route.goToSection === SUBMIT
                ? sections.length
                : sections.findIndex(
                    (item) => item.id === route.goToSection
                  );

            if (
              targetIndex === -1 ||
              targetIndex <= sectionIndex
            ) {
              fieldErrors[sectionIndex][fieldIndex] =
                "Route destination must be a later section or Submit";
            }
          });
        }
      });

      if (routingFieldCount > 1) {
        sectionProblems.push(
          "Only one field per section can control navigation"
        );
      }

      if (sectionProblems.length > 0) {
        sectionErrors[sectionIndex] =
          sectionProblems.join(". ");
      }
    });

    const hasIdentityFields = ["Full Name", "Email"].every(
      (label) =>
        sections[0]?.fields.some(
          (field) =>
            isIdentityField(field) && field.label === label
        )
    );

    if (!hasIdentityFields) {
      newErrors.fields =
        "Full Name and Email must remain in the first section";
    }

    Object.keys(fieldErrors).forEach((sectionIndex) => {
      if (
        Object.keys(fieldErrors[sectionIndex]).length === 0
      ) {
        delete fieldErrors[sectionIndex];
      }
    });

    return {
      ...newErrors,
      fieldErrors,
      sectionErrors,
    };
  }, [formData, sections]);

  /* ---------------------------------------------------------------------- */
  /*                              Backend Payload                            */
  /* ---------------------------------------------------------------------- */

  const buildPayload = useCallback(() => {
    const payload = {
      title: formData.title.trim(),
      type: formData.type.trim(),
      requiresLogin: Boolean(formData.requiresLogin),

      sections: sections.map((section) => {
        const sectionPayload = {
          id: section.id,
          title: section.title.trim(),

          fields: section.fields.map((field) => {
            const fieldPayload = {
              label: field.label.trim(),
              type: field.type,
              required: isIdentityField(field)
                ? true
                : Boolean(field.required),
            };

            if (isOptionsType(field.type)) {
              fieldPayload.options = (field.options || [])
                .map((option) => String(option).trim())
                .filter(Boolean);
            }

            if (field.routes?.length) {
              fieldPayload.routes = field.routes.map((route) => ({
                option: route.option,
                goToSection: route.goToSection,
              }));
            }

            return fieldPayload;
          }),
        };

        if (section.description?.trim()) {
          sectionPayload.description =
            section.description.trim();
        }

        if (section.nextSection) {
          sectionPayload.nextSection = section.nextSection;
        }

        return sectionPayload;
      }),

      sendEmailOnSubmission: Boolean(
        formData.sendEmailOnSubmission
      ),
    };

    if (formData.description.trim()) {
      payload.description = formData.description.trim();
    }

    if (formData.startDate) {
      payload.startDate = new Date(
        formData.startDate
      ).toISOString();
    }

    if (formData.endDate) {
      payload.endDate = new Date(
        `${formData.endDate}T23:59:59.999Z`
      ).toISOString();
    }

    if (formData.maxSubmissions !== "") {
      payload.maxSubmissions = Number(
        formData.maxSubmissions
      );
    }

    if (formData.sendEmailOnSubmission) {
      payload.submissionEmailSubject =
        formData.submissionEmailSubject.trim();

      payload.submissionEmailBody =
        formData.submissionEmailBody.trim();
    }

    return payload;
  }, [formData, sections]);

  /* ---------------------------------------------------------------------- */
  /*                                   Submit                                */
  /* ---------------------------------------------------------------------- */

  const handleSubmit = useCallback(async () => {
    setErrors({});

    if (!isAuthorized) {
      setErrors({
        general: "You do not have permission to create forms.",
      });
      return;
    }

    const validationErrors = validate();

    const hasErrors = Object.entries(validationErrors).some(
      ([key, value]) =>
        key === "fieldErrors" || key === "sectionErrors"
          ? Object.keys(value || {}).length > 0
          : Boolean(value)
    );

    if (hasErrors) {
      setErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = buildPayload();

  

      await api.post("/form", payload);

      setFormData({ ...INITIAL_FORM_DATA });
      setSections(createInitialSections());

      navigate("/dashboard/forms");
    } catch (error) {
      const status = error.response?.status;
      const data = error.response?.data || {};

      const serverMsg =
        data.message ||
        data.error ||
        data.msg ||
        data.detail ||
        (typeof data === "string" ? data : null);

      if (data.errors && typeof data.errors === "object") {
        setErrors({
          general:
            serverMsg ||
            "Validation failed. Please check your inputs.",
        });
      } else if (status === 401 || status === 403) {
        setErrors({
          general:
            serverMsg ||
            "You are not authorized to perform this action.",
        });
      } else {
        setErrors({
          general:
            serverMsg ||
            (status === 400
              ? "Validation failed. Please check your inputs."
              : "Something went wrong, please try again."),
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [isAuthorized, validate, buildPayload, navigate]);

  return {
    formData,
    updateField,

    sections,
    fieldsList,
    fieldCount,

    addSection,
    updateSectionAt,
    removeSectionAt,
    moveSection,

    addField,
    updateFieldAt,
    removeFieldAt,
    moveField,

    handleSubmit,
    isSubmitting,
    errors,
    isAuthorized,
  };
}