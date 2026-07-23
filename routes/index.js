const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const authController = require("../controller/authController");
const auth = require("../middlewares/auth");
const blogController = require("../controller/blogController");
const commentController = require("../controller/commentController");
const testController = require("../controller/testController");
const { sendResetEmail } = require("../config/Emailsent");
const User = require("../models/user");
const bcrypt = require("bcrypt");

//test
router.get("/test/health", testController.health);
router.get("/test/email", testController.email);

//user

//register
router.post("/register", authController.register);

//login
router.post("/login", authController.login);

//logout
router.post("/logout", auth, authController.logout);
//refresh
router.get("/refresh", authController.refresh);

//blog
//create
router.post("/blog", auth, blogController.create);

//read all blogs
router.get("/blog/all", auth, blogController.getAll);

// read blogs by id
router.get("/blog/:id", auth, blogController.getById);

// update
router.put("/blog", auth, blogController.update);

// delete
router.delete("/blog/:id", auth, blogController.delete);

// comment
// create comment
router.post("/comment", auth, commentController.create);

// read comment by blog id
router.get("/comment/:id", auth, commentController.getById);

//update
router.put("/comment/:id", auth, commentController.update);

// delete comment
router.delete("/comment/:id", auth, commentController.delete);

router.put("/profile", auth, authController.updateprofile);

router.put("/password", auth, authController.changePassword);

router.post(["/forgot-password", "/api/auth/forgot-password"], async (req, res) => {
  try {
    const email = (req.body.email || "").trim().toLowerCase();

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Please provide your email address.",
      });
    }

    let user;
    try {
      user = await User.findOne({ email });
    } catch (dbError) {
      console.error("Database lookup error for forgot password:", dbError);
      return res.status(503).json({
        success: false,
        message: "The server is temporarily unable to process password reset requests. Please try again later.",
      });
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "No account found with this email address.",
      });
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    user.resetToken = resetToken;
    user.resetTokenExpiry = Date.now() + 3600000;
    try {
      await user.save();
    } catch (saveError) {
      console.error("Reset token save error:", saveError);
      return res.status(503).json({
        success: false,
        message: "The server is temporarily unable to process password reset requests. Please try again later.",
      });
    }

    const resetLink = `${process.env.FRONTEND_URL || "http://localhost:3000"}/reset-password?token=${resetToken}`;
    const emailResult = await sendResetEmail(user.email, resetLink);

    if (emailResult?.success) {
      return res.status(200).json({
        success: true,
        message: "A password reset link has been sent to your email.",
      });
    }

    console.error("Reset email failed:", emailResult?.error || "Unknown error");
    return res.status(500).json({
      success: false,
      message: "We could not send the reset email. Please check the mail configuration and try again.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error. Please try again later.",
    });
  }
});

router.post(["/verify-reset-token", "/api/auth/verify-reset-token"], async (req, res) => {
  try {
    const token = (req.body.token || "").trim();

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "Missing reset token.",
      });
    }

    const user = await User.findOne({
      resetToken: token,
      resetTokenExpiry: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset link.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Token is valid.",
    });
  } catch (error) {
    console.error("Verify token error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error.",
    });
  }
});

router.post(["/reset-password", "/api/auth/reset-password"], async (req, res) => {
  try {
    const token = (req.body.token || "").trim();
    const newPassword = req.body.newPassword || "";
    const confirmPassword = req.body.confirmPassword || "";

    if (!token) {
      return res.status(400).json({
        success: false,
        message: "Missing reset token.",
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match.",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long.",
      });
    }

    const user = await User.findOne({
      resetToken: token,
      resetTokenExpiry: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset link.",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.resetToken = null;
    user.resetTokenExpiry = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Your password has been reset successfully.",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error. Please try again.",
    });
  }
});

module.exports = router;


