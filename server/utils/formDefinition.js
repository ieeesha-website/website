const { deriveFieldIds, describeFieldIdProblems } = require('./fieldId');
const {
  resolveSectionIds,
  assertValidSectionFlow
} = require('./sectionFlow');

const FIELD_TYPES = [
  'TextInput',
  'TextArea',
  'Dropdown',
  'Checkbox',
  'FileUpload'
];
const RESERVED_FIELD_IDS = new Set([
  '__proto__',
  'prototype',
  'constructor',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString'
]);

function parseArray(value, label, AppError) {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new AppError(`${label} must be valid JSON`, 400, 'INVALID_FORM_DEFINITION');
    }
  }

  if (!Array.isArray(value)) {
    throw new AppError(`${label} must be a list`, 400, 'INVALID_FORM_DEFINITION');
  }

  return value;
}

function resolveFormSections({
  sections,
  fields,
  defaultFields,
  sectionTitle = 'Registration'
}, AppError) {
  if (sections !== undefined && fields !== undefined) {
    throw new AppError(
        'Provide either sections or fields, not both',
        400,
        'AMBIGUOUS_FORM_DEFINITION'
    );
  }

  let resolved;

  if (sections !== undefined) {
    resolved = parseArray(sections, 'sections', AppError);
  } else {
    const flatFields = fields === undefined
      ? defaultFields
      : parseArray(fields, 'fields', AppError);

    resolved = [{ title: sectionTitle, fields: flatFields }];
  }

  if (resolved.length === 0) {
    throw new AppError('A form needs at least one section', 400, 'NO_SECTIONS');
  }

  for (const [sectionIndex, section] of resolved.entries()) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) {
      throw new AppError(
          `Section ${sectionIndex + 1} must be an object`,
          400,
          'INVALID_SECTION'
      );
    }

    if (typeof section.title !== 'string' || !section.title.trim()) {
      throw new AppError(
          `Section ${sectionIndex + 1} must have a title`,
          400,
          'INVALID_SECTION_TITLE'
      );
    }

    if (
        section.description !== undefined &&
        typeof section.description !== 'string'
    ) {
      throw new AppError(
          `Section "${section.title}" description must be text`,
          400,
          'INVALID_SECTION_DESCRIPTION'
      );
    }

    if (!Array.isArray(section.fields) || section.fields.length === 0) {
      throw new AppError(
          `Section "${section.title}" needs at least one field`,
          400,
          'NO_SECTION_FIELDS'
      );
    }

    for (const [fieldIndex, field] of section.fields.entries()) {
      if (!field || typeof field !== 'object' || Array.isArray(field)) {
        throw new AppError(
            `Section "${section.title}" contains an invalid field`,
            400,
            'INVALID_SECTION_FIELD'
        );
      }

      if (typeof field.label !== 'string' || !field.label.trim()) {
        throw new AppError(
            `Field ${fieldIndex + 1} in section "${section.title}" needs a label`,
            400,
            'INVALID_FIELD_LABEL'
        );
      }

      if (!FIELD_TYPES.includes(field.type)) {
        throw new AppError(
            `Field "${field.label}" has an invalid type`,
            400,
            'INVALID_FIELD_TYPE'
        );
      }

      if (field.required !== undefined && typeof field.required !== 'boolean') {
        throw new AppError(
            `Field "${field.label}" required must be true or false`,
            400,
            'INVALID_FIELD_REQUIRED'
        );
      }

      if (['Dropdown', 'Checkbox'].includes(field.type)) {
        if (!Array.isArray(field.options) || field.options.length === 0) {
          throw new AppError(
              `Field "${field.label}" needs at least one option`,
              400,
              'INVALID_FIELD_OPTIONS'
          );
        }

        const options = field.options.map(option =>
          typeof option === 'string' ? option.trim() : ''
        );

        if (options.some(option => !option)) {
          throw new AppError(
              `Field "${field.label}" contains an empty or invalid option`,
              400,
              'INVALID_FIELD_OPTIONS'
          );
        }

        if (new Set(options).size !== options.length) {
          throw new AppError(
              `Field "${field.label}" contains duplicate options`,
              400,
              'DUPLICATE_FIELD_OPTIONS'
          );
        }

        field.options = options;
      }

      field.label = field.label.trim();
      if (field.required === undefined) field.required = true;
    }
  }

  const sectionIds = resolveSectionIds(resolved);
  resolved.forEach((section, index) => {
    section.id = sectionIds[index];
  });

  // Labels must be unique within the same section, while different sections
  // may reuse the same question label (e.g. "University" in Student and
  // Graduate branches). Each field still gets a globally unique `id` so
  // answers and export columns never collide.
  const usedIds = new Set();
  const makeUniqueFieldId = (baseId, sectionId) => {
    if (!usedIds.has(baseId) && !RESERVED_FIELD_IDS.has(baseId)) {
      usedIds.add(baseId);
      return baseId;
    }

    const prefix = `${sectionId}_`.slice(0, 64);
    const maxBase = Math.max(1, 120 - prefix.length);
    const scopedBase = `${prefix}${baseId.slice(0, maxBase)}`;

    let candidate = scopedBase;
    let counter = 2;
    while (usedIds.has(candidate) || RESERVED_FIELD_IDS.has(candidate)) {
      candidate = `${scopedBase}_${counter++}`.slice(0, 128);
    }

    usedIds.add(candidate);
    return candidate;
  };

  for (const section of resolved) {
    const { ids, emptyLabels, duplicates } = deriveFieldIds(section.fields);

    if (emptyLabels.length || duplicates.length) {
      const detail = describeFieldIdProblems({ emptyLabels, duplicates });
      const message =
        resolved.length > 1
          ? `Section "${section.title}": ${detail}`
          : detail;
      throw new AppError(message, 400, 'INVALID_FIELD_IDS');
    }

    section.fields.forEach((field, index) => {
      const baseId = ids[index];
      if (RESERVED_FIELD_IDS.has(baseId)) {
        throw new AppError(
            `Field label "${field.label}" produces a reserved field ID`,
            400,
            'INVALID_FIELD_IDS'
        );
      }
      field.id = makeUniqueFieldId(baseId, section.id);
    });
  }

  assertValidSectionFlow(resolved, AppError);
  return resolved;
}

async function validateFormDocument(form, AppError) {
  try {
    await form.validate();
  } catch (error) {
    if (error.name === 'ValidationError' || error.name === 'CastError') {
      throw new AppError(error.message, 400, 'INVALID_FORM_DEFINITION');
    }
    throw error;
  }
}

module.exports = {
  FIELD_TYPES,
  RESERVED_FIELD_IDS,
  resolveFormSections,
  validateFormDocument
};
