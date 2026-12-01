const mongoose = require("mongoose");

const postImageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: true,
    },
    publicId: {
      type: String,
      required: true,
    },
  },
  { timestamps: false }
);

const postSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: [true, "Post text is required"],
      trim: true,
      maxlength: [10000, "Post text cannot exceed 10000 characters"],
    },
    images: {
      type: [postImageSchema],
      default: [],
      validate: {
        validator: (images) => images.length <= 10,
        message: "A post cannot contain more than 10 images",
      },
    },
  },
  { timestamps: true }
);

const Post = mongoose.model("Post", postSchema);
module.exports = Post;
