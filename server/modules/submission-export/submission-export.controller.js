const mongoose = require('mongoose');
const Submission = require('../../models/SubmissionModel');
const Form = require('../../models/FormModel');
const ExcelJS = require('exceljs');
const { catchAsync, AppError } = require('../../middleware/errorsMiddleware');

// Rebuilds display values for dynamic fields, including "Other" answers.
const { composeAnswerValue } = require('../../utils/otherOption');
const { getFormFields, getFormSections } = require('../../utils/fieldIdentity');

// @desc    Export Responses to Excel (Print Feature)
// @route   GET /api/submissions/export?formId=...
// @access  Private (XCom/Board)
const exportSubmissionsToExcel = catchAsync(async (req, res) => {
  try {
    const { formId } = req.params;
    if (!formId || !mongoose.Types.ObjectId.isValid(formId)) {
      throw new AppError('Invalid form ID', 400, 'INVALID_FORM_ID');
    }

    // 1. Get Form & Submissions
    const form = await Form.findById(formId);
    if (!form) {
      return res.status(404).json({ message: 'Form not found in database' });
    }
    const fields = getFormFields(form);
    const submissions = await Submission.find({ formId })
      .populate('userId', 'name email phone university college yearOfStudy position organization')
      .sort('-createdAt')
      .lean();

    if (!submissions || submissions.length === 0) {
      return res.status(404).json({ message: 'No submissions found for this form' });
    }

    // Only an `attendance` form mints a ticket, so only an `attendance` form can
    // say whether somebody actually turned up. On a recruitment, feedback,
    // workshop or survey the scanner never touches these submissions, so the
    // columns would read "No" on every row and imply a check-in that was never
    // being tracked. Leave them out instead of printing a permanent "No".
    const tracksAttendance = form.type === 'attendance';

    // 2. Setup Excel
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Responses');

    // Helper: format a Date as YYYY-MM-DD (local time)
    const formatDate = (date) => {
      if (!date) return '-';
      const d = new Date(date);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    // Helper: format a Date as HH:mm (time in hours, local time)
    const formatTime = (date) => {
      if (!date) return '-';
      const d = new Date(date);
      // 12 hour format
      return `${String(d.getHours() % 12 || 12).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() >= 12 ? 'PM' : 'AM'}`;
      // 24 hour format
      // return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };

    // 3. Define Headers (User Info + Question Data)
    const userInfoColumns = [
      { header: 'User ID', key: 'userId', width: 28 },
      { header: 'Submitted Date', key: 'date', width: 15 },
      { header: 'Submitted Time', key: 'time', width: 12 },
      ...(tracksAttendance
        ? [
            { header: 'Attended', key: 'attended', width: 10 },
            { header: 'Attended Time', key: 'attendedTime', width: 12 },
          ]
        : []),
      { header: 'Name', key: 'userName', width: 25 },
      { header: 'Email', key: 'userEmail', width: 30 },
      { header: 'Phone', key: 'userPhone', width: 15 },
      { header: 'Position', key: 'userPosition', width: 15 },
      { header: 'Organization', key: 'userOrganization', width: 20 },
      { header: 'University', key: 'userUniversity', width: 25 },
      { header: 'College', key: 'userCollege', width: 25 },
      { header: 'Year of Study', key: 'userYearOfStudy', width: 12 },
    ];

    // Add columns dynamically based on Form questions (supports both sections and legacy flat fields).
    // When multiple sections reuse the same question label, disambiguate the header with the section title.
    const formSections = getFormSections(form);
    const labelCounts = new Map();
    for (const field of fields) {
      const key = String(field.label || 'Question').trim().toLowerCase();
      labelCounts.set(key, (labelCounts.get(key) || 0) + 1);
    }

    const answerColumns = [];
    for (const section of formSections) {
      for (const field of section.fields || []) {
        const baseLabel = field.label || 'Question';
        const isRepeated =
          (labelCounts.get(baseLabel.trim().toLowerCase()) || 0) > 1;
        const header =
          isRepeated && section.title
            ? `${baseLabel} (${section.title})`
            : baseLabel;
        answerColumns.push({
          header,
          key: field.id,
          width: 30,
        });
      }
    }

    const columns = [...userInfoColumns, ...answerColumns];
    worksheet.columns = columns.map(col => ({ key: col.key, width: col.width }));

    // --- Section header row (row 1): user info vs answers ---
    const sectionRow = worksheet.getRow(1);
    sectionRow.height = 28;

    const userInfoCell = sectionRow.getCell(1);
    userInfoCell.value = 'User Information';
    userInfoCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
    userInfoCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    userInfoCell.alignment = { horizontal: 'center', vertical: 'middle' };
    worksheet.mergeCells(1, 1, 1, userInfoColumns.length);

    if (answerColumns.length > 0) {
      const answersCell = sectionRow.getCell(userInfoColumns.length + 1);
      answersCell.value = "User's Answers";
      answersCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
      answersCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF548235' } };
      answersCell.alignment = { horizontal: 'center', vertical: 'middle' };
      worksheet.mergeCells(1, userInfoColumns.length + 1, 1, columns.length);
    }

    // --- Column header row (row 2): bold + colored background ---
    const headerRow = worksheet.getRow(2);
    columns.forEach((col, i) => {
      headerRow.getCell(i + 1).value = col.header;
    });
    headerRow.height = 20;
    headerRow.eachCell(cell => {
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEBF7' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF9DC3E6' } },
        left: { style: 'thin', color: { argb: 'FF9DC3E6' } },
        bottom: { style: 'thin', color: { argb: 'FF9DC3E6' } },
        right: { style: 'thin', color: { argb: 'FF9DC3E6' } }
      };
    });

    // 4. Fill Data
    submissions.forEach(sub => {
      const rowData = {
        userId: sub.userId?._id?.toString() || '-',
        date: formatDate(sub.createdAt),
        time: formatTime(sub.createdAt),
        ...(tracksAttendance
          ? { attended: sub.attended ? 'Yes' : 'No', attendedTime: formatTime(sub.attendedAt) }
          : {}),
        userName: sub.userId?.name || 'Guest',
        userEmail: sub.registrantEmail || sub.userId?.email || '-',
        userPhone: sub.userId?.phone || '-',
        userPosition: sub.userId?.position || '-',
        userOrganization: sub.userId?.organization || '-',
        userUniversity: sub.userId?.university || '-',
        userCollege: sub.userId?.college || '-',
        userYearOfStudy: sub.userId?.yearOfStudy ?? '-',
      };


      // Merge Dynamic Answers & Handle Arrays (like Checkboxes)
      if (sub.answers) {
        // Keyed by field id, so an "Other" choice can be put back together with
        // the detail the submitter typed. Without this the spreadsheet says
        // "Other" and the answer the committee actually needs is missing.
        const fieldsById = new Map(fields.map((f) => [f.id, f]));
        const processedAnswers = {};
        for (const [key, value] of Object.entries(sub.answers)) {
          const field = fieldsById.get(key);
          processedAnswers[key] = field
            ? composeAnswerValue(field, value, sub.otherAnswers)
            : Array.isArray(value)
              ? value.join(' - ')
              : value;
        }
        Object.assign(rowData, processedAnswers);
      }
      
      worksheet.addRow(rowData);
    });

    // 5. Download
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=responses_${formId}.xlsx`);
    await workbook.xlsx.write(res);
    res.status(200).end();

  } catch (error) {
    console.error("Excel Export Error:", error);
    res.status(500).json({ message: error.message });
  }
});


module.exports = {
  exportSubmissionsToExcel,
};
