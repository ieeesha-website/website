const express = require('express');
const submissionExportRouter = express.Router();
const { 
  exportSubmissionsToExcel,
} = require('./submission-export.controller');

const { protect, authorize } = require('../../middleware/authMiddleware');
const { VIEW_ROLES } = require('../../constants/roles');

submissionExportRouter.get('/export/:formId', protect, authorize(...VIEW_ROLES), exportSubmissionsToExcel);

module.exports = submissionExportRouter; 
