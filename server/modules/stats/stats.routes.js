const express = require("express");
const dashboardRouter = express.Router();
const { protect, authorize } = require("../../middleware/authMiddleware.js");
const { VIEW_ROLES } = require("../../constants/roles.js");
const { getDashboardStats } = require("./stats.controller");

// Aggregated counts for the dashboard home page. Read-only, so board is fine.
dashboardRouter.use(protect, authorize(...VIEW_ROLES));

// GET /api/stats/dashboard
dashboardRouter.get(
  "/dashboard",
  getDashboardStats,
);

module.exports = dashboardRouter;