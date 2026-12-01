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
// ==========================================
// 2. ADMIN / XCOM ACTIONS
// ==========================================

// @desc    Scan QR Code (Gatekeeper)
// @route   POST /api/submissions/scan
// @access  Private (Scanner/XCom)
const scanTicket = catchAsync(async (req, res) => {
  const { code } = req.body;

  try {
    const submission = await Submission.findOne({ ticketCode: code });
    if (!submission) throw new AppError('Invalid Ticket!', 404);

    if (submission.attended) {
      throw new AppError('Already Scanned!', 400);
    }

      // Mark as Attended
      submission.attended = true;
      submission.attendedAt = Date.now();

    await submission.save();

    const user = submission.userId ? await User.findById(submission.userId) : null;

    // Guests have no account to read a name from. Their full name is stored in
    // the form's name answer, keyed by a generated field id, so resolve the
    // field the same way submitForm does before falling back to the email.
    const form = await Form.findById(submission.formId);
    const nameField = form ? findNameField(form) : null;
    const nameKey = (nameField && submission.answers?.[nameField.id])
      ? nameField.id
      : Object.keys(submission.answers || {}).find(
          (key) => NAME_KEY_RE.test(key) && submission.answers[key]
        );
    const submittedName = nameKey
      ? String(submission.answers[nameKey] ?? '').trim()
      : '';

    const name = user?.name || submittedName || submission.registrantEmail?.split('@')[0] || 'Guest';
    const email = user?.email || submission.registrantEmail || '';
    res.json({ 
      success: true, 
      message: `Welcome, ${name}!`,
      registrant: name,
      email
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});


// @desc    Set a submission's attendance from the submissions table
// @route   PUT /api/submissions/:id/attendance
// @access  Private (view roles - board may check people in just as it can scan)
const updateAttendance = catchAsync(async (req, res) => {
  const { attended } = req.body;

  if (typeof attended !== 'boolean') {
    throw new AppError('Attendance must be a boolean', 400);
  }

  // Go straight through findByIdAndUpdate: Submission's pre-save hook revalidates
  // every answer against the form and would reject or rewrite old submissions
  // whose form has since changed. An attendance flip must never touch answers.
  const update = attended
    ? { $set: { attended: true, attendedAt: new Date() } }
    : { $set: { attended: false }, $unset: { attendedAt: '' } };

  const submission = await Submission.findByIdAndUpdate(req.params.id, update, {
    new: true,
  });

  if (!submission) {
    throw new AppError('Submission not found', 404);
  }

  res.json({ submission });
});



module.exports = {
  scanTicket,
  updateAttendance,
};
