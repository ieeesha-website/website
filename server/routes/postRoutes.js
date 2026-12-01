const express = require("express");
const {
  createPost,
  getPosts,
  getPostById,
  updatePost,
  deletePost,
} = require("../controllers/postController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { WRITE_ROLES } = require("../constants/roles");
const upload = require("../middleware/uploadMiddleware");

const postRouter = express.Router();

postRouter.get("/", getPosts);
postRouter.get("/:id", getPostById);
postRouter.post("/", protect, authorize(...WRITE_ROLES), upload.array("images", 10), createPost);
postRouter.put("/:id", protect, authorize(...WRITE_ROLES), upload.array("images", 10), updatePost);
postRouter.delete("/:id", protect, authorize(...WRITE_ROLES), deletePost);

module.exports = postRouter;
