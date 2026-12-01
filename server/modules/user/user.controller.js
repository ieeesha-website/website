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

// @desc    Get current user profile
// @route   GET /api/users/profile
// @access  Private
const getUserProfile = async (req, res) => {
  // req.user is set by the 'protect' middleware
  const user = await User.findById(req.user.id);
  if (!user) {
    throw new AppError("User not found", 404);
  }

  const allSubmissions = await Submission.find({ userId: user._id });

  const attendedActs = allSubmissions.filter((sub) => sub.attended === true);
  const notAttendedActs = allSubmissions.filter(
    (sub) => sub.attended === false,
  );

  res.json({
    success: true,
    user: {
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      committee: user.committee,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth,
      position: user.position,
      university: user.university,
      college: user.college,
      yearOfStudy: user.yearOfStudy,
      organization: user.organization,
      roleInOrganization: user.roleInOrganization,
      yearsOfExperience: user.yearsOfExperience,
      reasonForRegistration: user.reasonForRegistration,
      interests: user.interests,
      optionalData: user.optionalData,
      createdAt: user.createdAt,
      submissions: { attended: attendedActs, notAttended: notAttendedActs },
    },
  });
};


// @desc    Update User Profile (Self-Service)
// @route   PUT /api/users/:id
// @access  Private (User can only update their own profile)
const updateUserProfile = catchAsync(async (req, res) => {
  if (req.user.id != req.params.id) {
    throw new AppError("HACKER : You can only update your own profile", 403);
  }
  const user = await User.findById(req.user.id);

  if (!user) {
    throw new AppError("User not found", 404);
  }

  const restrictedFields = [
    "email",
    "password",
    "role",
    "position",
    "isVerified",
    "otp",
    "otpExpires",
    "resetPasswordToken",
    "resetPasswordExpires",
  ];

  let hasRestrictedField = false;
  restrictedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      hasRestrictedField = true;
    }
  });

  if (hasRestrictedField) {
    throw new AppError("You are not allowed to update restricted fields", 403);
  }
  // Only allow updates to specific fields
  const allowedUpdates = [
    "name",
    "phone",
    "dateOfBirth",
    "university",
    "college",
    "yearOfStudy",
    "organization",
    "roleInOrganization",
    "yearsOfExperience",
    "reasonForRegistration",
    "interests",
    // "committee" is deliberately absent. A committee is only ever granted by
    // the board approving a PendingRequest, so it must not be settable here or
    // anyone could put themselves in any committee.
    "optionalData",
  ];

  const updates = {};
  allowedUpdates.forEach((field) => {
    if (req.body[field] !== undefined) {
      updates[field] = req.body[field];
    }
  });

  const updatedUser = await User.findByIdAndUpdate(req.user.id, updates, {
    returnDocument: "after",
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    user: {
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role,
      phone: updatedUser.phone,
      dateOfBirth: updatedUser.dateOfBirth,
      position: updatedUser.position,
      university: updatedUser.university,
      college: updatedUser.college,
      yearOfStudy: updatedUser.yearOfStudy,
      organization: updatedUser.organization,
      roleInOrganization: updatedUser.roleInOrganization,
      yearsOfExperience: updatedUser.yearsOfExperience,
      reasonForRegistration: updatedUser.reasonForRegistration,
      interests: updatedUser.interests,
      committee: updatedUser.committee,
      optionalData: updatedUser.optionalData,
    },
  });
});


const getEventsForMember = catchAsync(async (req, res, next) => {
  const userId = req.params.id;
  const user = await User.findById(userId);
  if (!user) {
    return next(new AppError("User not found", 400));
  }
  const submissions = await Submission.find({
    registrantEmail: user.email,
  }).populate({
    path: "formId",
    populate: { path: "activityID", model: "Activity" },
  });
  if (!submissions || submissions.length === 0) {
    return next(new AppError("No events found for this member", 400));
  }
  res.status(200).json({
    status: "success",
    data: submissions,
  });
});


module.exports = {
  getUserProfile,
  updateUserProfile,
  getEventsForMember,
};
