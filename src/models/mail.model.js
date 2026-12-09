import transporter from "#services/mail_transporter.js";
import { emailVerification } from "#templates/account.activation.js";
import { adminRegistration } from "#templates/admin.registration.js";
import { orderConfirmation } from "#templates/order.confirmation.js";
import { resetPassword } from "#templates/reset.password.js";
import { subscriptionRenewal } from "#templates/subscription.renewal.js";
import { config } from "dotenv";
config();

export const sendLoginOTP = async (user, code) => {
    try {
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: 'Your TetyHub login code',
            text: `Your login code is ${code}. It expires in ${process.env.OTP_EXPIRATION || 600} seconds.`,
        });
        return true;
    } catch (error) {
        console.error('Error sending login OTP email:', error.message);
        return false;
    }
};
export const sendEmailVerificationLink = async (user, verificationLink) => {
    let mailOptions = {
        from: process.env.EMAIL_USER,
        to: user.email,
        subject: 'Email Verification',
        html: emailVerification(user, verificationLink)
    };

    try {
        await transporter.sendMail(mailOptions);
        return true;
    } catch (error) {
        console.error('Error sending verification email:', error);
        return false
    }
};

export const sendPasswordResetLink = async (user, resetLink) => {
    let mailOptions = {
        from: process.env.EMAIL_USER,
        to: user.email,
        subject: 'Password Reset',
        html: resetPassword(user, resetLink)
    };

    try {
        await transporter.sendMail(mailOptions);
        return true;
    } catch (error) {
        console.error('Error sending password reset email:', error);
        return false
    }
};

export const sendAdminRegistrationEmail = async (user, data) => {
    let mailOptions = {
        from: process.env.EMAIL_USER,
        to: user.email,
        subject: 'Admin Registration',
        html: adminRegistration(user, data)
    };

    try {
        await transporter.sendMail(mailOptions);
        return true;
    } catch (error) {
        console.error('Error sending admin reg email:', error);
        return false
    }
};

export const sendOrderConfirmationEmail = async (user, order) => {
    let mailOptions = {
        from: process.env.EMAIL_USER,
        to: user.email,
        subject: 'Order Confirmation',
        html: orderConfirmation(user, order)
    };

    try {
        await transporter.sendMail(mailOptions);
        return true;
    } catch (error) {
        console.error('Error sending order email:', error);
        return false
    }
};

export const sendOrderStatusEmail = async (user, order, vendor) => {
    let mailOptions = {
        from: process.env.EMAIL_USER,
        to: user.email,
        subject: 'Order Status Update',
        html: orderConfirmation(user, order, vendor)
    };

    try {
        await transporter.sendMail(mailOptions);
        return true;
    } catch (error) {
        console.error('Error sending order email:', error);
        return false
    }
};

export const sendShipmentStatusEmail = async (
    user,
    orderNumber,
    shipment,
    description = null
) => {
    const status = String(shipment.status ?? 'updated').replaceAll('_', ' ');
    const details = [
        `Hello${user.firstname ? ` ${user.firstname}` : ''},`,
        '',
        `There is a shipping update for order ${orderNumber}.`,
        `Status: ${status}.`,
        description ? `Update: ${description}` : null,
        shipment.carrier ? `Carrier: ${shipment.carrier}` : null,
        shipment.tracking_number
            ? `Tracking number: ${shipment.tracking_number}`
            : null,
        shipment.tracking_url ? `Track shipment: ${shipment.tracking_url}` : null,
        shipment.estimated_delivery
            ? `Estimated delivery: ${new Date(shipment.estimated_delivery).toLocaleDateString('en-NG')}`
            : null,
    ].filter(Boolean);

    try {
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: `Shipping update for order ${orderNumber}`,
            text: details.join('\n'),
        });
        return true;
    } catch (error) {
        console.error('Shipment status email failed:', error.message);
        return false;
    }
};

export const sendKYCSubmissionEmail = async (user, type) => {
    try {
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: 'KYC submission received',
            text: 'We received your ' + type.toLowerCase() + ' verification submission. We will notify you when it has been reviewed.',
        });
        return true;
    } catch (error) {
        console.error('KYC submission email failed', { errorCode: error?.code ?? null });
        return false;
    }
};
export const sendSubscriptionRenewalEmail = async (user, subscription) => {
    try {
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: subscription.pendingPlan
                ? 'Your TetyHub plan change needs checkout'
                : 'Your TetyHub subscription renews soon',
            html: subscriptionRenewal({
                firstname: user.firstname,
                currentPeriodEnd: subscription.currentPeriodEnd,
                pendingPlan: subscription.pendingPlan,
            }),
        });
        return true;
    } catch (error) {
        console.error('Subscription renewal email failed:', error.message);
        return false;
    }
};

const sendBookReviewEmail = async (recipients, subject, text) => {
    const validRecipients = (recipients ?? []).filter((recipient) => recipient?.email);
    if (!validRecipients.length) return true;

    const results = await Promise.allSettled(validRecipients.map((recipient) =>
        transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: recipient.email,
            subject,
            text,
        })
    ));
    const failures = results.filter((result) => result.status === 'rejected');
    if (failures.length) {
        console.error('Book review email delivery failed', {
            failed: failures.length,
            total: validRecipients.length,
            errorCode: failures[0].reason?.code ?? null,
        });
    }
    return failures.length === 0;
};

export const sendBookReviewSubmissionEmail = async (recipients, book) =>
    sendBookReviewEmail(
        recipients,
        'A digital book is awaiting review',
        `A digital book has been submitted for review.\n\nBook: ${book.name}\nBook ID: ${book.id}\n\nSign in to the TetyHub admin dashboard and open the Books review queue. The PDF is available there for preview.`
    );

export const sendBookReviewDecisionEmail = async (recipients, book) => {
    const approved = book.book_review_status === 'approved';
    const details = [
        `Hello${book.firstname ? ` ${book.firstname}` : ''},`,
        '',
        `Your digital book "${book.name}" was ${approved ? 'approved' : 'not approved'}.`,
        approved
            ? 'You can activate the book from your vendor product dashboard.'
            : `Reviewer feedback: ${book.book_review_note}`,
        '',
        'Sign in to your TetyHub vendor dashboard to view the book.',
    ];
    return sendBookReviewEmail(
        recipients,
        approved ? 'Your digital book was approved' : 'Your digital book needs changes',
        details.join('\n')
    );
};
