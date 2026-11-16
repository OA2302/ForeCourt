import * as demo from './demo';
import * as sb from './supabaseAdapter';

/**
 * One backend facade for the whole app. Supabase when it is configured,
 * the localStorage demo store otherwise — every screen imports from here and
 * neither knows nor cares which is live.
 */

export const LIVE = sb.isConfigured;
const api = LIVE ? sb : demo;

export const backendName = LIVE ? 'Supabase' : 'Demo';

export const listDealerships   = (...a) => api.listDealerships(...a);
export const getDealership     = (...a) => api.getDealership(...a);
export const createDealership  = (...a) => api.createDealership(...a);
export const updateDealership  = (...a) => api.updateDealership(...a);
export const deleteDealership  = (...a) => api.deleteDealership(...a);
export const slugAvailable     = (...a) => api.slugAvailable(...a);

export const listVehicles      = (...a) => api.listVehicles(...a);
export const getVehicle        = (...a) => api.getVehicle(...a);
export const addVehicle        = (...a) => api.addVehicle(...a);
export const updateVehicle     = (...a) => api.updateVehicle(...a);
export const deleteVehicle     = (...a) => api.deleteVehicle(...a);

export const listOrders        = (...a) => api.listOrders(...a);
export const createOrder       = (...a) => api.createOrder(...a);
export const updateOrderStatus = (...a) => api.updateOrderStatus(...a);

export const listBookings      = (...a) => api.listBookings(...a);
export const createBooking     = (...a) => api.createBooking(...a);
export const updateBookingStatus = (...a) => api.updateBookingStatus(...a);

/** A word from the dealer to the customer about one order or booking. */
export const setDealerNote     = (...a) => api.setDealerNote(...a);
/** Records a refund the dealer made outside Forecourt. Moves no money itself. */
export const markRefundedOffline = (...a) => api.markRefundedOffline(...a);

/**
 * Availability is derived from what holds a vehicle — a confirmed or paid order,
 * a live booking, or dates the dealer blocked — never from a counter that some
 * other write has to remember to put back.
 */
export const dealershipAvailability = (...a) => api.dealershipAvailability(...a);
export const rentalConflicts   = (...a) => api.rentalConflicts(...a);
export const rentalBlockedDays = (...a) => api.rentalBlockedDays(...a);
export const listBlocks        = (...a) => api.listBlocks(...a);
export const addBlock          = (...a) => api.addBlock(...a);
export const removeBlock       = (...a) => api.removeBlock(...a);

/** Image uploads: real buckets with Supabase, inline data URLs in demo. */
export const uploadLogo        = (...a) => api.uploadLogo(...a);
export const removeLogo        = (...a) => api.removeLogo(...a);
export const uploadPhoto       = (...a) => api.uploadPhoto(...a);
export const removePhoto       = (...a) => api.removePhoto(...a);
/** Video upload is Supabase-only — demo mode's storage budget can't hold video, so a pasted link is the only path there. */
export const uploadVideo       = (...a) => api.uploadVideo?.(...a);
export const removeVideo       = (...a) => api.removeVideo?.(...a);

/**
 * Payments. Identical surface whether the platform is simulating or charging
 * a real card — only `paymentsMode().provider` tells them apart.
 */
export const paymentsMode        = (...a) => api.paymentsMode(...a);
export const setPaymentsProvider = (...a) => api.setPaymentsProvider(...a);
export const setCommission       = (...a) => api.setCommission(...a);
export const setPaymentOptions   = (...a) => api.setPaymentOptions(...a);

/** The platform's own name and legal pages — staff-written, read by everyone. */
export const platformBrand       = (...a) => api.platformBrand(...a);
export const setStoreDomain      = (...a) => api.setStoreDomain(...a);
export const setSupportContact   = (...a) => api.setSupportContact(...a);
export const listAccountManagers = (...a) => api.listAccountManagers(...a);
export const setAccountManager   = (...a) => api.setAccountManager(...a);
export const clearAccountManager = (...a) => api.clearAccountManager(...a);
export const myAccountManager    = (...a) => api.myAccountManager(...a);
export const setCustomLimits     = (...a) => api.setCustomLimits(...a);
export const signInAsManager     = (...a) => (LIVE ? Promise.reject(new Error('Account managers sign in with email')) : demo.signInAsManager(...a));
export const setBrandName        = (...a) => api.setBrandName(...a);
export const setLegal            = (...a) => api.setLegal(...a);
export const setPlanPricing      = (...a) => api.setPlanPricing(...a);

/** A dealership pausing its own subscription, and coming back. */
export const cancelPlan          = (...a) => api.cancelPlan(...a);
export const resumePlan          = (...a) => api.resumePlan(...a);

/**
 * How a dealership gets paid: into its bank through Forecourt's Paystack, or
 * through its own Paystack/Stripe keys. Live, the payments function checks the
 * account or key with the provider and keeps the keys sealed; demo stores a
 * labelled stand-in so the page can be tried.
 */
export const getPayout           = (...a) => api.getPayout(...a);
export const listPayoutBanks     = (...a) => api.listPayoutBanks(...a);
export const resolvePayoutAccount = (...a) => api.resolvePayoutAccount(...a);
export const payIntoBank         = (...a) => api.payIntoBank(...a);
export const saveOwnPaymentKeys  = (...a) => api.saveOwnPaymentKeys(...a);
export const clearPayout         = (...a) => api.clearPayout(...a);
export const payoutWebhookUrl    = (...a) => api.payoutWebhookUrl(...a);

/** The platform's own provider keys — staff only, sealed, never read back. */
export const listPlatformKeys    = (...a) => api.listPlatformKeys(...a);
export const savePlatformKeys    = (...a) => api.savePlatformKeys(...a);
export const clearPlatformKeys   = (...a) => api.clearPlatformKeys(...a);

/**
 * The storefront assistant (Scale plan). Live, a Groq-backed edge function
 * that checks the plan and meters every message; in demo, a labelled script.
 */
export const assistantEnabled    = (...a) => api.assistantEnabled(...a);
export const setAssistantEnabled = (...a) => api.setAssistantEnabled(...a);
export const askAssistant        = (...a) => api.askAssistant(...a);
export const sendFeedback        = (...a) => api.sendFeedback(...a);
export const assistantHistory    = (...a) => api.assistantHistory(...a);
export const clearAssistantChat  = (...a) => api.clearAssistantChat(...a);
export const listFeedback        = (...a) => api.listFeedback(...a);
export const markFeedback        = (...a) => api.markFeedback(...a);
export const listKnowledge       = (...a) => api.listKnowledge(...a);
export const saveKnowledge       = (...a) => api.saveKnowledge(...a);
export const deleteKnowledge     = (...a) => api.deleteKnowledge(...a);
export const listAssistantGaps   = (...a) => api.listAssistantGaps(...a);
export const dismissGap          = (...a) => api.dismissGap(...a);
export const startPayment        = (...a) => api.startPayment(...a);
export const upgradeCredit       = (...a) => api.upgradeCredit(...a);
export const settlePayment       = (...a) => api.settlePayment(...a);
export const refundPayment       = (...a) => api.refundPayment(...a);
export const notify              = (...a) => api.notify(...a);
export const checkoutUrl         = (...a) => api.checkoutUrl(...a);
export const paymentMethods      = (...a) => api.paymentMethods(...a);
export const inlineCheckout      = (...a) => api.inlineCheckout(...a);
export const startTransfer       = (...a) => api.startTransfer(...a);
export const paymentState        = (...a) => api.paymentState(...a);

// Renewing a plan by itself, and moving down.
export const planCard            = (...a) => api.planCard(...a);
export const removePlanCard       = (...a) => api.removePlanCard(...a);
export const listRenewals        = (...a) => api.listRenewals(...a);
export const runRenewalsNow      = (...a) => api.runRenewalsNow(...a);
export const switchToFree        = (...a) => api.switchToFree(...a);

// Direct bank transfers to a dealership.
export const transferAccount     = (...a) => api.transferAccount(...a);
export const saveTransferAccount = (...a) => api.saveTransferAccount(...a);
export const clearTransferAccount = (...a) => api.clearTransferAccount(...a);
export const transferDetailsFor  = (...a) => api.transferDetailsFor(...a);
export const markTransferSent    = (...a) => api.markTransferSent(...a);
export const recordTransfer      = (...a) => api.recordTransfer(...a);

// Storefront visitors.
export const recordVisit         = (...a) => api.recordVisit(...a);
export const listVisits          = (...a) => api.listVisits(...a);
// WhatsApp from a car, and whether video files may be uploaded at all.
export const recordWhatsappTap   = (...a) => api.recordWhatsappTap(...a);
export const listWhatsappTaps    = (...a) => api.listWhatsappTaps(...a);
export const videoUploadsEnabled = (...a) => api.videoUploadsEnabled(...a);
export const setVideoUploads     = (...a) => api.setVideoUploads(...a);
export const verifyPayment       = (...a) => api.verifyPayment(...a);
export const getPayment          = (...a) => api.getPayment(...a);
export const paymentReceipt      = (...a) => api.paymentReceipt(...a);
export const listAccounts        = (...a) => api.listAccounts(...a);
export const platformMoney       = (...a) => api.platformMoney(...a);
export const listPayments        = (...a) => api.listPayments(...a);

/** Platform staff — the admins who oversee every tenant. */
export const listPlatformAdmins  = (...a) => api.listPlatformAdmins(...a);
export const listAuditLog        = (...a) => api.listAuditLog(...a);
export const grantPlatformAdmin  = (...a) => api.grantPlatformAdmin(...a);
export const revokePlatformAdmin = (...a) => api.revokePlatformAdmin(...a);

/**
 * Shoppers. A customer is an authenticated user with no membership — signUp()
 * and signIn() below handle their account the same as a dealer's or a platform
 * admin's, and claim_membership() in Postgres gives it the 'customer' role.
 */
export const getCustomerProfile  = (...a) => api.getCustomerProfile(...a);
export const saveCustomerProfile = (...a) => api.saveCustomerProfile(...a);
export const myOrders            = (...a) => api.myOrders(...a);
export const myBookings          = (...a) => api.myBookings(...a);
/** A customer calling off their own order or booking, while it is still theirs to call off. */
export const cancelMine          = (...a) => api.cancelMine(...a);
export const listSavedVehicles   = (...a) => api.listSavedVehicles(...a);
export const saveVehicle         = (...a) => api.saveVehicle(...a);
export const unsaveVehicle       = (...a) => api.unsaveVehicle(...a);

export const signUp            = (...a) => api.signUp(...a);
export const signIn            = (...a) => api.signIn(...a);
export const resetPassword     = (...a) => api.resetPassword(...a);
export const updatePassword    = (...a) => api.updatePassword(...a);
export const resendConfirmation = (...a) => api.resendConfirmation(...a);
export const completeAuthCallback = (...a) => api.completeAuthCallback(...a);
export const getSession        = () => api.getSession();
export const signOut           = () => api.signOut();
export const deleteAccount     = () => api.deleteAccount();

/** Demo-only affordances; no-ops (or throws) against a real backend. */
export const signInAsDealer    = (...a) =>
  LIVE ? Promise.reject(new Error('Use email sign-in with Supabase configured')) : demo.signInAsDealer(...a);
export const signInAsPlatform  = (...a) =>
  LIVE ? Promise.reject(new Error('Use email sign-in with Supabase configured')) : demo.signInAsPlatform(...a);
export const resetDemo         = () => { if (!LIVE) demo.resetDemo(); };

export const loadSession = () => (LIVE ? sb.loadSession() : Promise.resolve(demo.getSession()));

export { PLANS } from './seed';
