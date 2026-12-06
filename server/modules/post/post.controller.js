const mongoose = require("mongoose");
const Post = require("../../models/PostModel");
const cloudinary = require("../../config/cloudinary");
const { AppError, catchAsync } = require("../../middleware/errorsMiddleware");

const MAX_IMAGES = 10;

const validateImageFiles = (files = []) => {
  if (files.some((file) => !file.mimetype || !file.mimetype.startsWith("image/"))) {
    throw new AppError("Only image files are allowed", 400);
  }
};

const uploadImage = (buffer) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: "posts", resource_type: "image" },
      (error, result) => {
        if (error) return reject(error);
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });

const destroyImages = async (images = []) => {
  await Promise.all(
    images.map((image) =>
      cloudinary.uploader.destroy(image.publicId, { resource_type: "image" })
    )
  );
};

const uploadImages = async (files) => {
  const uploadedImages = [];
  try {
    for (const file of files) {
      uploadedImages.push(await uploadImage(file.buffer));
    }
    return uploadedImages;
  } catch (error) {
    if (uploadedImages.length) {
      try {
        await destroyImages(uploadedImages);
      } catch (cleanupError) {
        console.error("Could not clean up uploaded post images:", cleanupError.message);
      }
    }
    throw error;
  }
};

const parseImageIdsToRemove = (value) => {
  if (value === undefined) return [];

  let ids = value;
  if (typeof value === "string") {
    try {
      ids = JSON.parse(value);
    } catch {
      throw new AppError("removeImageIds must be a JSON array of image IDs", 400);
    }
  }

  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
    throw new AppError("removeImageIds must be a JSON array of image IDs", 400);
  }
  return ids;
};

const validatePostId = (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError("Invalid post ID", 400);
  }
};

const getPosts = catchAsync(async (req, res) => {
  // pagination feature
  let page = Number(req.query.page) || 1;
  let limit = Number(req.query.limit) || 10;

  if (!Number.isInteger(page) || page < 1)
    page = 1;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    limit = 10;

  const skip = (page - 1) * limit;

  const [posts, totalItems] = await Promise.all([
    Post.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Post.countDocuments(),
  ]);

  res.json({
    success: true,
    pagination: {
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
      currentPage: page,
      itemsPerPage: limit,
    },
    posts,
  });
});

const getPostById = catchAsync(async (req, res) => {
  validatePostId(req.params.id);
  const post = await Post.findById(req.params.id).lean();
  if (!post) throw new AppError("Post not found", 404);
  res.json({ success: true, post });
});

const createPost = catchAsync(async (req, res) => {
  const body = req.body || {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) throw new AppError("Post text is required", 400);
  if (text.length > 10000) throw new AppError("Post text cannot exceed 10000 characters", 400);

  const files = req.files || [];
  validateImageFiles(files);
  const images = await uploadImages(files);

  let post;
  try {
    post = await Post.create({ text, images });
  } catch (error) {
    if (images.length) {
      try {
        await destroyImages(images);
      } catch (cleanupError) {
        console.error("Could not clean up post images after a failed create:", cleanupError.message);
      }
    }
    throw error;
  }

  res.status(201).json({ success: true, post });
});

const updatePost = catchAsync(async (req, res) => {
  validatePostId(req.params.id);
  const post = await Post.findById(req.params.id);
  if (!post) throw new AppError("Post not found", 404);

  const body = req.body || {};
  const files = req.files || [];
  validateImageFiles(files);
  const imageIdsToRemove = parseImageIdsToRemove(body.removeImageIds);
  if (new Set(imageIdsToRemove).size !== imageIdsToRemove.length) {
    throw new AppError("removeImageIds cannot contain duplicates", 400);
  }
  const imagesToRemove = imageIdsToRemove.map((id) => {
    const image = post.images.id(id);
    if (!image) throw new AppError(`Image ${id} does not belong to this post`, 400);
    return image;
  });
  const remainingCount = post.images.length - imagesToRemove.length;
  if (remainingCount + files.length > MAX_IMAGES) {
    throw new AppError(`A post cannot contain more than ${MAX_IMAGES} images`, 400);
  }

  if (body.text !== undefined) {
    if (typeof body.text !== "string" || !body.text.trim()) {
      throw new AppError("Post text cannot be empty", 400);
    }
    if (body.text.trim().length > 10000) {
      throw new AppError("Post text cannot exceed 10000 characters", 400);
    }
  }
  if (body.text === undefined && files.length === 0 && imageIdsToRemove.length === 0) {
    throw new AppError("Provide text, images, or removeImageIds to update the post", 400);
  }

  const newImages = await uploadImages(files);
  if (body.text !== undefined) post.text = body.text.trim();
  imagesToRemove.forEach((image) => image.deleteOne());
  post.images.push(...newImages);
  try {
    await post.save();
  } catch (error) {
    if (newImages.length) {
      try {
        await destroyImages(newImages);
      } catch (cleanupError) {
        console.error("Could not clean up post images after a failed update:", cleanupError.message);
      }
    }
    throw error;
  }

  let cleanupWarning;
  if (imagesToRemove.length) {
    try {
      await destroyImages(imagesToRemove);
    } catch (error) {
      console.error("Could not delete removed post images:", error.message);
      cleanupWarning = "Post updated, but one or more removed images could not be deleted";
    }
  }

  res.json({ success: true, post, ...(cleanupWarning ? { warning: cleanupWarning } : {}) });
});

const deletePost = catchAsync(async (req, res) => {
  validatePostId(req.params.id);
  const post = await Post.findByIdAndDelete(req.params.id);
  if (!post) throw new AppError("Post not found", 404);

  let cleanupWarning;
  try {
    await destroyImages(post.images);
  } catch (error) {
    console.error("Could not delete post images:", error.message);
    cleanupWarning = "Post deleted, but one or more images could not be deleted";
  }

  res.json({ success: true, message: "Post deleted", ...(cleanupWarning ? { warning: cleanupWarning } : {}) });
});

module.exports = { createPost, getPosts, getPostById, updatePost, deletePost };
