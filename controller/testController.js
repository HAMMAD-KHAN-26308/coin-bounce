const transporter = require("../config/nodemailer"); // FIXED: Direct import

const testController = {
  async health(req, res, next) {
    return res.status(201).json({ message: "System is working" });
  },

  async email(req, res, next) {
    // Sending welcome email - add try-catch so registration doesn't fail if email fails
    const senderEmail = process.env.SENDER_EMAIL
    const receiverEmail = process.env.SENDER_EMAIL
    try {
      const mailOptions = {
        from: senderEmail,
        to: receiverEmail,
        subject: "Email Test",
        text: `Test email: ${receiverEmail}`,
      };
      await transporter.sendMail(mailOptions);
    } catch (err) {
      console.error("Email sending failed:", err);
      next(err)
    }
    return res.status(201).json({ message: "Email sent successfully to " + receiverEmail });
  },
};

module.exports = testController;
