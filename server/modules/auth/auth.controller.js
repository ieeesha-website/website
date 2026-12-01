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
// --- HELPER: Generate JWT Token ---
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: "30d",
  });
};

// ==========================================
// 1. AUTHENTICATION MODULE
// ==========================================

// @desc    Auth user & get token (Login)
// @route   POST /api/users/login
// @access  Public
const loginUser = catchAsync(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+password",
  );

  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new AppError("Invalid email or password", 401);
  }

  if (!user.isVerified) {
    throw new AppError(
      "Account not verified. Please check your email for the OTP.",
      403,
    );
  }

  const token = generateToken(user._id);
  const isProduction = process.env.NODE_ENV !== "development";

  res.cookie("jwt", token, {
    httpOnly: true,
    secure: isProduction, // MUST be true in production for 'none' to work
    sameSite: isProduction ? "none" : "lax", // 'none' allows the AJAX POST
    domain: isProduction ? ".ieeesha.org" : undefined,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });

  res.json({
    _id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    committee: user.committee,
    position: user.position,
  });
});

// @desc    Logout user / clear cookie
// @route   POST /api/users/logout
// @access  Public
const logoutUser = (req, res) => {
  const isProduction = process.env.NODE_ENV !== "development";

  res.cookie("jwt", "", {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    domain: isProduction ? ".ieeesha.org" : undefined,
    expires: new Date(0),
  });
  res.status(200).json({ message: "Logged out" });
};
// ==========================================
// 2. REGISTRATION MODULE
// ==========================================

// @desc    Register a new user (Public Sign Up)
// @route   POST /api/users
// @access  Public
const registerUser = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      confirmPassword,
      phone,
      dateOfBirth,
      position,
      university,
      college,
      yearOfStudy,
      interests,
      organization,
      roleInOrganization,
      yearsOfExperience,
      reasonForRegistration,
    } = req.body;

    // An admin can close public sign-up. Checked before anything is created so
    // a closed form leaves no half-made account behind. Signing in is a
    // different endpoint and is deliberately not affected.
    const settings = await readSettings();
    if (!settings.registrationOpen) {
      throw new AppError(
        "Registration is currently closed. Please try again later.",
        403,
      );
    }

    if (password !== confirmPassword) {
      throw new AppError("Passwords do not match", 400);
    }

    // --- POSITION VALIDATION ---
    if (!["student", "professional"].includes(position)) {
      throw new AppError(
        'Position must be either "student" or "professional"',
        400,
      );
    }

    if (position === "student") {
      if (
        !university ||
        !college ||
        yearOfStudy === "" ||
        yearOfStudy == null
      ) {
        throw new AppError(
          "Students must provide university, college, and year of study",
          400,
        );
      }
    } else if (position === "professional") {
      if (
        !organization ||
        !roleInOrganization ||
        yearsOfExperience === "" ||
        yearsOfExperience == null
      ) {
        throw new AppError(
          "Professionals must provide organization, role in organization, and years of experience",
          400,
        );
      }
    }

    const userExists = await User.findOne({ email: email.toLowerCase() });
    if (userExists) {
      throw new AppError("User already exists", 400);
    }

    // --- SECURITY: Role Sanitization ---
    // Self-registration can ONLY ever produce a "member". Any role in the body
    // is ignored rather than validated, so there is no path to a privileged
    // account through the public endpoint - promotion is an xcom action.
    const finalRole = "member";

    // Hash Password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpires = new Date(Date.now() + 15 * 60 * 1000);

    const userData = {
      name,
      email,
      password: hashedPassword,
      role: finalRole,
      otp,
      otpExpires,
      phone,
      dateOfBirth,
      position,
    };

    // Position-specific fields
    if (position === "student") {
      userData.university = university;
      userData.college = college;
      userData.yearOfStudy = yearOfStudy;
      userData.interests = interests;
    } else if (position === "professional") {
      userData.organization = organization;
      userData.roleInOrganization = roleInOrganization;
      userData.yearsOfExperience = yearsOfExperience;
      userData.reasonForRegistration = reasonForRegistration;
    }

    const user = await User.create(userData);

    // A committee is no longer chosen here. New members apply for one from the
    // committees page once they have an account, which creates a PendingRequest
    // for the board to approve.

    const emailSent = await sendOTPEmail(user.email, otp);

    if (!emailSent) {
      throw new AppError("User registered, but failed to send OTP email.", 500);
    }

    res.status(201).json({
      message: "Registration successful. Please check your email for the OTP.",
      email: user.email,
    });
  } catch (error) {
    // Respect the status carried by AppError (e.g. 400 for "User already exists",
    // 401 for a bad OTP) instead of reporting every failure as a server error.
    // A Mongoose ValidationError is a bad request, not a server fault.
    const status =
      error.statusCode || (error.name === "ValidationError" ? 400 : 500);
    res.status(status).json({ error: error.message });
  }
};

// @desc    Verify Email OTP
// @route   POST /api/users/verify-email
// @access  Public
const verifyEmailOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ error: "Please provide email and OTP" });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select(
      "+otp +otpExpires",
    );

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    if (user.isVerified) {
      return res.status(400).json({ message: "Account is already verified" });
    }

    if (user.otp !== otp) {
      return res.status(400).json({ error: "Invalid OTP" });
    }

    if (user.otpExpires < Date.now()) {
      return res
        .status(400)
        .json({ error: "OTP has expired. Please request a new one." });
    }

    user.isVerified = true;
    user.otp = undefined;
    user.otpExpires = undefined;
    await user.save();

    // Auto-login: issue the JWT cookie right after verification
    const token = generateToken(user._id);
    const isProduction = process.env.NODE_ENV !== "development";

    res.cookie("jwt", token, {
      httpOnly: true,
      secure: isProduction, // MUST be true in production for 'none' to work
      sameSite: isProduction ? "none" : "lax",
      domain: isProduction ? ".ieeesha.org" : undefined,
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    res.status(200).json({
      message: "Email verified successfully!",
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      committee: user.committee,
      position: user.position,
    });
  } catch (error) {
    // Same as registerUser: keep the AppError status (e.g. 400/401) intact.
    const status =
      error.statusCode || (error.name === "ValidationError" ? 400 : 500);
    res.status(status).json({ error: error.message });
  }
};

const updatePassword = catchAsync(async (req, res) => {
  const userId = req.user.id;
  const user = await User.findById(userId).select("+password");
  if (!user) {
    throw new AppError("User not found", 404);
  }

  const { currentPassword, newPassword, confirmNewPassword } = req.body;

  if (!currentPassword || !newPassword || !confirmNewPassword) {
    throw new AppError(
      "Please provide current password, new password, and confirm new password",
      400,
    );
  }

  if (newPassword !== confirmNewPassword) {
    throw new AppError(
      "New password and confirm new password do not match",
      400,
    );
  }

  const isMatch = await bcrypt.compare(currentPassword, user.password);
  if (!isMatch) {
    throw new AppError("Current password is incorrect", 400);
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(newPassword, salt);

  user.password = hashedPassword;
  await user.save();
  res.status(200).json({
    success: true,
    message: "Password updated successfully",
  });
});

const forgetPassword = catchAsync(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    throw new AppError("Please provide your email address", 400);
  }

  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    throw new AppError("User not found", 404);
  }

  const resetOTP = Math.floor(100000 + Math.random() * 900000).toString();
  const token = jwt.sign(
    { id: user._id, secret: resetOTP },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );
  user.resetPasswordToken = token;
  user.resetPasswordExpires = Date.now() + 3600000; // 1 hour
  await user.save();

  const emailsent = await resetPasswordEmailToken(email, token);
  if (!emailsent) {
    throw new AppError("Failed to send reset password email", 500);
  }

  res.status(200).json({
    success: true,
    message: "Reset password email sent successfully",
  });
});

const resetPassword = catchAsync(async (req, res) => {
  const { email, newPassword, confirmNewPassword } = req.body;
  const { token } = req.query;

  if (!token || !email || !newPassword || !confirmNewPassword) {
    throw new AppError("Please provide all required fields", 400);
  }

  if (newPassword !== confirmNewPassword) {
    throw new AppError(
      "New password and confirm new password do not match",
      400,
    );
  }

  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+resetPasswordToken +resetPasswordExpires",
  );
  if (!user) {
    throw new AppError("User not found", 404);
  }

  const tokenMatches =
    user.resetPasswordToken && user.resetPasswordToken === token;
  const isExpired =
    user.resetPasswordExpires && user.resetPasswordExpires < Date.now();
  if (!tokenMatches || isExpired) {
    throw new AppError("Invalid or expired reset token", 400);
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(newPassword, salt);

  user.password = hashedPassword;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();

  res.status(200).json({
    success: true,
    message: "Password reset successfully",
  });
});


module.exports = {
  loginUser,
  logoutUser,
  registerUser,
  verifyEmailOTP,
  updatePassword,
  forgetPassword,
  resetPassword,
  generateToken,
};
