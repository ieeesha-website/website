const express = require('express');
const submissionRouter = express.Router();
const { 
  submitForm, 
  getUserSubmission,
  getSubmissions,
  getSubmissionsForForm,
  editSubmission, 
  downloadFile
} = require('./submission.controller');
const upload = require('../../middleware/uploadMiddleware');

const { protect, authorize, optionalProtect, authorizeSelfOr } = require('../../middleware/authMiddleware');
const { VIEW_ROLES } = require('../../constants/roles');

// 1. Submit — public route. `optionalProtect` attaches `req.user` when a valid
//    session cookie exists (for member submissions) but lets guests through.
//    The controller enforces the form's `requiresLogin` setting.
submissionRouter.post('/', optionalProtect, upload.any(), submitForm);

// 3. View & attendance check-in from the table. Board may check people
//    in here just as it may through /scan; every other action stays xcom-only.
submissionRouter.get('/form/:formId', protect, authorize(...VIEW_ROLES), getSubmissionsForForm);
submissionRouter.get('/download', protect, authorize(...VIEW_ROLES), downloadFile);
// "Have I already submitted this form?" — the caller's own submission, which is
// why it lives in the public-facing form UI and only needs a session. Scoping
// the :userid to the session stops it being an IDOR over everyone else's
// answers. board/xcom keep the ability to look up any single submission.
submissionRouter.get(
  '/:userid/:formid',
  protect,
  authorizeSelfOr(...VIEW_ROLES),
  getUserSubmission,
);
submissionRouter.get('/', protect, authorize(...VIEW_ROLES), getSubmissions);
// submissionRouter.put('/:userid/:formid', protect, authorize(...WRITE_ROLES), editSubmission);

module.exports = submissionRouter; 
