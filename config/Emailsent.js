const transporter = require("./nodemailer");

const sendResetEmail = async (to, resetLink) => {
  try {
    const fromEmail = process.env.SENDER_EMAIL || process.env.SMTP_USER || "no-reply@coinbounce.com";
    const mailOptions = {
      from: `"CoinBounce" <${fromEmail}>`,
      to,
      subject: "Reset your CoinBounce password",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 16px; background: #ffffff;">
          <h2 style="color: #111827; margin-bottom: 8px;">Password reset request</h2>
          <p style="color: #4b5563; line-height: 1.6;">We received a request to reset your password. Click the button below to create a new one.</p>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${resetLink}" style="background: #4f46e5; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 999px; display: inline-block; font-weight: 700;">
              Reset password
            </a>
          </div>
          <p style="color: #6b7280; font-size: 14px;">This link will expire in 1 hour. If you did not request this, you can safely ignore this message.</p>
          <hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
          <p style="color: #9ca3af; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} CoinBounce. All rights reserved.</p>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);
    return { success: true };
  } catch (error) {
    console.error("Email send error:", error);
    return { success: false, error: error.message };
  }
};

module.exports = { sendResetEmail };
