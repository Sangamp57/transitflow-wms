"use strict";

const nodemailer = require("nodemailer");
const config = require("./config");

let transporter = null;

function enabled() {
  return Boolean(config.smtp.host);
}

function getTransporter() {
  if (!enabled()) return null;
  if (!transporter) {
    const options = {
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure
    };
    if (config.smtp.user) {
      options.auth = { user: config.smtp.user, pass: config.smtp.password };
    }
    transporter = nodemailer.createTransport(options);
  }
  return transporter;
}

async function sendApprovalEmail(user) {
  if (!enabled()) return false;
  try {
    await getTransporter().sendMail({
      from: config.smtp.from,
      to: user.email,
      subject: "Your Waypoint account has been approved",
      text: [
        `Hello ${user.name},`,
        "",
        "Your Waypoint WMS account has been approved by an administrator.",
        `Role: ${user.role}`,
        "",
        "You can now sign in at the Waypoint workspace with the email and password you registered.",
        "",
        "Waypoint WMS"
      ].join("\n")
    });
    return true;
  } catch (error) {
    console.error("[mail] approval email failed:", error.message);
    return false;
  }
}

module.exports = { enabled, sendApprovalEmail };
