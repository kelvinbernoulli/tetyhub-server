import * as ReviewController from '#controllers/review.controller.js';
import * as BookingController from '#controllers/booking.controller.js';
import { requireCsrfProtection } from '#middlewares/auth.middleware.js';
import rateLimit from 'express-rate-limit';
import * as SupportTicketController from '#controllers/support.ticket.controller.js';
import * as SettingsController from '#controllers/settings.controller.js';
import * as ProductController from '#controllers/product.controller.js';
import * as CartController from '#controllers/cart.controller.js';
import * as ShippingRatesController from '#controllers/shipping-rates.controller.js';
import * as OrderController from '#controllers/order.controller.js';
import * as ShipmentController from '#controllers/shipment.controller.js';
import * as ReturnController from '#controllers/return.controller.js';
import * as WishlistController from '#controllers/wishlist.controller.js';
import * as ServiceBookmarkController from '#controllers/service-bookmark.controller.js';
import * as UsersController from '#controllers/users.controller.js';
import * as CountriesController from '#controllers/countries.controller.js';
import * as CategoriesController from '#controllers/categories.controller.js';
import * as SubcategoriesController from '#controllers/subcategories.controller.js';
import * as ChildcategoriesController from '#controllers/childcategories.controller.js';
import * as TransactionHistoryController from '#controllers/transaction.history.controller.js';
import * as NotificationController from '#controllers/notification.controller.js';
import * as CouponsController from '#controllers/coupon.controller.js';
import * as CurrencyController from '#controllers/currency.controller.js';
import pagination from '#middlewares/pagination.middleware.js';
import { Router } from 'express';
import { authenticated, isCustomer } from '#middlewares/auth.middleware.js';
import * as PaymentController from '#controllers/payment.controller.js';
import * as ServicesController from '#controllers/services.controller.js';
import * as PromotionController from '#controllers/promotion.controller.js';
import * as ActivityController from '#controllers/activity.controller.js';
const router = Router();

router.get('/activity-logs', authenticated, pagination, ActivityController.fetchUserLogs);
router.get('/activity-logs/:id', authenticated, ActivityController.fetchUserLogDetails);


const checkoutLimit = rateLimit({
    windowMs: 60000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => String(req.session.user.id),
    message: {
        success: false,
        message: 'Too many checkout attempts; retry shortly',
    },
});

const paymentLimit = rateLimit({
    windowMs: 60000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => String(req.session.user.id),
    message: {
        success: false,
        message: 'Too many payment requests; retry shortly',
    },
});

//support tickets
router.post('/support-tickets/create', authenticated, requireCsrfProtection, SupportTicketController.createSupportTicket);
router.get('/support-tickets', authenticated, pagination, SupportTicketController.fetchSupportTickets);
router.get('/support-tickets/:ticketId', authenticated, SupportTicketController.getSupportTicket);
router.get('/support-tickets/:ticketId/messages', authenticated, SupportTicketController.fetchTicketMessages);
router.patch('/support-tickets/:ticketId/reply', authenticated, requireCsrfProtection, SupportTicketController.replyToSupportTicket);
router.patch('/support-tickets/:ticketId', authenticated, requireCsrfProtection, SupportTicketController.updateSupportTicket);

//settings
router.get('/settings', pagination, SettingsController.fetchGeneralSettings);

//countries
router.get('/countries', CountriesController.fetchCountries);

//categories
router.get('/categories', pagination, CategoriesController.fetchCategories);

//subcategories
router.get(
    '/subcategories',
    pagination,
    SubcategoriesController.fetchSubcategories
);

//childcategories
router.get(
    '/childcategories',
    pagination,
    ChildcategoriesController.fetchChildcategories
);

//coupons
router.get('/coupons', pagination, CouponsController.fetchCoupons);

//currencies
router.get('/currencies', pagination, CurrencyController.fetchCurrencies);

//products
router.get('/products', pagination, ProductController.fetchProducts);
router.get('/product/:productId', ProductController.fetchProductById);
router.get('/products/search', pagination, ProductController.searchProducts);
router.get('/products/filters', ProductController.getFilters);
router.get(
    '/products/related/:productId',
    pagination,
    ProductController.getRelatedProducts
);
router.get(
    '/products/featured',
    pagination,
    ProductController.getFeaturedProducts
);
router.get('/promotions/quote', PromotionController.estimatePromotionPrice);
router.get(
    '/promotions/landing-page',
    pagination,
    PromotionController.fetchLandingPagePromotions
);

//cart
router.post(
    '/cart/items/add',
    authenticated,
    isCustomer,
    CartController.addToCart
);
router.get(
    '/cart/items',
    pagination,
    authenticated,
    isCustomer,
    CartController.cartItems
);
router.patch(
    '/cart/items/update',
    authenticated,
    isCustomer,
    CartController.upsertCart
);
router.delete(
    '/cart/items/remove/:itemId',
    authenticated,
    isCustomer,
    CartController.removeFromCart
);

//checkout
router.get(
    '/cart/shipping-categories',
    authenticated,
    isCustomer,
    ShippingRatesController.getShipbubblePackageCategories
);
router.post(
    '/cart/shipping-rates',
    authenticated,
    isCustomer,
    checkoutLimit,
    ShippingRatesController.getCartShippingRates
);
router.post(
    '/cart/shipping-rates/:vendorId',
    authenticated,
    isCustomer,
    checkoutLimit,
    ShippingRatesController.getVendorShippingRates
);
router.get(
    '/cart/preview-checkout',
    authenticated,
    isCustomer,
    CartController.previewCheckout
);
router.post(
    '/cart/validate-coupon',
    authenticated,
    isCustomer,
    CartController.validateCoupon
);
router.post(
    '/cart/checkout',
    authenticated,
    isCustomer,
    checkoutLimit,
    CartController.processCheckout
);

//wishlist
router.post(
    '/wishlist/items/add/:product_id',
    authenticated,
    isCustomer,
    WishlistController.addToWishList
);
router.get(
    '/wishlist/items',
    pagination,
    authenticated,
    isCustomer,
    WishlistController.wishListItems
);
router.delete(
    '/wishlist/items/:item_id/remove',
    authenticated,
    isCustomer,
    WishlistController.removeFromWishList
);
router.post(
    '/wishlist/items/:item_id/move-to-cart',
    authenticated,
    isCustomer,
    WishlistController.moveToCart
);

router.get(
    '/service-bookmarks',
    authenticated,
    isCustomer,
    pagination,
    ServiceBookmarkController.getServiceBookmarks
);
router.post(
    '/services/:serviceId/bookmark',
    authenticated,
    isCustomer,
    requireCsrfProtection,
    ServiceBookmarkController.addServiceBookmark
);
router.delete(
    '/services/bookmarks/:serviceId/remove',
    authenticated,
    isCustomer,
    requireCsrfProtection,
    ServiceBookmarkController.removeServiceBookmark
);

router.get('/services', pagination, ServicesController.fetchPublicServices);
router.get('/service/view/:id', ServicesController.viewPublicService);

// Service bookings are independent of product orders.
router.get('/services/:serviceId/availability', BookingController.availability);
router.post('/service/book', authenticated, isCustomer, requireCsrfProtection, checkoutLimit, BookingController.create);
router.get('/bookings', authenticated, isCustomer, BookingController.list);
router.get('/bookings/:bookingId', authenticated, isCustomer, BookingController.view);
router.patch('/bookings/:bookingId/cancel', authenticated, isCustomer, requireCsrfProtection, BookingController.cancel);
router.patch('/bookings/:bookingId/reschedule', authenticated, isCustomer, requireCsrfProtection, BookingController.respondToReschedule);
router.post('/bookings/:bookingId/offer-response', authenticated, isCustomer, requireCsrfProtection, BookingController.customerOfferResponse);

//orders
router.post(
    '/orders/place',
    authenticated,
    isCustomer,
    checkoutLimit,
    CartController.processCheckout
);
router.get(
    '/orders',
    pagination,
    authenticated,
    isCustomer,
    OrderController.getCustomerOrders
);
router.get(
    '/orders/view/:orderId',
    authenticated,
    isCustomer,
    OrderController.getCustomerOrderById
);
router.get(
    '/orders/:orderId',
    authenticated,
    isCustomer,
    OrderController.getCustomerOrderById
);
router.get(
    '/orders/:orderId/history',
    authenticated,
    isCustomer,
    OrderController.getOrderHistory
);
router.post(
    '/orders/:orderId/vendors/:vendorId/confirm-delivery',
    authenticated,
    isCustomer,
    requireCsrfProtection,
    OrderController.confirmVendorDelivery
);
router.patch(
    '/orders/cancel/:orderId',
    authenticated,
    isCustomer,
    OrderController.cancelOrder
);

//shipments
router.get('/orders/:orderId/shipments', authenticated, isCustomer, ShipmentController.getShipmentsByOrderId);
router.get('/shipments/:shipmentId', authenticated, isCustomer, ShipmentController.getShipmentById);
router.get(
    '/orders/:orderId/shipment',
    authenticated,
    isCustomer,
    ShipmentController.getShipmentByOrderId
);
router.get(
    '/shipments/:shipmentId/tracking',
    authenticated,
    isCustomer,
    ShipmentController.getTrackingHistory
);

//returns
router.post(
    '/orders/:orderId/return',
    isCustomer,
    ReturnController.createReturnRequest
);
router.get(
    '/orders/:orderId/returns',
    isCustomer,
    ReturnController.getReturnsByOrderId
);
router.get(
    '/returns',
    pagination,
    isCustomer,
    ReturnController.getCustomerReturns
);
router.get('/returns/:returnId', isCustomer, ReturnController.getReturnById);

//notifications
router.get('/notifications', authenticated, pagination, NotificationController.getUserNotifications);
router.get('/notifications/unread-count', authenticated, NotificationController.getUnreadCount);
router.get('/notifications/:notificationId', authenticated, NotificationController.getUserNotification);
router.patch('/notifications/:notificationId/read', authenticated, requireCsrfProtection, NotificationController.markAsRead);
router.patch('/notifications/mark-all-read', authenticated, requireCsrfProtection, NotificationController.markAllAsRead);

router.delete('/notifications/:notificationId', authenticated, requireCsrfProtection, NotificationController.deleteNotification);

//profile
router.get('/profile', authenticated, isCustomer, UsersController.getProfile);
router.patch('/profile/update', authenticated, isCustomer, UsersController.updateProfile);

//address
router.post('/address/create', authenticated, isCustomer, UsersController.addAddress);
router.get('/addresses', authenticated, isCustomer, UsersController.fetchAddresses);
router.patch('/address/update/:addressId', authenticated, isCustomer, UsersController.updateAddress);
router.delete('/address/delete/:addressId', authenticated, isCustomer, UsersController.deleteAddress);

//payment
router.post(
    '/orders/:order_id/payment',
    authenticated,
    isCustomer,
    paymentLimit,
    PaymentController.initiatePayment
);
router.get(
    '/payment/verify/:reference',
    authenticated,
    isCustomer,
    paymentLimit,
    PaymentController.verifyPayment
);

// Purchased digital books
router.get(
    '/my/digital-products',
    authenticated,
    isCustomer,
    ProductController.listMyDigitalProducts
);
router.get(
    '/products/:productId/download',
    authenticated,
    isCustomer,
    ProductController.downloadPurchasedDigitalProduct
);

// transaction history
router.get(
    '/transactions',
    pagination,
    isCustomer,
    TransactionHistoryController.getTransactions
);
router.get(
    '/transactions/:id/view',
    isCustomer,
    TransactionHistoryController.getTransactionById
);

router.get("/vendor/settings/:id", pagination, SettingsController.fetchSettings);

//reviews and ratings
router.get('/products/:productId/reviews', ReviewController.fetchReviews);
router.get('/services/:serviceId/reviews', ReviewController.fetchReviews);
router.post('/reviews/product/:productId/create', authenticated, isCustomer, requireCsrfProtection, ReviewController.createReview);
router.post('/reviews/service/:serviceId/create', authenticated, isCustomer, requireCsrfProtection, ReviewController.createReview);
router.get('/reviews/mine', authenticated, isCustomer, ReviewController.fetchMyReviews);
router.get('/reviews/:reviewId', authenticated, isCustomer, ReviewController.viewReview);
router.patch('/reviews/:reviewId', authenticated, isCustomer, requireCsrfProtection, ReviewController.updateReview);
router.delete('/reviews/:reviewId', authenticated, isCustomer, requireCsrfProtection, ReviewController.deleteReview);

export default router;
