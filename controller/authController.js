const Joi = require("joi");
const User = require("../models/user");
const bcrypt = require("bcrypt");
const UserDTO = require("../dto/user");
const fs = require("fs");
const JWTService = require("../services/JWTService");
const RefreshToken = require("../models/token");
const { BACKEND_SERVER_PATH } = require("../config/index");
const transporter = require("../config/nodemailer"); // FIXED: Direct import

const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*[^a-zA-Z0-9]).{8,25}$/;
const mongodbIdPattern = /^[0-9a-fA-F]{24}$/;

const authController = {
  async register(req, res, next) {
    // 1. validate user input
    const userRegisterSchema = Joi.object({
      username: Joi.string().min(5).max(30).required(),
      name: Joi.string().max(30).required(),
      email: Joi.string().email().required(),
      password: Joi.string().pattern(passwordPattern).required(),
      confirmPassword: Joi.ref("password"),
      photo: Joi.string().required(),
    });

    const { error } = userRegisterSchema.validate(req.body);

    if (error) {
      return next(error);
    }

    const { username, name, email, password, photo } = req.body;

    const extension =
      photo.match(/^data:image\/(png|jpg|jpeg);base64,/)?.[1] || "png";

    const buffer = Buffer.from(
      photo.replace(/^data:image\/(png|jpg|jpeg);base64,/, ""),
      "base64",
    );

    const imagePath = `${Date.now()}-${username}.${extension}`;

    try {
      // Ensure storage directory exists
      if (!fs.existsSync("storage")) {
        fs.mkdirSync("storage", { recursive: true });
      }
      fs.writeFileSync(`storage/${imagePath}`, buffer);
    } catch (error) {
      return next(error);
    }

    try {
      const emailInUse = await User.exists({ email });
      const usernameInUse = await User.exists({ username });

      if (emailInUse) {
        const error = {
          status: 409,
          message: "Email already registered, use another email",
        };
        return next(error);
      }

      if (usernameInUse) {
        const error = {
          status: 409,
          message: "Username not available, choose another username!",
        };
        return next(error);
      }
    } catch (error) {
      return next(error);
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    let accessToken;
    let refreshToken;
    let user;

    try {
      const userToRegister = new User({
        username,
        email,
        name,
        password: hashedPassword,
        photoPath: `${BACKEND_SERVER_PATH}/storage/${imagePath}`,
      });

      user = await userToRegister.save();

      accessToken = JWTService.signAccessToken({ _id: user._id }, "30m");
      refreshToken = JWTService.signRefreshToken({ _id: user._id }, "60m");
    } catch (error) {
      return next(error);
    }

    await JWTService.storeRefreshToken(refreshToken, user._id);

    res.cookie("accessToken", accessToken, {
      maxAge: 1000 * 60 * 60 * 24,
      httpOnly: true,
    });

    res.cookie("refreshToken", refreshToken, {
      maxAge: 1000 * 60 * 60 * 24,
      httpOnly: true,
    });

    const userDto = new UserDTO(user);

    // Sending welcome email - add try-catch so registration doesn't fail if email fails
    const senderEmail = process.env.SENDER_EMAIL;
    const receiverEmail = email;
    try {
      const mailOptions = {
        from: `"CoinBounce" <${senderEmail}>`,
        to: receiverEmail,
        subject: "Welcome to CoinBouncee!",
        html: `
          <div style="font-family:Arial, sans-serif; color:#333;">
            <div style="max-width:600px; margin:0 auto; padding:24px; border:1px solid #e5e7eb; border-radius:16px; background:#ffffff;">
              <div style="text-align:center; margin-bottom:24px;">
                <h1 style="margin:0; font-size:28px; color:#111827;">Welcome to CoinBounce</h1>
                <p style="margin:8px 0 0; color:#6b7280; font-size:16px;">Your crypto blog journey starts now.</p>
              </div>
              <div style="line-height:1.6; font-size:16px; color:#374151;">
                <p>Hi ${name},</p>
                <p>Thank you for joining CoinBounce! Your account has been successfully created with the following email:</p>
                <p style="background:#f3f4f6; padding:16px; border-radius:12px; margin:16px 0; color:#111827; font-weight:600;">${receiverEmail}</p>
                <p>Now you can log in, share your blockchain insights, and connect with the crypto community.</p>
                <p style="margin-bottom:0;">Happy blogging,<br />The CoinBounce Team</p>
              </div>
              <div style="text-align:center; margin-top:24px;">
                <a href="http://localhost:3000" style="display:inline-block; padding:12px 24px; background:#4f46e5; color:#ffffff; border-radius:9999px; text-decoration:none;">Visit CoinBounce</a>
              </div>
            </div>
          </div>
        `,
      };
      await transporter.sendMail(mailOptions);
    } catch (err) {
      console.error("Email sending failed:", err);
    }

    return res.status(201).json({ user: userDto, auth: true });
  },

  async login(req, res, next) {
    const userLoginSchema = Joi.object({
      username: Joi.string().min(5).max(30).required(),
      password: Joi.string().pattern(passwordPattern).required(), // Added required()
    });

    const { error } = userLoginSchema.validate(req.body);

    if (error) {
      return next(error);
    }

    const { username, password } = req.body;

    let user;
    try {
      user = await User.findOne({ username: username });

      if (!user) {
        const error = {
          status: 401,
          message: "Invalid username",
        };
        return next(error);
      }

      const match = await bcrypt.compare(password, user.password);

      if (!match) {
        const error = {
          status: 401,
          message: "Invalid Password",
        };
        return next(error);
      }
    } catch (error) {
      return next(error);
    }

    const accessToken = JWTService.signAccessToken({ _id: user._id }, "30m");
    const refreshToken = JWTService.signRefreshToken({ _id: user._id }, "60m");

    try {
      await RefreshToken.updateOne(
        { _id: user._id },
        { token: refreshToken },
        { upsert: true },
      );
    } catch (error) {
      return next(error);
    }

    res.cookie("accessToken", accessToken, {
      maxAge: 1000 * 60 * 60 * 24,
      httpOnly: true,
    });

    res.cookie("refreshToken", refreshToken, {
      maxAge: 1000 * 60 * 60 * 24,
      httpOnly: true,
    });

    const userDto = new UserDTO(user);

    return res.status(200).json({ user: userDto, auth: true });
  },

  async logout(req, res, next) {
    const { refreshToken } = req.cookies;

    if (refreshToken) {
      try {
        await RefreshToken.deleteOne({ token: refreshToken });
      } catch (error) {
        return next(error);
      }
    }

    // FIXED: "accesToken" -> "accessToken"
    res.clearCookie("accessToken");
    res.clearCookie("refreshToken");

    res.status(200).json({ user: null, auth: false });
  },

  async updateprofile(req, res, next) {
    const updateSchema = Joi.object({
      name: Joi.string().max(30).optional(),
      email: Joi.string().email().optional(),
      photo: Joi.string()
        .regex(/^data:image\/(png|jpg|jpeg);base64,/)
        .optional(),
    });

    const { error } = updateSchema.validate(req.body);
    if (error) {
      return next(error);
    }

    const { name, email, photo } = req.body;
    const id = req.user && req.user._id;

    if (!id) {
      const err = { status: 401, message: "Unauthorized" };
      return next(err);
    }

    if (email) {
      try {
        const emailInUse = await User.exists({ email, _id: { $ne: id } });
        if (emailInUse) {
          const err = {
            status: 409,
            message: "Email already registered, use another email",
          };
          return next(err);
        }
      } catch (err) {
        return next(err);
      }
    }

    const updates = {};
    if (name) updates.name = name;
    if (email) updates.email = email;

    try {
      if (photo && /^data:image\/(png|jpg|jpeg);base64,/.test(photo)) {
        const existingUser = req.user;
        const extension =
          photo.match(/^data:image\/(png|jpg|jpeg);base64,/)?.[1] || "png";
        const buffer = Buffer.from(
          photo.replace(/^data:image\/(png|jpg|jpeg);base64,/, ""),
          "base64",
        );
        const imagePath = `${Date.now()}-${id}.${extension}`;

        if (!fs.existsSync("storage")) {
          fs.mkdirSync("storage", { recursive: true });
        }

        try {
          fs.writeFileSync(`storage/${imagePath}`, buffer);
        } catch (err) {
          return next(err);
        }

        updates.photoPath = `${BACKEND_SERVER_PATH}/storage/${imagePath}`;

        try {
          if (existingUser && existingUser.photoPath) {
            const parts = existingUser.photoPath.split("/storage/");
            if (parts.length === 2) {
              const oldFile = `storage/${parts[1]}`;
              if (fs.existsSync(oldFile)) {
                fs.unlinkSync(oldFile);
              }
            }
          }
        } catch (e) {
          // Ignore cleanup errors
        }
      }

      const user = await User.findByIdAndUpdate(id, updates, {
        new: true,
        runValidators: true,
      });

      if (!user) {
        return next({ status: 404, message: "User not found" });
      }

      const userDto = new UserDTO(user);
      return res.status(200).json({ user: userDto, auth: true });
    } catch (err) {
      return next(err);
    }
  },

  async refresh(req, res, next) {
    const originalrefreshToken = req.cookies.refreshToken;

    if (!originalrefreshToken) {
      return next({ status: 401, message: "No refresh token provided" });
    }

    let id;
    try {
      const decoded = JWTService.verifyRefreshToken(originalrefreshToken);
      id = decoded._id;
    } catch (error) {
      return next({ status: 401, message: "Invalid refresh token" });
    }

    try {
      // FIXED: Added await here
      const match = await RefreshToken.findOne({
        _id: id,
        token: originalrefreshToken,
      });

      if (!match) {
        return next({ status: 401, message: "Unauthorized" });
      }
    } catch (error) {
      return next(error);
    }

    try {
      const accessToken = JWTService.signAccessToken({ _id: id }, "24h");
      const refreshToken = JWTService.signRefreshToken({ _id: id }, "24h");
      await RefreshToken.updateOne({ _id: id }, { token: refreshToken });

      // FIXED: "accesToken" -> "accessToken"
      res.cookie("accessToken", accessToken, {
        maxAge: 1000 * 60 * 60 * 24,
        httpOnly: true,
      });

      res.cookie("refreshToken", refreshToken, {
        maxAge: 1000 * 60 * 60 * 24,
        httpOnly: true,
      });
    } catch (error) {
      return next(error);
    }

    const user = await User.findOne({ _id: id });

    if (!user) {
      return next({ status: 404, message: "User not found" });
    }

    const userDto = new UserDTO(user);
    return res.status(200).json({ user: userDto, auth: true });
  },

  async changePassword(req, res, next) {
    const changePasswordSchema = Joi.object({
      oldPassword: Joi.string().pattern(passwordPattern).required(),
      newPassword: Joi.string().pattern(passwordPattern).required(),
    });

    const { error } = changePasswordSchema.validate(req.body);
    if (error) return next(error);

    const { oldPassword, newPassword } = req.body;
    const id = req.user && req.user._id;

    if (!id) {
      return next({ status: 401, message: "Unauthorized" });
    }

    try {
      const user = await User.findById(id);

      if (!user) {
        return next({ status: 404, message: "User not found" });
      }

      const match = await bcrypt.compare(oldPassword, user.password);

      if (!match) {
        return next({ status: 401, message: "Current password is incorrect" });
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);
      user.password = hashedPassword;
      await user.save();

      return res.status(200).json({ message: "Password changed successfully" });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = authController;
