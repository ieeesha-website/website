const Submission = require('../../models/SubmissionModel');
const Form = require('../../models/FormModel');
const User = require('../../models/UserModel');
const QRCode = require('qrcode');
const ExcelJS = require('exceljs');
const { sendSubmissionReceivedEmail, sendCustomSubmissionEmail } = require('../../utils/sendEmail');
const { nanoid } = require('nanoid');
const { catchAsync, AppError } = require('../../middleware/errorsMiddleware');
const uploadToCloudinary = require('../../utils/uploadToCloudinary');
const validator = require('validator');

// Answers are keyed by `field.id`, which FormModel derives from the field label,
// so the id cannot be assumed. The lookup lives in utils/fieldIdentity.js.
const {
  EMAIL_KEY_RE,
  NAME_KEY_RE,
  isEmailField,
  isNameField,
  findEmailField,
  findNameField,
} = require('../../utils/fieldIdentity');
const { composeAnswerValue } = require('../../utils/otherOption');

// ==========================================
// 1. STUDENT ACTIONS
// ==========================================

// @desc    Submit a form & Get Ticket
// @route   POST /api/submissions
// @access  Public — anyone can submit; only forms with `requiresLogin` need an account

const submitForm = catchAsync(async (req, res) => {
  const { formId } = req.body;
  let answers = req.body.answers;

  if (!formId || !answers) {
    throw new AppError('Form ID and answers are required', 400);
  }

  // 1. extract answers from the request body
  if (typeof answers === 'string') {
    try {
      answers = JSON.parse(answers);
    } catch (err) {
      throw new AppError('Invalid answers format, must be valid JSON', 400);
    }
  }

  if (typeof answers !== 'object' || answers === null || Array.isArray(answers)) {
    throw new AppError('Answers must be a JSON object', 400);
  }

  // Free text typed against an "Other" choice, sent beside the answers so the
  // answers stay a clean list of declared options. Parsed here rather than in the
  // model so a malformed value is a 400 from the request instead of a surprise
  // halfway through a save.
  let otherAnswers = req.body.otherAnswers;
  if (typeof otherAnswers === 'string') {
    try {
      otherAnswers = JSON.parse(otherAnswers);
    } catch (err) {
      throw new AppError('Invalid otherAnswers format, must be valid JSON', 400);
    }
  }
  if (otherAnswers === undefined || otherAnswers === null) otherAnswers = {};
  if (typeof otherAnswers !== 'object' || Array.isArray(otherAnswers)) {
    throw new AppError('otherAnswers must be a JSON object', 400);
  }

  // POST /submissions is public — `req.user` is only set by `optionalProtect`
  // when a valid session cookie was sent (i.e. the submitter has an account).
  const userid = req.user?._id;
  const userName = req.user?.name;

  // 2. Validate Form
  const form = await Form.findById(formId);
  if (!form) throw new AppError('Form not found', 404);

  // 3. Check Expiry
  if (form.status !== "Active" || new Date(form.endDate).setHours(23,59,59,999) < new Date()) {
    throw new AppError('This form is currently closed', 400);
  }

  // Forms that opt in to `requiresLogin` still need an account.
  if (form.requiresLogin && !userid) {
    throw new AppError('Please log in to submit this form', 401);
  }

  // 4. Resolve the name + email answers.
  //    Prefer the form's own declared fields; fall back to scanning the answer
  //    keys so forms whose builder labels are unusual still work.
  const nameField = findNameField(form);
  const emailField = findEmailField(form);

  const nameKey =
    (nameField && answers[nameField.id]) ? nameField.id
      : Object.keys(answers).find((k) => NAME_KEY_RE.test(k) && answers[k]);
  const emailKey =
    (emailField && answers[emailField.id]) ? emailField.id
      : Object.keys(answers).find((k) => EMAIL_KEY_RE.test(k) && answers[k]);

  const submittedName = nameKey ? String(answers[nameKey] ?? '').trim() : '';
  const submittedEmailRaw = emailKey ? String(answers[emailKey] ?? '').trim() : '';

  // 6. A valid email is mandatory — it is where every follow-up gets sent.
  //    The address the submitter typed is the one used, signed in or not. The
  //    form prefills the account email for a member who is signed in, but they
  //    are allowed to change it (a personal address for an event, say), and that
  //    is the address the confirmation and the ticket go to. Reading the account
  //    email here instead meant the value stored and the value mailed disagreed.
  const submittedEmail = submittedEmailRaw.toLowerCase();

  // Store the normalised values, not the raw padding, so exports and the admin
  // submissions table show clean data. This runs for a signed-in member too, so
  // the answer an admin sees is the same address that was mailed and stored in
  // `registrantEmail`.
  if (nameKey) answers[nameKey] = submittedName;
  if (emailKey) answers[emailKey] = submittedEmail;

  // 5. Full Name is mandatory for everyone, signed in or not. `SubmissionModel`'s
  //    pre-save hook enforces every `required: true` field anyway, so exempting
  //    members here would only produce a confusing second error later.
  if (!submittedName) {
    throw new AppError(
      nameField?.label ? `${nameField.label} is required` : 'Full Name is required',
      400,
      'NAME_REQUIRED'
    );
  }

  if (!submittedEmail) {

    throw new AppError(
      emailField?.label ? `${emailField.label} is required` : 'An email address is required',
      400,
      'EMAIL_REQUIRED'
    );
  }

  if (!validator.isEmail(submittedEmail)) {
    throw new AppError('Please enter a valid email address', 400, 'EMAIL_INVALID');
  }

  // 7. One account per email address. A guest whose email already has an
  //    account must log in instead of submitting a second, unlinked identity.
  //    This is a guest-onboarding rule, so it only applies to guests. A member is
  //    already authenticated and may submit under a different address on purpose
  //    — that address is the contact for this submission, not a new identity.
  if (!userid) {
    const accountOwner = await User.findOne({ email: submittedEmail }).select('_id').lean();
    if (accountOwner) {
      throw new AppError(
        'An account is already associated with this email address. Please log in with it to continue.',
        409,
        'EMAIL_HAS_ACCOUNT'
      );
    }
  }

  // 8. Check max submissions
  const submissionsCount = await Submission.countDocuments({ formId });
  if (submissionsCount >= form.maxSubmissions) {
    throw new AppError('Maximum submissions reached', 400);
  }

  // 9. Prevent duplicate submissions
  //    - Logged-in users are tracked by userId.
  //    - Guests fall back to their email answer, so an email field is required.
  let existingSubmission;
  if (userid) {
    existingSubmission = await Submission.findOne({ formId, userId: userid });
  } else {
    existingSubmission = await Submission.findOne({ formId, registrantEmail: submittedEmail });
  }

  if (existingSubmission) {
    throw new AppError('You already submitted this form', 400, 'ALREADY_SUBMITTED');
  }

  // 10. upload files to cloudinary
  if (req.files && req.files.length > 0) {
    for (const file of req.files) {
      // random string for unique file name
      const folderPath = `submissions/${formId}`;
      const fileUrl = await uploadToCloudinary(file.buffer, folderPath, file.mimetype, file.originalname + `-${nanoid(6)}`);

      answers[file.fieldname] = fileUrl;
    }
  }

  // 11. Generate Ticket (ONLY for `attendance` forms)
  //     The ticket is still stored because the admin QR scanner
  //     (POST /api/submissions/scan) depends on it for attendance.
  let ticketCode;
  let qrImage;

  if (form.type === "attendance") {
    ticketCode = `${formId}-${userid || 'guest'}-${nanoid(6)}`;

    // The QR is hosted rather than embedded as a `data:` URI: Gmail and Outlook
    // strip inline data URIs, so the entry pass arrived with a blank square at
    // the gate. Cloudinary gives the email a normal https image URL. The inline
    // data URI is kept as a fallback so a Cloudinary outage cannot block a
    // registration.
    const qrBuffer = await QRCode.toBuffer(ticketCode, { type: 'png', width: 600, margin: 2 });
    try {
      qrImage = await uploadToCloudinary(
        qrBuffer,
        `tickets/${formId}`,
        'image/png',
        `ticket-${ticketCode}.png`,
      );
    } catch (err) {
      console.error('QR upload failed, falling back to an inline data URL:', err.message);
      qrImage = `data:image/png;base64,${qrBuffer.toString('base64')}`;
    }
  }

  // 12. Save Submission (guests have no userId — the sparse unique index skips them)
  const newSubmission = new Submission({
    formId,
    ...(userid && { userId: userid }),
    registrantEmail: submittedEmail,
    answers,
    otherAnswers,
    // use spread operator to add ticketCode and qrImage to the newSubmission object if form type is registration
    ...(ticketCode && { ticketCode }),
    ...(qrImage && { qrImage })
  });

  try {
    await newSubmission.save();
  } catch (error) {
    if (error.name === 'ValidationError') {
      throw new AppError(`Submission failed validation: ${error.message}`, 400);
    }
    if (error.code === 11000) {
      throw new AppError('You already submitted this form', 400, 'ALREADY_SUBMITTED');
    }
    throw new AppError(`Submission failed: ${error.message}`, 500);
  }

  // 13. Send Email (Async)
  //     When the form author turned on `sendEmailOnSubmission`, the message they
  //     wrote is what goes out, and an `attendance` form carries its QR in that
  //     same message. Otherwise the neutral acknowledgement is sent, as before.
  //
  //     This replaces the old always-on QR "ticket confirmation" email, which
  //     fired for every form and read as an event ticket even for ordinary
  //     applications. The ticket itself is still generated and stored, because
  //     the admin QR scanner (POST /api/submissions/scan) depends on it.
  const recipientName = userName || submittedName || 'there';

  // 13a. The author's email lookups.
  //
  //      `db-submissions[Field Name]` reads this form's own answers, keyed by
  //      label and by field id, because the submitter wrote the label while the
  //      answers are stored under the id the server derived from it.
  //
  //      `db-user[field]` reads the submitter's account, or resolves to nothing
  //      at all for a guest, in which case the placeholder is left as written.
  const dbSubmissions = {
    // The recommended names, so the author can reach the values that are not
    // answer fields. A form field of the same name wins, which is the sensible
    // outcome: an author who asked for "Name" wants the answer they collected.
    name: recipientName,
    email: submittedEmail,
    formTitle: form.title,
    formType: form.type,
    ticketCode,
    submittedAt: new Date().toISOString().slice(0, 10),
  };

  for (const field of form.fields || []) {
    const raw = answers[field.id];
    let value;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      // An uploaded file answer is stored as an object; show the link.
      value = raw.url || raw.path || raw.name || '';
    } else {
      // Joins an "Other" choice back onto the detail the submitter typed, so
      // `db-submissions[Committee]` reads "Other: Embedded systems" rather than
      // the bare word "Other". Any other answer passes through unchanged.
      value = composeAnswerValue(field, raw, otherAnswers);
    }
    if (field.label) dbSubmissions[String(field.label).trim().toLowerCase()] = value;
    if (field.id) dbSubmissions[String(field.id).trim().toLowerCase()] = value;
  }
  const dbUser = userid ? req.user : null;

  if (form.sendEmailOnSubmission) {
    sendCustomSubmissionEmail({
      to: submittedEmail,
      subject:
        (form.submissionEmailSubject && form.submissionEmailSubject.trim()) ||
        `We received your submission for ${form.title}`,
      messageBody: form.submissionEmailBody,
      formTitle: form.title,
      userName: recipientName,
      ticketCode,
      // `qrImage` is only produced for attendance forms; the extra type check
      // keeps that guarantee at the point the email is built.
      qrDataUrl: form.type === 'attendance' ? qrImage : null,
      dbUser,
      dbSubmissions,
    }).catch(err => console.error("Email Error:", err));
  } else {
    sendSubmissionReceivedEmail({
      email: submittedEmail,
      userName: recipientName,
      formTitle: form.title,
      dbUser,
      dbSubmissions
    }).catch(err => console.error("Email Error:", err));
  }

  // 14. Send Response
  res.status(201).json({
    status: 'success',
    message: 'Submitted successfully',
    ...(ticketCode && { ticketCode }),
    data: newSubmission
  });
});


// @desc    Get single submission
// @route   GET /api/submission/:formid/:userid
// @access  Private
const getUserSubmission = catchAsync(async (req, res) => {
  const { formid, userid } = req.params;
  const submission = await Submission.findOne({ formId: formid, userId: userid });
  if (!submission) {
    throw new AppError('Submission not found', 404);
  }
  res.json(submission);
});


// // @desc    Get all submissions
// // @route   GET /api/submission
// // @access  Private (Admin)
const getSubmissions = catchAsync(async (req, res) => {

  const [result] = await Submission.aggregate([
    {
      $facet: {

        submissions: [
          { $sort: { createdAt: -1 } }
        ],

        totalCount: [
          { $count: "count" }
        ],

        // Attendance is the only state a submission has, so `attended` is what
        // these counts are built from. The pending/approved/rejected facets that
        // used to sit here matched on a `status` field nothing ever wrote.
        attendedCount: [
          { $match: { attended: true } },
          { $count: "count" }
        ],

        notAttendedCount: [
          { $match: { attended: false } },
          { $count: "count" }
        ],
      }
    }
  ]);

  const submissions = await Submission.populate(
    result.submissions,
    [
      {
        path: 'formID',
        select: 'title type'
      },
      {
        path: 'userID',
        select: 'name email'
      }
    ]
  );

  const totalCount = result.totalCount[0]?.count || 0;

  const attendedCount = result.attendedCount[0]?.count || 0;

  const notAttendedCount = result.notAttendedCount[0]?.count || 0;

  res.json({
    totalCount,
    attendedCount,
    notAttendedCount,
    submissions
  });
});


// // @desc    Edit submission
// // @route   PUT /api/submission/:id
// // @access  Private (Admin)
const editSubmission = catchAsync(async (req, res) => {

  const submission = await Submission.findById(req.params.id);

  if (!submission) {
    throw new AppError('Submission not found', 404);
  }

  const { answers } = req.body;

  // `status` used to be accepted here. The field is gone from the schema, so
  // writing it would have been a silent no-op at best; attendance is recorded
  // only by `scanTicket`.
  if (answers) {
    submission.answers = answers;
  }

  await submission.save();

  res.json(submission);
});



const getSubmissionsForForm = catchAsync(async (req, res) => {
    const { formId } = req.params;

    // The page that lists these submissions has to know what kind of form it is
    // looking at: only an `attendance` form has a ticket to scan, so only it
    // shows an attendance column. That cannot come from `GET /form/:id`, which is
    // the public, submitter-facing route and answers 400 for a closed or expired
    // form - exactly the forms a committee comes here to review. This endpoint is
    // already behind the admin guard, so it returns the few fields the page needs.
    const form = await Form.findById(formId)
      .select('title type fields')
      .lean();

    if (!form) {
      throw new AppError('Form not found', 404);
    }

    const submissions = await Submission.find({ formId }).populate('userId', 'name email');

    res.json({total : submissions.length, submissions, form});
  });


const downloadFile = catchAsync(async (req, res) => {
  const { url } = req.query;
  if (!url) throw new AppError('URL is required', 400);

  const response = await fetch(decodeURIComponent(url), { redirect: 'follow' });
  if (!response.ok) throw new AppError('File not found', 404);

  const contentType = response.headers.get('content-type') || 'application/octet-stream';
  const contentDisp = response.headers.get('content-disposition');

  res.setHeader('Content-Type', contentType);
  if (contentDisp) {
    res.setHeader('Content-Disposition', contentDisp);
  } else {
    res.setHeader('Content-Disposition', 'attachment');
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  res.send(buffer);
});


module.exports = {
  submitForm,
  getUserSubmission,
  getSubmissions,
  editSubmission,
  getSubmissionsForForm,
  downloadFile,
};
