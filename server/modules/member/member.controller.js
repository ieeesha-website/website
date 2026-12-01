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

// @desc    Create a privileged user (Board, XCom, Scanner)
// @route   POST /api/users/create-internal
// @access  Private (XCom Only)
const createUser = async (req, res) => {
  const { name, email, password, role, committee } = req.body;

  const userExists = await User.findOne({ email });
  if (userExists) {
    return res.status(400).json({ message: "User already exists" });
  }

  // Validate Allowed Roles. Reads from the shared constant so this cannot
  // drift from the schema enum the way the previous hand-typed list did.
  if (!ASSIGNABLE_ROLES.includes(role)) {
    return res
      .status(400)
      .json({ message: "Invalid role. Use register for normal users." });
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  const user = await User.create({
    name,
    email,
    password: hashedPassword,
    role,
    committee, // Optional, for assigning Board members to committees
  });

  res.status(201).json({
    message: `Success! Created new ${role}.`,
    user: { id: user._id, name: user.name, role: user.role },
  });
};


// ==========================================
// 3. ADMIN MANAGEMENT MODULE
// ==========================================

// @desc    Get all users (Advanced Filtering for Email Sender)
// @route   GET /api/users
// @access  Private (XCom/Board)

const getUsers = async (req, res) => {
  try {
    const queryObj = { ...req.query };
    const excludedFields = [
      "page",
      "sort",
      "limit",
      "fields",
      "search",
      "formId",
      "attendedOnly",
      "allIds",
    ];

    excludedFields.forEach((el) => delete queryObj[el]);

    // --- A. FORM PARTICIPATION LOGIC ---
    if (req.query.formId) {
      const submissionQuery = { formId: req.query.formId };

      // Filter by Attendance (Scanned users only)
      if (req.query.attendedOnly === "true") {
        submissionQuery.attended = true;
      }

      const submissions =
        await Submission.find(submissionQuery).select("registrantEmail");

      const registrantEmails = submissions.map((sub) => sub.registrantEmail);

      // Filter Users by these emails
      queryObj.email = { $in: registrantEmails };
    }

    // --- B. SEARCH LOGIC (Name or Email) ---
    if (req.query.search) {
      const searchRegex = {
        $regex: req.query.search,
        $options: "i",
      };

      // Use $and if email filter already exists to avoid overwriting
      if (queryObj.email) {
        queryObj.$and = [
          {
            $or: [{ name: searchRegex }, { email: searchRegex }],
          },
        ];
      } else {
        queryObj.$or = [{ name: searchRegex }, { email: searchRegex }];
      }
    }

    // --- C. ROLE LOGIC (Multi-select) ---
    if (req.query.role) {
      const roles = req.query.role.split(",");
      queryObj.role = { $in: roles };
    }

    // --- C2. COLLEGE LOGIC (Multi-select) ---
    if (req.query.college) {
      const colleges = req.query.college.split(",");
      queryObj.college = { $in: colleges };
    }

    // --- C3. YEAR LOGIC (Multi-select) ---
    if (req.query.yearOfStudy) {
      const years = req.query.yearOfStudy
        .split(",")
        .map(Number)
        .filter((n) => !isNaN(n));

      queryObj.yearOfStudy = { $in: years };
    }

    // --- C4. POSITION LOGIC (Multi-select) ---
    if (req.query.position) {
      const positions = req.query.position.split(",");
      queryObj.position = { $in: positions };
    }

    // --- BUILD QUERY ---
    let query = User.find(queryObj);

    // Sorting
    if (req.query.sort) {
      const sortBy = req.query.sort.split(",").join(" ");
      query = query.sort(sortBy);
    } else {
      query = query.sort("-createdAt");
    }

    // Field Limiting (Excel Export)
    if (req.query.fields) {
      const fields = req.query.fields.split(",").join(" ");
      query = query.select(fields);
    } else {
      query = query.select("-password");
    }

    // Count matching users
    const count = await User.countDocuments(queryObj);
    const allUsersCount = await User.countDocuments();

    // --- SELECT ALL IDS (WITHOUT PAGINATION) ---
    if (req.query.allIds === "true") {
      const users = await User.find(queryObj).select("_id");

      return res.json({
        ids: users.map((user) => user._id),
        total: count,
      });
    }

    // --- PAGINATION ---
    const page = parseInt(req.query.page, 10) || 1;
    const limit = parseInt(req.query.limit, 10) || 1000;
    const skip = (page - 1) * limit;

    query = query.skip(skip).limit(limit);

    // EXECUTE
    const users = await query;

    res.json({
      users,
      total: count,
      allUsersCount,
      page,
      pages: Math.ceil(count / limit),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


const getAllMembers = catchAsync(async (req, res, next) => {
  const allUsers = await User.find();
  if (!allUsers || allUsers.length === 0) {
    return next(new AppError("No users to show", 400));
  }
  res.status(200).json({
    dataLength: allUsers.length,
    data: allUsers,
  });
});

//create member
const createMember = catchAsync(async (req, res, next) => {
  const allowedRoles = ASSIGNABLE_ROLES;
  const {
    name,
    email,
    password,
    role,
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
    committee,
    optionalData,
  } = req.body;
  if (!name || !email || !password || !password || !role) {
    return next(
      new AppError("Please Provide name, email, role and password", 400),
    );
  }
  if (!allowedRoles.includes(role)) {
    return next(
      new AppError(
        `Invalid role. Allowed roles are: ${allowedRoles.join(", ")}`,
        400,
      ),
    );
  }
  const exists = await User.findOne({ email: email });
  if (exists) {
    return next(new AppError("Member already exists", 400));
  }
  const newMember = await User.create({
    name: name,
    email: email,
    password: password,
    role: role,
    phone: phone,
    dateOfBirth: dateOfBirth,
    position: position,
    university: university,
    college: college,
    yearOfStudy: yearOfStudy,
    interests,
    organization: organization,
    roleInOrganization: roleInOrganization,
    yearsOfExperience: yearsOfExperience,
    reasonForRegistration: reasonForRegistration,
    committee: committee,
    optionalData: optionalData,
  });
  res.status(201).json({
    status: "success",
    message: "Member created successfly",
    data: newMember,
  });
});

//get member
const getMember = catchAsync(async (req, res, next) => {
  const member = await User.findById(req.params.id);
  if (!member) {
    return next(new AppError("Member not found", 400));
  }
  res.status(200).json({
    status: "success",
    data: member,
  });
});
// upgrade member role
const upgradeMemberRole = catchAsync(async (req, res, next) => {
  const { role } = req.body;
  const allowedRoles = ASSIGNABLE_ROLES;
  if (!role) {
    return next(new AppError("Role is required", 400));
  }
  if (!allowedRoles.includes(role)) {
    return next(
      new AppError(
        `Invalid role. Allowed roles are: ${allowedRoles.join(", ")}`,
        400,
      ),
    );
  }
  // Nobody may change their own role, xcom included. The route already limits
  // this to xcom, but the rule belongs here too: without it, any future caller
  // of this controller becomes a self-promotion path.
  if (String(req.params.id) === String(req.user?._id)) {
    return next(new AppError("You cannot change your own role", 403));
  }
  const updatedMember = await User.findByIdAndUpdate(
    req.params.id,
    { role },
    { returnDocument: "after" },
  );
  if (!updatedMember) {
    return next(new AppError("Member not found", 400));
  }
  res.status(200).json({
    status: "success",
    message: "Member role updated successfly",
    data: updatedMember,
  });
});

//delete member
const deleteMember = catchAsync(async (req, res, next) => {
  // Only xcom can delete other users; anyone can delete themselves
  const isSuperAdmin = req.user?.role === "xcom";
  const isSelf = String(req.params.id) === String(req.user?._id);

  if (!isSuperAdmin && !isSelf) {
    return next(new AppError("You can only delete your own account", 403));
  }

  const member = await User.findByIdAndDelete(req.params.id);
  if (!member) {
    return next(new AppError("Member not found", 400));
  }

  // Completely remove the user's related data
  await Submission.deleteMany({ userId: member._id });
  await PendingRequest.deleteMany({ userId: member._id });

  res.status(200).json({
    status: "success",
    message: "Member deleted successfully",
    deletedId: member._id,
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

const searchMembers = catchAsync(async (req, res, next) => {
  const { keyword } = req.query;
  if (!keyword) {
    return next(new AppError("Search query is required", 400));
  }
  const searchRegex = { $regex: keyword, $options: "i" };
  const members = await User.find({
    $or: [{ name: searchRegex }, { email: searchRegex }],
  });
  if (!members || members.length === 0) {
    return next(
      new AppError("No members found matching the search query", 400),
    );
  }
  res.status(200).json({
    status: "success",
    dataLength: members.length,
    data: members,
  });
});

module.exports = {
  createUser,
  getUsers,
  getAllMembers,
  createMember,
  getMember,
  upgradeMemberRole,
  deleteMember,
  searchMembers,
};
