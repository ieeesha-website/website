const User = require("../../models/UserModel");
const Submission = require("../../models/SubmissionModel");
const PendingRequest = require("../../models/PendingRequest");
const { readSettings } = require("../settings/settings.controller");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const ExcelJS = require("exceljs");
const {
  sendOTPEmail,
  resetPasswordEmailToken,
} = require("../../utils/sendEmail.js");
const { catchAsync, AppError } = require("../../middleware/errorsMiddleware.js");
const { ASSIGNABLE_ROLES } = require("../../constants/roles");

// @desc    Export Users to Excel (matches current filters)
// @route   GET /api/users/export
// @access  Private (Admin/XCom)
const exportUsersToExcel = async (req, res) => {
  try {
    // 1. REUSE THE FILTER LOGIC
    // (Exact same logic as getUsers, but we removed Pagination)
    const queryObj = { ...req.query };
    const excludedFields = [
      "page",
      "sort",
      "limit",
      "fields",
      "search",
      "formId",
      "attendedOnly",
    ];
    excludedFields.forEach((el) => delete queryObj[el]);

    // Form/Event Filters
    if (req.query.formId) {
      const submissionQuery = { formId: req.query.formId };
      if (req.query.attendedOnly === "true") {
        submissionQuery.attended = true;
      }
      const submissions =
        await Submission.find(submissionQuery).select("registrantEmail");
      const registrantEmails = submissions.map((sub) => sub.registrantEmail);
      queryObj.email = { $in: registrantEmails };
    }

    // Search Filters
    if (req.query.search) {
      const searchRegex = { $regex: req.query.search, $options: "i" };
      if (queryObj.email) {
        queryObj.$and = [
          { $or: [{ name: searchRegex }, { email: searchRegex }] },
        ];
      } else {
        queryObj.$or = [{ name: searchRegex }, { email: searchRegex }];
      }
    }

    // Role Filters
    if (req.query.role) {
      const roles = req.query.role.split(",");
      queryObj.role = { $in: roles };
    }

    // 2. FETCH DATA (No Pagination!)
    const users = await User.find(queryObj).sort("-createdAt");

    // 3. CREATE EXCEL WORKBOOK
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Users");

    // Define Columns
    worksheet.columns = [
      { header: "Name", key: "name", width: 25 },
      { header: "Email", key: "email", width: 30 },
      { header: "Role", key: "role", width: 10 },
      { header: "Position", key: "position", width: 12 },
      { header: "Phone", key: "phone", width: 15 },
      { header: "University", key: "university", width: 20 },
      { header: "College", key: "college", width: 20 },
      { header: "Year", key: "yearOfStudy", width: 10 },
      { header: "Organization", key: "organization", width: 20 },
      { header: "Role in Organization", key: "roleInOrganization", width: 20 },
      { header: "Years of Experience", key: "yearsOfExperience", width: 10 },
      {
        header: "Reason for Registration",
        key: "reasonForRegistration",
        width: 30,
      },
      { header: "Committee", key: "committee", width: 15 },
    ];

    // Style the Header Row (Bold & Yellow)
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFFE0" }, // Light Yellow
    };

    // Add Data Rows
    users.forEach((user) => {
      worksheet.addRow({
        name: user.name,
        email: user.email,
        role: user.role,
        position: user.position || "-",
        phone: user.phone || "-",
        university: user.university || "-",
        college: user.college || "-",
        yearOfStudy: user.yearOfStudy || "-",
        organization: user.organization || "-",
        roleInOrganization: user.roleInOrganization || "-",
        yearsOfExperience: user.yearsOfExperience || "-",
        reasonForRegistration: user.reasonForRegistration || "-",
        committee: user.committee || "-",
      });
    });

    // 4. SEND RESPONSE (Download)
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=" + "users_export.xlsx",
    );

    await workbook.xlsx.write(res);
    res.status(200).end();
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// @desc    Export Specific Users to Excel (matches current filters)
// @route   POST /api/users/export-specific
// @access  Private (Admin/XCom)
const exportSpecificUsersToExcel = async (req, res) => {
  try {
    let userIds = req.body.userIds; // Expecting an array of user IDs in the request body

    if (typeof userIds === "string") {
      userIds = userIds.split(",");
    }

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return res
        .status(400)
        .json({ message: "Please provide an array of userIds" });
    }

    // Filter out invalid ObjectIds to prevent errors during the query
    const validUserIds = userIds.filter((id) =>
      mongoose.Types.ObjectId.isValid(id),
    );
    if (validUserIds.length === 0) {
      return res
        .status(400)
        .json({ message: "None of the provided IDs are valid." });
    }

    const users = await User.find({ _id: { $in: validUserIds } })
      .sort("-createdAt")
      .lean();

    if (users.length === 0) {
      return res
        .status(404)
        .json({ message: "No users found with the provided IDs" });
    }

    if (users.length === 0) {
      return res
        .status(404)
        .json({ message: "No users found with the provided IDs" });
    }

    // CREATE EXCEL WORKBOOK
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Selected Users");

    // Define Columns
    worksheet.columns = [
      { header: "Name", key: "name", width: 25 },
      { header: "Email", key: "email", width: 30 },
      { header: "Role", key: "role", width: 10 },
      { header: "Position", key: "position", width: 12 },
      { header: "Phone", key: "phone", width: 15 },
      { header: "University", key: "university", width: 20 },
      { header: "College", key: "college", width: 20 },
      { header: "Year", key: "yearOfStudy", width: 10 },
      { header: "Organization", key: "organization", width: 20 },
      { header: "Role in Organization", key: "roleInOrganization", width: 20 },
      { header: "Years of Experience", key: "yearsOfExperience", width: 10 },
      {
        header: "Reason for Registration",
        key: "reasonForRegistration",
        width: 30,
      },
      { header: "Committee", key: "committee", width: 15 },
    ];

    // Style the Header Row (Bold & Yellow)
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFFE0" }, // Light Yellow
    };

    // Add Data Rows
    users.forEach((user) => {
      worksheet.addRow({
        name: user.name || "Unknown",
        email: user.email || "-",
        role: user.role || "-",
        position: user.position || "-",
        phone: user.phone || "-",
        university: user.university || "-",
        college: user.college || "-",
        yearOfStudy: user.yearOfStudy || "-",
        organization: user.organization || "-",
        roleInOrganization: user.roleInOrganization || "-",
        yearsOfExperience: user.yearsOfExperience || "-",
        reasonForRegistration: user.reasonForRegistration || "-",
        committee: user.committee || "-",
      });
    });

    // SEND RESPONSE (Download)
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=selected_users_export.xlsx",
    );

    await workbook.xlsx.write(res);
    return res.status(200).end();
  } catch (error) {
    console.error("Export Specific Users Error:", error);
    return res.status(500).json({ message: error.message });
  }
};

//admins-members CRUD operations

module.exports = {
  exportUsersToExcel,
  exportSpecificUsersToExcel,
};
