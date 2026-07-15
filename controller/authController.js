const Joi = require("joi");
const User = require("../models/user");
const bcrypt = require("bcrypt");
const UserDTO = require("../dto/user");
const fs = require("fs");
const JWTService = require("../services/JWTService");
const RefreshToken = require("../models/token");
const token = require("../models/token");
const { BACKEND_SERVER_PATH } = require("../config/index");

const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*[^a-zA-Z0-9]).{8,25}$/;
const mongodbIdPattern = /^[0-9a-fA-F]{24}$/;

const authController = {
  async register(req, res, next) {
    // 1. validate  user input
    const userRegisterSchema = Joi.object({
      username: Joi.string().min(5).max(30).required(),
      name: Joi.string().max(30).required(),
      author: Joi.string().regex(mongodbIdPattern).required(),
      email: Joi.string().email().required(),
      password: Joi.string().pattern(passwordPattern).required(),
      confirmPassword: Joi.ref("password"),
      photo: Joi.string().required(),
    });

    const { error } = userRegisterSchema.validate(req.body);

    // 2. if error in validation -> return error via middleware
    if (error) {
      return next(error);
    }
    // 3. if email or username is already registerd -> return an error
    const { username, author, name, email, password, photo } = req.body;

    const extension =
      photo.match(/^data:image\/(png|jpg|jpeg);base64,/)?.[1] || "png";

    // read as buffer
    const buffer = Buffer.from(
      photo.replace(/^data:image\/(png|jpg|jpeg);base64,/, ""),
      "base64",
    );

    // allot a random name
    const imagePath = `${Date.now()}-${author}.${extension}`;
    // save locally
    try {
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

    // 4. password hash
    const hashedPassword = await bcrypt.hash(password, 10);

    // 5. store user data in db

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

      // token generation
      accessToken = JWTService.signAccessToken({ _id: user._id }, "30m");

      refreshToken = JWTService.signRefreshToken({ _id: user._id }, "60m");
    } catch (error) {
      return next(error);
    }

    // store refresh token in db
    await JWTService.storeRefreshToken(refreshToken, user._id);

    // send token in cookies
    res.cookie("accessToken", accessToken, {
      maxAge: 1000 * 60 * 60 * 24,
      httpOnly: true,
    });

    res.cookie("refreshToken", refreshToken, {
      maxAge: 1000 * 60 * 60 * 24,
      httpOnly: true,
    });
    // 6. respond send

    const userDto = new UserDTO(user);

    return res.status(201).json({ user: userDto, auth: true });
  },
  async login(req, res, next) {
    // 1. validate  user input
    // 2. if validation error, return error
    // 3. match username and password
    // 4. return response

    //  we expect input data to be in such shape
    const userLoginSchema = Joi.object({
      username: Joi.string().min(5).max(30).required(),
      password: Joi.string().pattern(passwordPattern),
    });

    const { error } = userLoginSchema.validate(req.body);

    if (error) {
      return next(error);
    }

    const { username, password } = req.body;

    // const username = req.body.username
    // const password = req.body.password
    let user;
    try {
      // match username
      user = await User.findOne({ username: username });

      if (!user) {
        const error = {
          status: 401,
          message: "Invalid username",
        };
        return next(error);
      }

      // match password
      // req.body.password -> hash -> match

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

    // update refresh token in database
    try {
      await RefreshToken.updateOne(
        {
          _id: user._id,
        },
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
    // 1.delete refresh token from db
    const { refreshToken } = req.cookies;

    try {
      await RefreshToken.deleteOne({ token: refreshToken });
    } catch (error) {
      return next(error);
    }

    // 2. delete cookies
    res.clearCookie("accesToken");
    res.clearCookie("refreshToken");

    // 3. response
    res.status(200).json({ user: null, auth: false });
  },

  async updateprofile(req, res, next) {
    // validate input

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
      const err = { status: 401, message: "unauthorized" };
      return next(err);
    }

    // check email uniqueness when provided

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
      // if new photo provided as data URL, save it and remove old file
      if (photo && /^data:image\/(png|jpg|jpeg);base64,/.test(photo)) {
        // get existing user to remove old image if any
        const existingUser = req.user;
        const extension =
          photo.match(/^data:image\/(png|jpg|jpeg);base64,/)?.[1] || "png";
        const buffer = Buffer.from(
          photo.replace(/^data:image\/(png|jpg|jpeg);base64,/, ""),
          "base64",
        );
        const imagePath = `${Date.now()}-${id}.${extension}`;
        try {
          fs.writeFileSync(`storage/${imagePath}`, buffer);
        } catch (err) {
          return next(err);
        }
        updates.photoPath = `${BACKEND_SERVER_PATH}/storage/${imagePath}`;
        // try to remove previous local file if it exists and looks like ours
        try {
          if (existingUser && existingUser.photoPath) {
            const parts = existingUser.photoPath.split("/storage/");
            if (parts.length === 2) {
              const oldFile = `storage/${parts[1]}`;
              if (fs.existsSync(oldFile)) {
                try {
                  fs.unlinkSync(oldFile);
                } catch (e) {
                  /* non-fatal */
                }
              }
            }
          }
        } catch (e) {
          // ignore cleanup errors
        }
      }

      const user = await User.findByIdAndUpdate(id, updates, { new: true });
      const userDto = new UserDTO(user);

      return res.status(200).json({ user: userDto, auth: true });
    } catch (err) {
      return next(err);
    }
  },

  async refresh(req, res, next) {
    // 1. get  refreshToken from cookies
    // 2. verify refreshToken
    // 3. generate new tokens
    // 4. update db, return respose

    const originalrefreshToken = req.cookies.refreshToken;
    let id;
    try {
      id = JWTService.verifyRefreshToken(originalrefreshToken)._id;
    } catch (error) {
      error = {
        status: 401,
        messsage: "unauthorized",
      };
      return next(error);
    }

    try {
      const match = RefreshToken.findOne({
        _id: id,
        token: originalrefreshToken,
      });
      if (!match) {
        const error = {
          status: 401,
          message: "unathorized",
        };
        return next(error);
      }
    } catch (error) {
      return next(error);
    }

    try {
      const accessToken = JWTService.signAccessToken({ _id: id }, "24h");
      const refreshToken = JWTService.signRefreshToken({ _id: id }, "24h");
      await RefreshToken.updateOne({ _id: id }, { token: refreshToken });

      res.cookie("accesToken", accessToken, {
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
      return next({ status: 401, message: "unauthorized" });
    }

    try {
      const user = await User.findById(id);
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
