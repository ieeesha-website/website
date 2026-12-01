const dashboardRouter = require("../modules/stats/stats.routes");
const { authorize, protect } = require("../middleware/authMiddleware");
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

const routersHandler = (app) => {
  
  app.get("/", (req, res) => res.json({ message: "Welcome to the API" }));

  // Auth
  app.use('/api/auth', authRouter);

  // User profile
  app.use('/api/users', userRouter);

  // Member management
  app.use('/api/members', memberRouter);

  // Member export
  app.use('/api/members', memberExportRouter);

  app.use('/api/states', dashboardRouter);

  app.use('/api/crew', crewRouter);

  app.use('/api/seasons', seasonRouter);

  // Activities
  app.use('/api/activities', activityRouter);

  // Featured activities
  app.use('/api/activities', featuredActivityRouter);

  app.use('/api/form', formRouter);

  // Submissions
  app.use('/api/submissions', submissionRouter);

  // Tickets / Attendance
  app.use('/api/submissions', ticketRouter);

  // Submission export
  app.use('/api/submissions', submissionExportRouter);

  app.use('/api/committee-requests', committeeRequestRouter);

  app.use('/api/settings', settingsRouter);

  app.use('/api/emails', require('../modules/email/email.routes'));

  app.use('/api/admin', adminRouter);

  app.all(/.*/, (req, res) => {
    res.status(404).json({ message: "This router is not exist" });
  });

  app.use(globalErrorHandler);
};

module.exports = {routersHandler}
