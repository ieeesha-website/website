const dashboardRouter = require("../modules/stats/stats.routes");
const { globalErrorHandler } = require("../middleware/errorsMiddleware");
const activityRouter = require("../modules/activity/activity.routes");
const featuredActivityRouter = require("../modules/featured-activity/featured-activity.routes");
const adminRouter = require("../modules/backup/backup.routes");
const crewRouter = require("../modules/crew/crew.routes");
const seasonRouter = require("../modules/season/season.routes");
const userRouter = require("../modules/user/user.routes");
const authRouter = require("../modules/auth/auth.routes");
const memberRouter = require("../modules/member/member.routes");
const memberExportRouter = require("../modules/member-export/member-export.routes");
const formRouter = require("../modules/form/form.routes");
const submissionRouter = require("../modules/submission/submission.routes");
const ticketRouter = require("../modules/ticket/ticket.routes");
const submissionExportRouter = require("../modules/submission-export/submission-export.routes");
const committeeRequestRouter = require("../modules/committee-request/committee-request.routes");
const settingsRouter = require("../modules/settings/settings.routes");
const postRouter = require("../modules/post/post.routes");

const routersHandler = (app) => {
  app.get("/", (req, res) => res.json({ message: "Welcome to the API" }));

  // Keep the existing /api/users base path for all user-related endpoints.
  app.use("/api/users", authRouter);
  app.use("/api/users", userRouter);
  app.use("/api/users", memberRouter);
  app.use("/api/users", memberExportRouter);

  app.use("/api/states", dashboardRouter);
  app.use("/api/crew", crewRouter);
  app.use("/api/seasons", seasonRouter);

  // Register specific activity paths before the generic /:id route.
  app.use("/api/activities", featuredActivityRouter);
  app.use("/api/activities", activityRouter);

  app.use("/api/form", formRouter);

  // Register specific submission paths before /:userid/:formid.
  app.use("/api/submissions", submissionExportRouter);
  app.use("/api/submissions", ticketRouter);
  app.use("/api/submissions", submissionRouter);

  app.use("/api/committee-requests", committeeRequestRouter);
  app.use("/api/settings", settingsRouter);
  app.use("/api/emails", require("../modules/email/email.routes"));
  app.use("/api/admin", adminRouter);
  
  app.use("/api/posts", postRouter);

  app.all(/.*/, (req, res) => {
    res.status(404).json({ message: "This router is not exist" });
  });

  app.use(globalErrorHandler);
};

module.exports = { routersHandler };
