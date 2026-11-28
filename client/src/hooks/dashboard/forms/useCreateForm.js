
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

const createSectionId = (title, existingIds = []) => {
  const base = (slugifyFieldLabel(title) || "section").slice(0, 48);
  const used = new Set(existingIds);

  let candidate = base;
  let counter = 2;

  while (used.has(candidate) || candidate === SUBMIT) {
    candidate = `${base}_${counter++}`;
  }

  return candidate;
};

const createInitialSections = () => [
  {
    id: "contact",
    title: "Contact",
    description: "",
    nextSection: "",
    fields: buildDefaultFields(),
  },
];

export function useCreateForm() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({ ...INITIAL_FORM_DATA });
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

  // -------------------------
  // Section operations
  // -------------------------

  const addSection = useCallback(() => {
    setSections((prev) => {
      const title = `Section ${prev.length + 1}`;

      return [
        ...prev,
        {
          id: createSectionId(title, prev.map((section) => section.id)),
          title,
          description: "",
          nextSection: "",
          fields: [
            {
              id: crypto.randomUUID(),
              label: "",
              type: "TextInput",
              required: false,
            },
          ],
        },
      ];
    });
  }, []);

  const updateSectionAt = useCallback((sectionIndex, patch) => {
    setSections((prev) =>
      prev.map((section, index) =>
        index === sectionIndex
          ? { ...section, ...patch, id: section.id }
          : section
      )
    );
  }, []);

  const removeSectionAt = useCallback((sectionIndex) => {
    setSections((prev) => {
      if (prev.length <= 1 || sectionIndex === 0) {
        return prev;
      }

      const removedId = prev[sectionIndex]?.id;

      const updated = prev.filter(
        (_, index) => index !== sectionIndex
      );

      return updated.map((section) => ({
        ...section,
        nextSection:
          section.nextSection === removedId
            ? ""
            : section.nextSection,
        fields: section.fields.map((field) => ({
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

  // -------------------------
  // Field operations
  // -------------------------

  const addField = useCallback((sectionIndex, field = {}) => {
    setSections((prev) =>
      prev.map((section, index) => {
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

        if (isOptionsType(newField.type)) {
          newField.options = withOtherOption(
            newField.options?.length
              ? newField.options
              : ["Option 1"]
          );

          newField.routes = newField.routes || [];
        }

        return {
          ...section,
          fields: [...section.fields, newField],
        };
      })
    );
  }, []);

  const updateFieldAt = useCallback(
    (sectionIndex, fieldIndex, patch) => {
      setSections((prev) =>
        prev.map((section, sIndex) => {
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

          if (!isOptionsType(next.type)) {
            updatedFields[fieldIndex] = {
              ...next,
              options: undefined,
              routes: [],
            };
          } else if (entersOptionsType(current.type, next.type)) {
            updatedFields[fieldIndex] = {
              ...next,
              options: withOtherOption(next.options),
              routes: [],
            };
          } else {
            updatedFields[fieldIndex] = {
              ...next,
              options: next.options || ["Option 1"],
              routes: next.routes || [],
            };
          }

          return {
            ...section,
            fields: updatedFields,
          };
        })
      );
    },
    []
  );

  const removeFieldAt = useCallback((sectionIndex, fieldIndex) => {
    setSections((prev) =>
      prev.map((section, sIndex) => {
        if (sIndex !== sectionIndex) {
          return section;
        }

        const field = section.fields[fieldIndex];

        if (!field || isIdentityField(field)) {
          return section;
        }

        return {
          ...section,
          fields: section.fields.filter(
            (_, index) => index !== fieldIndex
          ),
        };
      })
    );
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

  // -------------------------
  // Validation
  // -------------------------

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
      newErrors.sections = "Add at least one section";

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
        sectionProblems.push("Section title is required");
      }

      if (
        !section.id ||
        !SECTION_ID_RE.test(section.id) ||
        section.id === SUBMIT
      ) {
        sectionProblems.push("Invalid section ID");
      }

      if (sectionIds.has(section.id)) {
        sectionProblems.push("Section IDs must be unique");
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
            new Set(options).size !== options.length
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

            if (seenOptions.has(route.option)) {
              fieldErrors[sectionIndex][fieldIndex] =
                "An option cannot have more than one route";
            }

            seenOptions.add(route.option);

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

  // -------------------------
  // Backend payload
  // -------------------------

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

  // -------------------------
  // Submit
  // -------------------------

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
