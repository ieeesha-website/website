const express = require("express");
const memberExportRouter = express.Router();
const {
  exportUsersToExcel,
  exportSpecificUsersToExcel,
} = require("./member-export.controller");

const { protect, authorize } = require("../../middleware/authMiddleware");
const { VIEW_ROLES } = require("../../constants/roles");

memberExportRouter.get(
  "/export",
  protect,
  authorize(...VIEW_ROLES),
  exportUsersToExcel,
);
memberExportRouter.post(
  "/export-specific",
  protect,
  authorize(...VIEW_ROLES),
  exportSpecificUsersToExcel,
);

module.exports = memberExportRouter;
