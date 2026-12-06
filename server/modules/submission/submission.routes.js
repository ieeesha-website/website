const express = require('express');
const submissionRouter = express.Router();
const {
  submitForm,
  getUserSubmission,
  getSubmissions,
  getSubmissionsForForm,
  downloadFile,
} = require('./submission.controller');
const upload = require('../../middleware/uploadMiddleware');
const {
  protect,
  authorize,
  optionalProtect,
  authorizeSelfOr,
} = require('../../middleware/authMiddleware');
const { VIEW_ROLES } = require('../../constants/roles');

// 1. Submit — public route. `optionalProtect` attaches `req.user` when a valid
//    session cookie exists (for member submissions) but lets guests through.
//    The controller enforces the form's `requiresLogin` setting.
submissionRouter.post('/', optionalProtect, upload.any(), submitForm);

// 2. View submissions & download uploaded files (VIEW_ROLES).
//    Ticket scan (/scan), attendance toggle (/:id/attendance), and Excel export
//    (/export/:formId) are mounted ahead of this router via ticket.routes.js
//    and submission-export.routes.js.
submissionRouter.get(
  '/form/:formId',
  protect,
  authorize(...VIEW_ROLES),
  getSubmissionsForForm
);
submissionRouter.get(
  '/download',
  protect,
  authorize(...VIEW_ROLES),
  downloadFile
);

// 3. "Have I already submitted this form?" — scoped to the session (or VIEW_ROLES).
submissionRouter.get(
  '/:userid/:formid',
  protect,
  authorizeSelfOr(...VIEW_ROLES),
  getUserSubmission
);

submissionRouter.get('/', protect, authorize(...VIEW_ROLES), getSubmissions);

module.exports = submissionRouter;
