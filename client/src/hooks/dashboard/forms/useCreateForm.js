import { useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../../utils/api";
import { useAuth } from "../../../context/AuthContext";
import { canWrite } from "../../../utils/roleAccess";
import {
  ALLOWED_TYPES,
  isOptionsType,
  entersOptionsType,
} from "../../../data/fieldTypes";
import { slugifyFieldLabel } from "../../../utils/fieldId";
import {
  buildDefaultFields,
  isIdentityField,
} from "../../../utils/formIdentity";

export const SUBMIT_DESTINATION = "__submit__";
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
  const base = (slugifyFieldLabel(title) || "section").slice(0, 48);
  const used = new Set(existingIds);

  let candidate = base;
  let counter = 2;

  while (used.has(candidate) || candidate === SUBMIT_DESTINATION) {
    candidate = `${base}_${counter++}`;
  }

  return candidate;
};

const normalizeOption = (option) =>
  String(option || "").trim().toLowerCase();

const isRoutingType = (type) => type === "Dropdown";

const createInitialSections = () => [
  {
    id: "about-you",
    title: "About you",
    description: "",
    nextSection: SUBMIT_DESTINATION,
    fields: buildDefaultFields(),
  },
];

/**
 * Keep every section's `nextSection` and every field's `routes` pointing only
 * to a strictly later section or SUBMIT_DESTINATION. Prevents invalid backward
 * or dangling links after deleting or reordering sections.
 */
function sanitizeSectionNavigation(sections) {
  const indexById = new Map(sections.map((section, idx) => [section.id, idx]));

  const isValidForwardTarget = (target, fromIndex) => {
    if (!target) return false;
    if (target === SUBMIT_DESTINATION) return true;
    const toIndex = indexById.get(target);
    return toIndex !== undefined && toIndex > fromIndex;
  };

  return sections.map((section, sectionIndex) => ({
    ...section,
    nextSection:
      section.nextSection === ""
        ? ""
        : isValidForwardTarget(section.nextSection, sectionIndex)
          ? section.nextSection
          : SUBMIT_DESTINATION,
    fields: (section.fields || []).map((field) => {
      if (!isRoutingType(field.type)) {
        return {
          ...field,
          conditionalLogicEnabled: false,
          routes: [],
        };
      }

      if (!Array.isArray(field.routes) || field.routes.length === 0) {
        return field;
      }

      const validRoutes = field.routes.filter((route) =>
        isValidForwardTarget(route?.goToSection, sectionIndex)
      );

      return {
        ...field,
        routes: validRoutes,
      };
    }),
  }));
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

  const fieldCount = fieldsList.length;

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
      const title = `Section ${prev.length + 1}`;

      return [
        ...prev,
        {
          id: createSectionId(
            title,
            prev.map((page) => page.id)
          ),
          title,
          description: "",
          nextSection: SUBMIT_DESTINATION,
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

  const duplicateSectionAt = useCallback((sectionIndex) => {
    setSections((prev) => {
      const source = prev[sectionIndex];
      if (!source) return prev;

      const baseTitle = (source.title || `Section ${sectionIndex + 1}`).trim();
      const copyTitle = `${baseTitle} (Copy)`;
      const newId = createSectionId(
        copyTitle,
        prev.map((item) => item.id)
      );

      const copiedFields = (source.fields || [])
        .filter((field) => !isIdentityField(field))
        .map((field) => ({
          ...field,
          id: crypto.randomUUID(),
          label: field.label ? `${field.label} (Copy)` : "",
          options: field.options ? [...field.options] : undefined,
          conditionalLogicEnabled: false,
          routes: [],
        }));

      const next = [...prev];
      next.splice(sectionIndex + 1, 0, {
        id: newId,
        title: copyTitle,
        description: source.description || "",
        nextSection: SUBMIT_DESTINATION,
        fields: copiedFields,
      });

      return sanitizeSectionNavigation(next);
    });
  }, []);

  const removeSectionAt = useCallback((sectionIndex) => {
    setSections((prev) => {
      if (prev.length <= 1 || sectionIndex === 0) {
        return prev;
      }

      const updated = prev.filter((_, index) => index !== sectionIndex);
      return sanitizeSectionNavigation(updated);
    });
  }, []);

  const moveSection = useCallback((from, to) => {
    setSections((prev) => {
      // Section 1 holds Full Name and Email and must stay first.
      if (
        from === to ||
        from <= 0 ||
        to <= 0 ||
        from >= prev.length ||
        to >= prev.length
      ) {
        return prev;
      }

      const updated = [...prev];
      const [moved] = updated.splice(from, 1);
      updated.splice(to, 0, moved);

      return sanitizeSectionNavigation(updated);
    });
  }, []);

  /* ---------------------------------------------------------------------- */
  /*                              Field Operations                          */
  /* ---------------------------------------------------------------------- */

  const addField = useCallback((sectionIndex, field = {}) => {
    const newId = field.id || crypto.randomUUID();

    setSections((prev) =>
      prev.map((section, index) => {
        if (index !== sectionIndex) {
          return section;
        }

        const newField = {
          id: newId,
          label: "",
          type: "TextInput",
          required: false,
          ...field,
        };

        if (isOptionsType(newField.type)) {
          newField.options = newField.options?.length
            ? [...newField.options]
            : ["Option 1"];
          newField.conditionalLogicEnabled =
            isRoutingType(newField.type) &&
            Boolean(field.conditionalLogicEnabled);
          newField.routes =
            isRoutingType(newField.type) && Array.isArray(field.routes)
              ? field.routes
              : [];
        } else {
          newField.options = undefined;
          newField.conditionalLogicEnabled = false;
          newField.routes = [];
        }

        return {
          ...section,
          fields: [...section.fields, newField],
        };
      })
    );

    return newId;
  }, []);

  const updateFieldAt = useCallback((sectionIndex, fieldIndex, patch) => {
    setSections((prev) =>
      prev.map((section, sIndex) => {
        if (sIndex !== sectionIndex) {
          return section;
        }

        const current = section.fields[fieldIndex];
        if (!current) {
          return section;
        }

        const next = isIdentityField(current)
          ? {
              ...current,
              ...patch,
              label: current.label,
              type: current.type,
              required: true,
              conditionalLogicEnabled: false,
              routes: [],
            }
          : {
              ...current,
              ...patch,
            };

        if (!isOptionsType(next.type)) {
          next.options = undefined;
          next.conditionalLogicEnabled = false;
          next.routes = [];
        } else if (entersOptionsType(current.type, next.type)) {
          next.options = next.options?.length ? next.options : ["Option 1"];
          next.conditionalLogicEnabled =
            isRoutingType(next.type) && Boolean(patch.conditionalLogicEnabled);
          next.routes = [];
        } else {
          next.options = Array.isArray(next.options)
            ? next.options
            : ["Option 1"];
          if (!isRoutingType(next.type) || patch.conditionalLogicEnabled === false) {
            next.conditionalLogicEnabled = false;
            next.routes = [];
          } else {
            next.routes = Array.isArray(next.routes) ? next.routes : [];
          }
        }

        // Only one Dropdown field per section may control section-based navigation.
        const enablingRouting =
          patch.conditionalLogicEnabled === true && isRoutingType(next.type);

        const updatedFields = section.fields.map((item, idx) => {
          if (idx === fieldIndex) return next;
          if (enablingRouting && item.conditionalLogicEnabled) {
            return {
              ...item,
              conditionalLogicEnabled: false,
              routes: [],
            };
          }
          return item;
        });

        return {
          ...section,
          fields: updatedFields,
        };
      })
    );
  }, []);

  const removeFieldAt = useCallback((sectionIndex, fieldIndex) => {
    setSections((prev) => {
      const section = prev[sectionIndex];
      if (!section) return prev;

      const field = section.fields[fieldIndex];
      if (!field || isIdentityField(field)) return prev;

      return prev.map((item, index) =>
        index === sectionIndex
          ? {
              ...item,
              fields: item.fields.filter(
                (_, position) => position !== fieldIndex
              ),
            }
          : item
      );
    });
  }, []);

  const moveField = useCallback((sectionIndex, from, to) => {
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
  }, []);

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
      if (new Date(formData.endDate) < new Date(formData.startDate)) {
        newErrors.endDate = "End date cannot be before start date";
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
      newErrors.sections = "Add at least one section";

      return {
        ...newErrors,
        fieldErrors,
        sectionErrors,
      };
    }

    const sectionIds = new Set();

    sections.forEach((section, sectionIndex) => {
      const sectionProblems = [];
      // Duplicate question labels are allowed across different sections,
      // but must stay unique within the same section.
      const sectionFieldIds = new Map();

      if (!String(section.title || "").trim()) {
        sectionProblems.push("Section title is required");
      }

      if (
        !section.id ||
        !SECTION_ID_RE.test(section.id) ||
        section.id === SUBMIT_DESTINATION
      ) {
        sectionProblems.push("Invalid section ID");
      }

      if (sectionIds.has(section.id)) {
        sectionProblems.push("Section IDs must be unique");
      }

      sectionIds.add(section.id);

      if (!Array.isArray(section.fields) || section.fields.length === 0) {
        sectionProblems.push("Add at least one question to this section");
      }

      if (section.nextSection) {
        const targetIndex = sections.findIndex(
          (item) => item.id === section.nextSection
        );

        if (
          section.nextSection !== SUBMIT_DESTINATION &&
          (targetIndex === -1 || targetIndex <= sectionIndex)
        ) {
          sectionProblems.push(
            "Default destination must be a later section or Submit form"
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
          fieldErrors[sectionIndex][fieldIndex] = "Field label is required";
          return;
        }

        if (!ALLOWED_TYPES.includes(field.type)) {
          fieldErrors[sectionIndex][fieldIndex] = "Choose a valid field type";
          return;
        }

        const generatedId = slugifyFieldLabel(label);

        if (!generatedId) {
          fieldErrors[sectionIndex][fieldIndex] =
            "Use a label containing at least one letter or number";
          return;
        }

        if (sectionFieldIds.has(generatedId)) {
          fieldErrors[sectionIndex][fieldIndex] =
            "Duplicates an earlier field label in this section";

          const previousFieldIndex = sectionFieldIds.get(generatedId);
          fieldErrors[sectionIndex][previousFieldIndex] =
            "This field label is duplicated in this section";
        } else {
          sectionFieldIds.set(generatedId, fieldIndex);
        }

        const trimmedOptions = isOptionsType(field.type)
          ? (field.options || [])
              .map((option) => String(option).trim())
              .filter(Boolean)
          : [];

        if (isOptionsType(field.type)) {
          if (trimmedOptions.length === 0) {
            fieldErrors[sectionIndex][fieldIndex] = "Add at least one option";
          } else if (
            new Set(trimmedOptions.map(normalizeOption)).size !==
            trimmedOptions.length
          ) {
            fieldErrors[sectionIndex][fieldIndex] = "Options must be unique";
          }
        }

        const activeRoutes = field.conditionalLogicEnabled
          ? (field.routes || []).filter(
              (route) => String(route?.option || "").trim() && route?.goToSection
            )
          : [];

        if (activeRoutes.length > 0) {
          routingFieldCount++;

          if (!isRoutingType(field.type)) {
            fieldErrors[sectionIndex][fieldIndex] =
              "Only Dropdown fields can have routes";
          }

          const trimmedOptionSet = new Set(trimmedOptions);
          const seenOptions = new Set();

          activeRoutes.forEach((route) => {
            const optionValue = String(route.option || "").trim();

            if (!optionValue || !trimmedOptionSet.has(optionValue)) {
              fieldErrors[sectionIndex][fieldIndex] =
                "Each route must use an existing option";
            }

            const normalizedRouteOption = normalizeOption(optionValue);

            if (seenOptions.has(normalizedRouteOption)) {
              fieldErrors[sectionIndex][fieldIndex] =
                "An option cannot have more than one route";
            }

            seenOptions.add(normalizedRouteOption);

            const targetIndex =
              route.goToSection === SUBMIT_DESTINATION
                ? sections.length
                : sections.findIndex((item) => item.id === route.goToSection);

            if (targetIndex === -1 || targetIndex <= sectionIndex) {
              fieldErrors[sectionIndex][fieldIndex] =
                "Route destination must be a later section or Submit form";
            }
          });
        }
      });

      if (routingFieldCount > 1) {
        sectionProblems.push(
          "Only one question per section can control section navigation"
        );
      }

      if (sectionProblems.length > 0) {
        sectionErrors[sectionIndex] = sectionProblems.join(". ");
      }
    });

    const hasIdentityFields = ["Full Name", "Email"].every((label) =>
      sections[0]?.fields.some(
        (field) => isIdentityField(field) && field.label === label
      )
    );

    if (!hasIdentityFields) {
      newErrors.fields =
        "Full Name and Email must remain in the first section";
    }

    Object.keys(fieldErrors).forEach((sectionIndex) => {
      if (Object.keys(fieldErrors[sectionIndex]).length === 0) {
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
    const cleanSections = sanitizeSectionNavigation(sections);

    const payload = {
      title: formData.title.trim(),
      type: formData.type.trim(),
      requiresLogin: Boolean(formData.requiresLogin),

      sections: cleanSections.map((section) => {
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
              const trimmedOptions = (field.options || [])
                .map((option) => String(option).trim())
                .filter(Boolean);

              fieldPayload.options = trimmedOptions;

              if (
                isRoutingType(field.type) &&
                field.conditionalLogicEnabled &&
                field.routes?.length
              ) {
                const optionSet = new Set(trimmedOptions);
                const seen = new Set();

                const cleanRoutes = field.routes
                  .map((route) => ({
                    option: String(route?.option || "").trim(),
                    goToSection: String(route?.goToSection || "").trim(),
                  }))
                  .filter((route) => {
                    if (
                      !route.option ||
                      !route.goToSection ||
                      !optionSet.has(route.option) ||
                      seen.has(route.option)
                    ) {
                      return false;
                    }
                    seen.add(route.option);
                    return true;
                  });

                if (cleanRoutes.length > 0) {
                  fieldPayload.routes = cleanRoutes;
                }
              }
            }

            return fieldPayload;
          }),
        };

        if (section.description?.trim()) {
          sectionPayload.description = section.description.trim();
        }

        if (section.nextSection) {
          sectionPayload.nextSection = section.nextSection;
        }

        return sectionPayload;
      }),

      sendEmailOnSubmission: Boolean(formData.sendEmailOnSubmission),
    };

    if (formData.description.trim()) {
      payload.description = formData.description.trim();
    }

    if (formData.startDate) {
      payload.startDate = new Date(formData.startDate).toISOString();
    }

    if (formData.endDate) {
      payload.endDate = new Date(
        `${formData.endDate}T23:59:59.999Z`
      ).toISOString();
    }

    if (formData.maxSubmissions !== "") {
      payload.maxSubmissions = Number(formData.maxSubmissions);
    }

    if (formData.sendEmailOnSubmission) {
      payload.submissionEmailSubject =
        formData.submissionEmailSubject.trim();

      payload.submissionEmailBody = formData.submissionEmailBody.trim();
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

    const hasErrors = Object.entries(validationErrors).some(([key, value]) =>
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
            serverMsg || "Validation failed. Please check your inputs.",
        });
      } else if (status === 401 || status === 403) {
        setErrors({
          general:
            serverMsg || "You are not authorized to perform this action.",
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
    duplicateSectionAt,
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
