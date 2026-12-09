import transporter from '#services/mail_transporter.js';

export async function sendEmail(email, subject, html) {
    return transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: email,
        subject,
        html,
    });
}

export default { sendEmail };
