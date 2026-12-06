const express = require("express");
const memberRouter = express.Router();
const {
  createUser,
  getUsers,
  getAllMembers,
  createMember,
  getMember,
  upgradeMemberRole,
  deleteMember,
  searchMembers,
} = require("./member.controller");

const { protect, authorize } = require("../../middleware/authMiddleware");
const { VIEW_ROLES, WRITE_ROLES } = require("../../constants/roles");

// Reads: board may look, but may not touch.
memberRouter.get("/all", protect, authorize(...VIEW_ROLES), getUsers);
memberRouter.get(
  "/members",
  protect,
  authorize(...VIEW_ROLES),
  getAllMembers,
);
memberRouter.get(
  "/members/:id",
  protect,
  authorize(...VIEW_ROLES),
  getMember,
);

// Writes: xcom only.
memberRouter.post("/create-internal", protect, authorize(...WRITE_ROLES), createUser);
memberRouter.post(
  "/members",
  protect,
  authorize(...WRITE_ROLES),
  createMember,
);
memberRouter.patch(
  "/members/:id",
  protect,
  authorize(...WRITE_ROLES),
  upgradeMemberRole,
);
memberRouter.delete(
  "/members/:id",
  protect,
  authorize(...WRITE_ROLES),
  deleteMember,
);

memberRouter.get(
  "/search",
  protect,
  authorize(...VIEW_ROLES),
  searchMembers,
);

module.exports = memberRouter;
