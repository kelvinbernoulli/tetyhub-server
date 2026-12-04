import Order from '#models/order.model.js';
import Vendor from '#models/vendor.model.js';
import { updateVendorSettingsSchema } from '#schemas/vendor.schema.js';
import {
    cancelOrderSchema,
    updateOrderStatusSchema,
} from '#schemas/order.schema.js';
import ERROR_CODES from '#utils/error.codes.js';
import { ROLES } from '#utils/helpers.js';
import { respondWithError, respondWithSuccess } from '#utils/response.js';
import { parseOrderDetailQuery, parseOrderListQuery } from '#utils/order-query.js';
import VendorModel from '#models/vendor.model.js';

export const getVendorOrders = async (req, res) => {
    try {
        const { session } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        if (!req.auth?.vendorId) {
            return respondWithError(res, 403, 'Forbidden', ERROR_CODES.FORBIDDEN);
        }
        const parsed = parseOrderListQuery(req.query, 'vendor');
        if (parsed.error) {
            return respondWithError(res, 400, parsed.error, ERROR_CODES.VALIDATION_ERROR);
        }

        const result = await Order.fetchVendorOrders(req.auth.vendorId, parsed.value);

        return respondWithSuccess(
            res,
            200,
            'Orders fetched successfully',
            res.paginate(result.orders, result.total)
        );
    } catch (error) {
        console.error('Error fetching vendor orders:', error);
        return respondWithError(
            res,
            500,
            'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const getVendorOrderById = async (req, res) => {
    try {
        const { session, params } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        if (!req.auth?.vendorId) {
            return respondWithError(res, 403, 'Forbidden', ERROR_CODES.FORBIDDEN);
        }

        const { orderId } = params;
        if (!/^[1-9]\d*$/.test(String(orderId)) || Number(orderId) > 2147483647) {
            return respondWithError(res, 400, 'Invalid order ID', ERROR_CODES.VALIDATION_ERROR);
        }
        const parsed = parseOrderDetailQuery(req.query);
        if (parsed.error) {
            return respondWithError(res, 400, parsed.error, ERROR_CODES.VALIDATION_ERROR);
        }

        const order = await Order.getOrderById(
            orderId,
            null,
            req.auth.vendorId,
            { include: parsed.value }
        );
        if (!order) {
            return respondWithError(res, 404, 'Order not found', ERROR_CODES.RESOURCE_NOT_FOUND);
        }

        return respondWithSuccess(
            res,
            200,
            'Order fetched successfully',
            order
        );
    } catch (error) {
        console.error('Error fetching vendor orders:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const updateOrderStatus = async (req, res) => {
    try {
        const { session, params, body } = req;
        const user = session?.user;

        const orderID = parseInt(params.orderId);

        const { error, value } = updateOrderStatusSchema.validate(body, {
            abortEarly: false,
            stripUnknown: true,
        });
        if (error) {
            return respondWithError(
                res,
                400,
                error.details[0].message,
                ERROR_CODES.VALIDATION_ERROR
            );
        }

        let vendorId;
        if (user.role === ROLES.VENDOR) {
            vendorId = user.id;
        } else if (user.role === ROLES.VENDOR_ADMIN) {
            vendorId = user.vendor_id;
        }

        if (!vendorId) {
            return respondWithError(
                res,
                403,
                'Forbidden',
                ERROR_CODES.FORBIDDEN
            );
        }

        const result = await Order.updateOrderStatus(
            orderID,
            vendorId,
            user.id,
            value
        );
        if (result?.error) {
            return respondWithError(
                res,
                result.code,
                result.error,
                ERROR_CODES.VALIDATION_ERROR
            );
        }

        // Send status update email to customer
        if (result.order_status_changed) await sendOrderStatusEmail(result);

        return respondWithSuccess(
            res,
            200,
            'Order status updated successfully',
            result
        );
    } catch (error) {
        console.error('Error updating order status:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const cancelOrder = async (req, res) => {
    try {
        const { session, params, body } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        const { orderId } = params;

        const { error } = cancelOrderSchema.validate(body);
        if (error) {
            return respondWithError(
                res,
                400,
                error.details[0].message,
                ERROR_CODES.VALIDATION_ERROR
            );
        }

        const result = await Order.cancelOrder(orderId, user.id, body);
        if (result?.error) {
            return respondWithError(
                res,
                result.code,
                result.error,
                ERROR_CODES.VALIDATION_ERROR
            );
        }

        // Send cancellation email
        await sendOrderCancellationEmail(user, result);

        return respondWithSuccess(
            res,
            200,
            'Order cancelled successfully',
            result
        );
    } catch (error) {
        console.error('Error cancelling order:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const getOrderHistory = async (req, res) => {
    try {
        const { session, params } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        const { orderId } = params;
        if (!req.auth?.vendorId) {
            return respondWithError(res, 403, 'Forbidden', ERROR_CODES.FORBIDDEN);
        }
        const history = await Order.fetchOrderHistory(orderId, null, req.auth.vendorId);

        return respondWithSuccess(
            res,
            200,
            'Order history fetched successfully',
            history
        );
    } catch (error) {
        console.error('Error fetching order history:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const getDashboard = async (req, res) => {
    try {
        const { session, query } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        let vendorId;
        if (user.role === ROLES.VENDOR) {
            vendorId = user.id;
        } else if (user.role === ROLES.VENDOR_ADMIN) {
            vendorId = user.vendor_id;
        }

        if (!vendorId) {
            return respondWithError(
                res,
                403,
                'Forbidden',
                ERROR_CODES.FORBIDDEN
            );
        }

        const { period } = query;
        const dashboard = await VendorModel.getDashboard(
            vendorId,
            period
        );

        return respondWithSuccess(
            res,
            200,
            'Dashboard fetched successfully',
            dashboard
        );
    } catch (error) {
        console.error('Error fetching dashboard:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const getRevenueChart = async (req, res) => {
    try {
        const { session, query } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        let vendorId;
        if (user.role === ROLES.VENDOR) {
            vendorId = user.id;
        } else if (user.role === ROLES.VENDOR_ADMIN) {
            vendorId = user.vendor_id;
        }

        if (!vendorId) {
            return respondWithError(
                res,
                403,
                'Forbidden',
                ERROR_CODES.FORBIDDEN
            );
        }

        const { period } = query;

        if (
            period &&
            !['daily', 'weekly', 'monthly', 'yearly'].includes(period)
        ) {
            return respondWithError(
                res,
                400,
                'Invalid period. Use daily, weekly, monthly or yearly',
                ERROR_CODES.VALIDATION_ERROR
            );
        }

        const chart = await VendorModel.getRevenueChart(
            vendorId,
            period
        );
        return respondWithSuccess(
            res,
            200,
            'Revenue chart fetched successfully',
            chart
        );
    } catch (error) {
        console.error('Error fetching revenue chart:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const getLowStockProducts = async (req, res) => {
    try {
        const { session, query } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        let vendorId;
        if (user.role === ROLES.VENDOR) {
            vendorId = user.id;
        } else if (user.role === ROLES.VENDOR_ADMIN) {
            vendorId = user.vendor_id;
        }

        if (!vendorId) {
            return respondWithError(
                res,
                403,
                'Forbidden',
                ERROR_CODES.FORBIDDEN
            );
        }

        const { limit } = query;
        const products = await VendorModel.getLowStockProducts(
            vendorId,
            parseInt(limit) || 10
        );
        return respondWithSuccess(
            res,
            200,
            'Low stock products fetched successfully',
            products
        );
    } catch (error) {
        console.error('Error fetching low stock products:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const getCustomerOrders = async (req, res) => {
    try {
        const { session, query, pagination } = req;
        const user = session?.user;

        if (!user) {
            return respondWithError(
                res,
                401,
                'Unauthorized',
                ERROR_CODES.UNAUTHORIZED
            );
        }

        let vendorId;
        if (user.role === ROLES.VENDOR) {
            vendorId = user.id;
        } else if (user.role === ROLES.VENDOR_ADMIN) {
            vendorId = user.vendor_id;
        } else if (user.role === ROLES.CUSTOMER) {
            vendorId = user.vendor_id;
        }

        const parsed = parseOrderListQuery(query, 'vendor');
        if (parsed.error) {
            return respondWithError(res, 400, parsed.error, ERROR_CODES.VALIDATION_ERROR);
        }

        const result = await Order.fetchCustomerOrders(
            user.id,
            vendorId,
            parsed.value
        );

        return respondWithSuccess(
            res,
            200,
            'Orders fetched successfully',
            res.paginate(result.orders, result.total)
        );
    } catch (error) {
        console.error('Error fetching customer orders:', error);
        return respondWithError(
            res,
            500,
            error.message || 'Internal Server Error',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
};

export const updateVendorSettings = async (req, res) => {
    try {
        if (!req.auth?.userId) {
            return respondWithError(res, 401, 'Unauthorized', ERROR_CODES.UNAUTHORIZED);
        }
        const vendorId = req.auth.vendorId;
        if (!Number.isInteger(vendorId) || vendorId <= 0) {
            return respondWithError(res, 403, 'Forbidden', ERROR_CODES.FORBIDDEN);
        }

        const { error, value } = updateVendorSettingsSchema.validate(req.body, {
            abortEarly: false,
        });
        if (error) {
            return respondWithError(res, 400, error.details[0].message, ERROR_CODES.VALIDATION_ERROR);
        }

        const settings = await Vendor.updateVendorSettings(vendorId, value);
        if (!settings) {
            return respondWithError(res, 404, 'Vendor not found', ERROR_CODES.RESOURCE_NOT_FOUND);
        }
        return respondWithSuccess(res, 200, 'Vendor settings updated successfully', settings);
    } catch (error) {
        if (error.code === '23505') {
            return respondWithError(res, 409, 'Storefront settings conflict with an existing store', ERROR_CODES.RESOURCE_CONFLICT);
        }
        console.error('Error updating vendor settings:', error);
        return respondWithError(res, 500, 'Internal Server Error', ERROR_CODES.INTERNAL_SERVER_ERROR);
    }
};

export const validateVendorPickupAddress = async (req, res) => {
    try {
        if (!req.auth?.userId) {
            return respondWithError(res, 401, 'Unauthorized', ERROR_CODES.UNAUTHORIZED);
        }
        const vendorId = req.auth.vendorId;

        if (!Number.isInteger(vendorId) || vendorId <= 0) {
            return respondWithError(res, 403, 'Forbidden', ERROR_CODES.FORBIDDEN);
        }

        const vendorData = await Vendor.getVendorById(vendorId);
        if (!vendorData) {
            return respondWithError(res, 404, 'Vendor not found', ERROR_CODES.RESOURCE_NOT_FOUND);
        }

        const isValid = await Vendor.validatePickupAddress(vendorId);
        if (!isValid) {
            return respondWithError(res, 400, 'Pickup address is invalid', ERROR_CODES.VALIDATION_ERROR);
        }

        return respondWithSuccess(res, 200, 'Pickup address validated successfully', { isValid });
    } catch (error) {
        console.error('Error validating vendor pickup address:', error);
        return respondWithError(res, 500, 'Internal Server Error', ERROR_CODES.INTERNAL_SERVER_ERROR);
    }
};
