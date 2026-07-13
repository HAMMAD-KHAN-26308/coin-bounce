const Joi = require("joi");
const Comment = require("../models/comment");
const CommentDto = require("../dto/comment");

const mongodbIdPattern = /^[0-9a-fA-F]{24}$/;

const commentController = {
  async create(req, res, next) {
    const createCommentSchema = Joi.object({
      content: Joi.string().required(),
      author: Joi.string().regex(mongodbIdPattern).required(),
      blog: Joi.string().regex(mongodbIdPattern).required(),
    });

    const { error } = createCommentSchema.validate(req.body);

    if (error) {
      return next(error);
    }

    const { content, author, blog } = req.body;

    try {
      const newComment = new Comment({
        content,
        author,
        blog,
      });

      await newComment.save();
    } catch (error) {
      return next(error);
    }

    return res.status(201).json({ message: "comment created" });
  },
  async getById(req, res, next) {
    const getByIdSchema = Joi.object({
      id: Joi.string().regex(mongodbIdPattern).required(),
    });

    const { error } = getByIdSchema.validate(req.params);

    if (error) {
      return next(error);
    }

    const { id } = req.params;

    let comments;

    try {
      comments = await Comment.find({ blog: id }).populate("author");
    } catch (error) {
      return next(error);
    }

    let commentsDto = [];

    for (let i = 0; i < comments.length; i++) {
      const obj = new CommentDto(comments[i]);
      commentsDto.push(obj);
    }

    return res.status(200).json({ data: commentsDto });
  },

  async update(req, res, next) {
    const updateSchema = Joi.object({
      id: Joi.string().regex(mongodbIdPattern).required(),
      content: Joi.string().required(),
    });

    const { error } = updateSchema.validate({
      id: req.params.id,
      content: req.body.content,
    });

    if (error) {
      return next(error);
    }

    const { id } = req.params;
    const { content } = req.body;

    try {
      const comment = await Comment.findById(id);

      if (!comment) {
        return res.status(404).json({
          message: "Comment not found",
        });
      }

      // owner check
      if (comment.author.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          message: "Unauthorized",
        });
      }

      comment.content = content;

      await comment.save();

      return res.status(200).json({
        message: "Comment updated successfully",
      });
    } catch (err) {
      return next(err);
    }
  },

  async delete(req, res, next) {
    
    const deleteSchema = Joi.object({
      id: Joi.string().regex(mongodbIdPattern).required(),
    });

    const { error } = deleteSchema.validate(req.params);

    if (error) {
      return next(error);
    }

    const { id } = req.params;

    try {
      const comment = await Comment.findById(id);

      if (!comment) {
        return res.status(404).json({
          message: "Comment not found",
        });
      }

      // owner check
      if (comment.author.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          message: "Unauthorized",
        });
      }

      await Comment.findByIdAndDelete(id);

      return res.status(200).json({
        message: "Comment deleted successfully",
      });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = commentController;
