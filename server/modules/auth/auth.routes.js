const express = require("express");
const authRouter = express.Router();
const {
  loginUser,
  logoutUser,
  registerUser,
  verifyEmailOTP,
  updatePassword,
  forgetPassword,
  resetPassword,
} = require("./auth.controller");

const { protect, authorizeSelfOr } = require("../../middleware/authMiddleware");

// Public Routes
authRouter.post("/register", registerUser);
authRouter.post("/verify-email", verifyEmailOTP);
authRouter.post("/login", loginUser);
authRouter.post("/logout", logoutUser);

authRouter.put(
  "/update-password/:id",
  protect,
  authorizeSelfOr(),
  updatePassword,
);
authRouter.post("/forgot-password", forgetPassword);
authRouter.post("/reset-password", resetPassword);

module.exports = authRouter;
