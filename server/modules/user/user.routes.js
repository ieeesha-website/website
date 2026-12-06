const express = require("express");
const userRouter = express.Router();
const {
  getUserProfile,
  updateUserProfile,
  getEventsForMember,
} = require("./user.controller");

const { protect, authorize, authorizeSelfOr } = require("../../middleware/authMiddleware");
const { VIEW_ROLES } = require("../../constants/roles");

// Protected Routes
userRouter.get("/profile", protect, getUserProfile);

userRouter.put("/profile/:id", protect, authorizeSelfOr(), updateUserProfile);

userRouter.get(
  "/:id/events",
  protect,
  authorizeSelfOr(...VIEW_ROLES),
  getEventsForMember,
);

module.exports = userRouter;
