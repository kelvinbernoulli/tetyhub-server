import Product, { productError } from '#models/products.model.js';
import { bookReviewDecisionSchema } from '#schemas/products.schema.js';
import ERROR_CODES from '#utils/error.codes.js';
import { respondWithError, respondWithSuccess } from '#utils/response.js';

const id = (value) => {
    const number = Number(value);
    if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(number) || number < 1 || number > 2147483647)
        throw productError('Invalid book ID', 400);
    return number;
};

const fail = (res, error) => {
    const status = error.status ?? 500;
    if (status >= 500) console.error('Book review request failed:', error);
    return respondWithError(
        res,
        status,
        status >= 500 ? 'Book review service is temporarily unavailable' : error.message,
        status === 403 ? ERROR_CODES.FORBIDDEN :
            status === 404 ? ERROR_CODES.RESOURCE_NOT_FOUND :
                status === 409 ? ERROR_CODES.RESOURCE_CONFLICT :
                    status < 500 ? ERROR_CODES.VALIDATION_ERROR : ERROR_CODES.INTERNAL_SERVER_ERROR
    );
};

export const queue = async (req, res) => {
    try {
        const { limit = 20, offset = 0 } = req.pagination ?? {};
        const result = await Product.listBooksForReview({ limit, offset });
        return respondWithSuccess(res, 200, 'Books awaiting review fetched successfully', result);
    } catch (error) {
        return fail(res, error);
    }
};

export const view = async (req, res) => {
    try {
        const book = await Product.getBookForReview(id(req.params.bookId));
        if (!book)
            return respondWithError(res, 404, 'Pending book not found', ERROR_CODES.RESOURCE_NOT_FOUND);
        return respondWithSuccess(res, 200, 'Book fetched for review', book);
    } catch (error) {
        return fail(res, error);
    }
};

export const previewFile = async (req, res) => {
    try {
        const file = await Product.getBookFileForReview(id(req.params.bookId));
        const safeName = String(file.file_name).replace(/[\r\n"\\]/g, '_');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Length', String(file.file_size_bytes));
        res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        file.body.on('error', (error) => {
            console.error('Book review preview stream failed:', error);
            if (!res.headersSent) res.status(502);
            res.end();
        });
        file.body.pipe(res);
    } catch (error) {
        return fail(res, error);
    }
};

export const decide = async (req, res) => {
    try {
        const { error, value } = bookReviewDecisionSchema.validate(req.body, {
            abortEarly: false,
        });
        if (error) throw productError(error.details[0].message, 400);
        const result = await Product.moderateBookReview(
            id(req.params.bookId),
            req.auth.userId,
            value
        );
        return respondWithSuccess(res, 200, 'Book review decision saved', result);
    } catch (error) {
        return fail(res, error);
    }
};
