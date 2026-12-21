import { createContext, useContext, useEffect, useState } from "react";

// ===================== translations =====================
// Add a new key here and it becomes available via t("yourKey") in any
// component that calls useLanguage(). Add a new language by adding a new
// top-level key (e.g. "hi") and translating every string below.
const STRINGS = {
  en: {
    brandName: "United Jewel Pack",
    brandPlace: "Melapalayam · Tirunelveli",
    call: "Call",
    whatsappUs: "WhatsApp Us",
    homeTitle: "Jewel Boxes",
    homeSubtitle: "Choose a collection to browse its photos.",
    slogan:
      "We're into the field of providing best customer service of jewellery packing materials for more than 10 years with head office located in Kozhikode.",
    photoCount_one: "{n} photo",
    photoCount_other: "{n} photos",
    backToHome: "← Back to Jewel Boxes",
    noPhotosYet: "No photos in this folder yet — check back soon.",
    folderNotFound: "That folder doesn't exist.",
    footerTagline: "Retail packaging materials for jewellery showrooms",
    getInTouch: "Get in touch",
    messageOnWhatsApp: "Message on WhatsApp",
    adminLink: "Admin",

    // admin
    adminLoginTitle: "Admin Login",
    adminLoginSubtitle: "Sign in to manage folders and photos.",
    email: "Email",
    password: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    signIn: "Sign in",
    invalidCredentials: "Incorrect email or password.",
    logout: "Log out",
    adminDashboard: "Admin Dashboard",
    adminDashboardSubtitle:
      "Add photos, rename them, set a unit price, or move them to Backup.",
    backToSite: "← Back to site",

    // sales rep
    salesRepLink: "Sales Rep",
    salesRepLoginTitle: "Sales Rep Login",
    salesRepLoginSubtitle: "Sign in to place orders under your name.",
    salesRepDashboardTitle: "Sales Rep Dashboard",
    salesRepWelcome: "Welcome, {name}.",
    salesRepDashboardNote:
      "You're signed in — your name will be included on any WhatsApp order you place from here.",
    salesRepBrowseSite: "Browse the catalogue",
    selectFolder: "Select a folder to manage",
    addPhoto: "Add photos",
    uploadPhoto: "Upload photos",
    uploadPhotoHint: "You can select more than one image at a time.",
    uploadingPhotos: "Uploading…",
    save: "Save",
    cancel: "Cancel",
    backupBtn: "Backup",
    edit: "Edit",
    editPrice: "Edit Price",
    savePrice: "Save Price",
    unitPriceLabel: "Unit price",
    unitPricePlaceholder: "Rate per pc (₹)",
    clearPrice: "Use default",
    confirmDelete:
      "Move this photo to Backup? You can restore it from there anytime.",
    photosInFolder: "Photos in this folder",
    noPhotosAdmin: "No photos yet. Add one below.",
    changesSavedNote:
      "Changes are saved in this browser only (no server is connected).",

    // backup / restore (admin only)
    backupFoldersLabel: "Backup (Admin Only)",
    searchInFolderPlaceholder: "Search photos in this folder…",
    clearSearch: "Clear search",
    searchNoResults: "No photos match \"{query}\".",
    backupFolderNote:
      "Deleted photos from the matching folder land here. Restore them or delete them for good.",
    noPhotosBackup: "No deleted photos here right now.",
    restorePhoto: "Restore",
    deletePermanently: "Delete Permanently",
    confirmPermanentDelete:
      "Permanently delete this photo? This can't be undone.",
    selectMultiple: "Select Multiple",
    cancelSelectMultiple: "Cancel",
    selectAllBtn: "Select All",
    bulkSelectedCount_one: "{n} selected",
    bulkSelectedCount_other: "{n} selected",
    deleteSelectedBtn: "Delete Selected",
    backupDeletedBtn: "Backup Deleted",
    confirmBulkDelete_one:
      "Permanently delete {n} selected photo? This can't be undone.",
    confirmBulkDelete_other:
      "Permanently delete {n} selected photos? This can't be undone.",
    confirmBulkDeleteNormal_one:
      "Move {n} selected photo to Backup? You can restore it from there anytime.",
    confirmBulkDeleteNormal_other:
      "Move {n} selected photos to Backup? You can restore them from there anytime.",

    // language switch
    language: "Language",

    // cart
    addToCart: "Add to Cart",
    addMoreToCart: "Add More",
    addedToCart: "Added ✓",
    inCartBtn: "✓ In Cart",
    inCartQtyGrPcLabel: "In cart: {qty} GR(s) or {pcs} PC(s)",
    inCartQtyGrLabel: "In cart: {qty} GR(s)",
    cartLineGr: "{qty} GR(s)",
    cartLineGrPc: "{qty} GR(s) or {pcs} PC(s)",
    qtyLabel: "Qty (packs)",
    decreaseQty: "Decrease quantity",
    increaseQty: "Increase quantity",
    checkoutCart: "Checkout Cart",
    yourCart: "Your Cart",
    closeCart: "Close cart",
    emptyCart: "Your cart is empty. Add some boxes to get started.",
    removeItem: "Remove item",
    cartItemCount_one: "{n} item",
    cartItemCount_other: "{n} items",
    totalQtyLabel: "Total qty",
    clearCart: "Clear cart",
    placeOrderWhatsApp: "Order via WhatsApp",
    rateLabel: "Rate",
    subtotalLabel: "Subtotal",
    totalValueLabel: "Total value",
    inStockLabel: "In stock",
    stockLimitError:
      "Only {available} {unit} in stock ({inCart} already in your cart).",

    // admin: inventory list view
    foldersTab: "📁 Folders",
    inventoryTab: "📦 Inventory",
    inventoryTitle: "Inventory",
    inventoryNote:
      "Set how many pieces (PC) are in stock for each item. GR(s) is calculated automatically (PC ÷ 150) and customers can't add more than this to their cart.",
    inventoryTotalCount_one: "{n} item in inventory",
    inventoryTotalCount_other: "{n} items in inventory",
    inventoryFilteredCount: "{count} of {total} items shown",
    photoColumnLabel: "Products",
    folderColumnLabel: "Folder",
    viewItemOnSite: "View this item on the site",
    pcsColumnLabel: "PC(s)",
    currentStockColumnLabel: "Current Stock",
    stockAdjustColumnLabel: "STOCK(+)/(-)",
    damageColumnLabel: "DAMAGE",
    addStockTooltip: "Add to stock",
    subtractStockTooltip: "Deduct from stock",
    markDamageTooltip: "Mark as damaged",
    grColumnLabel: "GR(s)",
    clearStockColumnLabel: "Clear Stock",
    clearStockBtn: "Clear",
    noStockSet: "No limit",
    okLabel: "OK",
    stockAddConfirmTitle: "Add stock?",
    stockSubtractConfirmTitle: "Deduct stock?",
    damageConfirmTitle: "Record damage?",
    stockAddConfirmMessage:
      "Add {delta} pc to the current stock of {base} pc? New stock will be {next} pc.",
    stockSubtractConfirmMessage:
      "Deduct {delta} pc from the current stock of {base} pc? New stock will be {next} pc.",
    damageConfirmMessage:
      "Mark {delta} pc as damaged and remove from the current stock of {base} pc? New stock will be {next} pc.",
    stockExceedsCurrentError:
      "Cannot deduct {delta} pc — only {base} pc in current stock.",
    // mock / test data (admin)
    mockTitle: "Test data",
    mockInactiveNote:
      "Fill the app with sample stock, prices and orders to try the whole workflow. Your current stock and prices are saved first and restored when you remove it.",
    mockActiveNote:
      "Mock data is loaded: {products} products stocked, {orders} sample orders.",
    mockHelp:
      "Try it: the first 8 photos of the first folder have stock 1000 / 400 / 150 / 75 / 74 / 30 / 1 / 0. Sign in as a sales rep to place orders (demo logins are in src/localCredentials.js). Orders → 5 pending (P2 fits only until P1 is approved; two are already short); Dispatch → 3 approved.",
    mockLoad: "Load mock data",
    mockReload: "Reload mock data",
    mockRemove: "Remove mock data",
    mockLoadConfirm:
      "Replace the current stock, prices and orders with sample data? Your previous stock and prices are saved and come back when you remove it. Photos and captions are not touched.",
    mockRemoveConfirm:
      "Remove the sample orders and restore your previous stock and prices?",
    mockLoaded: "Mock data loaded: {products} products stocked, {orders} sample orders.",
    mockRemoved: "Mock data removed — your previous stock and prices are restored.",
    mockErrActive:
      "Can't load mock data while real orders are pending or approved. Finish or cancel them first.",
    mockErrGeneric: "Couldn't complete that. Nothing was changed.",
    welcomeUser: "Welcome {name}",
    orderSuccessTitle: "Your order has been placed successfully!",
    orderSuccessThanks: "Thank you, {name}.",
    orderSuccessBody:
      "We'll dispatch it once we've checked availability. We really appreciate your business.",
    orderSuccessStaffBody:
      "The order for {name} was sent to the admin on WhatsApp and is now pending approval.",
    orderSuccessRef: "Order ref: #{ref}",
    amountLabel: "Amount",
    roundOffLabel: "Round off",
    // WhatsApp messages (written in the shopper's language)
    waGenericMsg:
      "Hi! I'd like to know more about your ring box collection and wholesale pricing.",
    wa_greeting: "Hi! I'd like to place an order for the following boxes:",
    wa_orderRef: "Order ref: #{ref}",
    wa_shopName: "Shop Name: {value}",
    wa_location: "Location: {value}",
    wa_mobile: "Mobile: {value}",
    wa_salesRep: "Sales Rep: {value}",
    wa_placedByAdmin: "Placed by: Admin",
    wa_untitled: "Untitled",
    wa_qty: "Qty: {qty} {unit} ({pcs} pc)",
    wa_priceOnRequest: "price on request",
    wa_extraCharge: "Extra charge: ₹{value}",
    wa_amount: "Amount: ₹{value}",
    wa_roundOff: "Round off: {sign}₹{value}",
    wa_total_one: "Total: {count} item, {pcs} pc — ₹{total}",
    wa_total_other: "Total: {count} items, {pcs} pc — ₹{total}",
    wa_approveLink: "Approve this order: {url}",
    wa_closing: "Please review and approve this order. Thank you!",
    wd_greeting: "Hello {shop},",
    wd_dispatched: "Your order {ref} has been dispatched ✅",
    wd_closing: "Thank you for your order! — United Jewel Pack",
    dispatchNotifyBtn: "📲 Send dispatch details on WhatsApp",
    dispatchShareBill: "📎 Share bill PDF + caption on WhatsApp",
    dispatchDownloadBill: "⬇ Download bill PDF",
    dispatchCopiedHint: "The message is also copied — if the caption is empty in WhatsApp, paste it.",
    dispatchShareHint: "In the list choose WhatsApp (tap More if you don't see it), then the customer — the bill and message go together.",
    dispatchAttachHint: "Bill saved as {name}. In the WhatsApp chat that opened, tap 📎 and attach it.",
    oldBalanceLabel: "Old balance (₹) — added to the bill and the WhatsApp message",
    oldBalanceError: "Enter a whole number (0 or more).",
    dispatchNotifyHint: "Customer: {shop} · {mobile}",
    dispatchNoMobile: "Dispatched. This order has no valid customer mobile number, so no WhatsApp message was prepared.",
    autofillNote: "We've filled in the details last used on this device — check them and continue.",
    autofillClear: "Not you? Clear",
    // duplicate uploads
    uploadAdded: "{n} photo(s) uploaded.",
    uploadNothing: "Nothing was uploaded.",
    uploadSkipped: "{n} duplicate(s) skipped:",
    dupSameImage: "“{file}” is already in the catalogue as “{caption}” ({folder}).",
    dupInBackup: "“{file}” is already in {folder}. Restore it from there instead of uploading it again.",
    dupNameConfirm:
      "“{file}” has the same file name as the existing product “{caption}” ({folder}), but the picture looks different. Upload it anyway?",
    dupSkippedName: "“{file}” was skipped (same file name as an existing product).",
    // dispatch: add / remove products
    dispatchRemoved: "Removed from this dispatch",
    dispatchUndo: "Undo",
    dispatchRemoveProduct: "Remove",
    dispatchRemoveAdded: "Remove",
    dispatchAddedBadge: "Added",
    dispatchAddProduct: "Add a product to this dispatch",
    dispatchAddPlaceholder: "Search by product or folder name…",
    dispatchAddNone: "No matching products.",
    dispatchAddAvailable: "{n} PC(s) free",
    dispatchAddNoStock: "no free stock",
    dispatchConfirmAdded: "{added} PC(s) across {count} added product(s) come from free stock.",
    dispatchConfirmRemoved: "{count} ordered product(s) removed — their reservation goes back to available.",
    orderRemovedLabel: "removed from dispatch",
    orderAddedLabel: "added to this dispatch",
    // sign-in outcomes (Firebase)
    signingIn: "Signing in…",
    loginError_session_active: "You were signed out because this account was signed in on another device. Sign in again to use it here (that will sign the other device out).",
    loginError_bad_credentials: "Incorrect email or password.",
    loginError_not_authorised:
      "This account isn't set up for this app. Ask the admin to add it.",
    loginError_wrong_role: "This account belongs to a different role — use the other sign-in.",
    loginError_too_many: "Too many attempts. Please wait a few minutes and try again.",
    loginError_network: "Can't reach the server. Check your internet connection and try again.",
    loginError_disabled: "This account has been disabled. Contact the admin.",
    loginError_unavailable: "Sign-in isn't available right now. Please try again shortly.",
    // Firebase panel (admin)
    fbTitle: "Firebase",
    fbConnected: "Connected to Firebase project: {project}. Stock, prices and orders are stored there.",
    fbLocalFound:
      "This browser still holds {products} products with stock/prices and {orders} orders from before Firebase. Copy them to Firebase once (the local copy is kept as a backup).",
    fbSkippedMock: "{n} sample order(s) from the Test-data tool will not be copied.",
    fbCopyBtn: "Copy to Firebase",
    fbCopying: "Copying…",
    fbCopyConfirm:
      "Copy {products} products and {orders} orders from this browser to Firebase? Nothing is deleted here, and this can only be done once.",
    fbCopied: "Done — copied {inventory} products and {orders} orders to Firebase.",
    fbMigratedNote: "Your earlier data was copied to Firebase. The original stays in this browser as a backup.",
    fbErr_inconsistent: "The local data is inconsistent (approved orders reserve more stock than exists), so it can't be copied until that is fixed.",
    fbErr_remote_not_empty: "Firebase already contains inventory or orders, so nothing was copied (to avoid overwriting them).",
    fbErr_already_done: "The data was already copied to Firebase.",
    fbErr_nothing_to_copy: "There is nothing to copy.",
    fbErr_error: "The copy failed. Nothing was deleted — you can try again.",
    fbErr_permission: "Firebase refused that change. Make sure you are signed in as an admin.",
    fbErr_write: "The change couldn't be saved to Firebase. Check your connection and try again.",
    fbDismiss: "Dismiss",
    billCaptionBtn: "Bill Caption",
    billCaptionCopied: "✓ Copied",
    handoverTitle: "Opened in your other tab",
    handoverText: "The order is open in the tab where you're already signed in. You can close this tab.",
    handoverHere: "Open here instead",
    openWhatsAppBtn: "Send on WhatsApp",
    openWhatsAppHint: "If WhatsApp didn't open by itself, tap this button.",
    notifyClose: "Close",
    pricesTab: "💰 Prices",
    pr_title: "Retail & wholesale prices",
    pr_intro: "Type the base price (₹ per piece) and both prices are worked out for the products you tick. Retail is the normal price that customers and sales reps see and order at. Wholesale stays private — you pick it on the Dispatch tab when you make a bill. Products of the folder's backup are listed too, so both stay the same.",
    pr_base: "Base price per piece (₹)",
    pr_baseHint: "Type only this. Retail and wholesale are worked out for you with the margin formula; you can still change the two boxes below before saving.",
    pr_formulaTitle: "Formula settings",
    pr_formulaHint: "price = base × pieces per set, + transport & tax, + printing & fitting (quantity × ₹ each), + profit margin, ÷ pieces per set. Change these only when your costs change.",
    pr_exact: "Exact: retail {retail}, wholesale {wholesale} per piece",
    pr_colBase: "Base",
    pr_folder: "Folder",
    pr_includeBackup: "Also show this folder's backup ({n})",
    pr_retail: "Retail price (₹ / pc)",
    pr_wholesale: "Wholesale price (₹ / pc)",
    pr_blankHint: "Leave a box empty to keep that price as it is.",
    pr_warnWhole: "Wholesale is higher than retail — please check.",
    pr_pcs: "Pieces per set",
    pr_tax: "Transport + tax (%)",
    pr_printQty: "Printing + fitting: quantity",
    pr_printRate: "Printing + fitting: ₹ each",
    pr_retailMargin: "Retail profit (%)",
    pr_wholesaleMargin: "Wholesale profit (%)",
    pr_round: "Round to the nearest rupee",
    pr_search: "Search products",
    pr_selectAll: "Select all shown ({n})",
    pr_clearSel: "Clear",
    pr_colProduct: "Product",
    pr_colRetail: "Retail",
    pr_colWholesale: "Wholesale",
    pr_backup: "Backup",
    pr_notSet: "not set",
    pr_noProducts: "No products to show.",
    pr_selected: "{n} selected",
    pr_apply: "Apply to {n} products",
    pr_applied: "Done — retail {retail} and wholesale {wholesale} set on {n} products ({b} in backup).",
    pr_errEmpty: "Enter a retail price, a wholesale price, or both.",
    pr_errPrice: "Enter a price above 0, or leave the box empty.",
    pr_errNone: "Tick at least one product.",
    pr_errSave: "The wholesale prices could not be saved. Check the connection and the Firestore rules, then try again.",
    priceListLabel: "Price list",
    priceListRetail: "Retail",
    priceListWholesale: "Wholesale",
    priceListMissing: "No wholesale price yet, so retail is used for: {names}",
    billPreviewBtn: "Preview bill",
    dispatchSharePicture: "🖼 Share bill picture + caption on WhatsApp",
    billPreviewTitle: "Bill {ref}",
    billPreviewFailed: "Could not draw the bill preview.",
    orderFromLinkOpened: "Order {ref}",
    orderFromLinkGone: "Order {ref} isn't waiting for approval any more (it may already be approved, rejected or dispatched).",
    catUnpublished:
      "This browser has catalogue changes that other devices can't see yet: {hidden} photo(s) removed from folders, {backedUp} in Backup, {renamed} renamed. Publish them so customers and sales reps see the same catalogue.",
    catPublishBtn: "Publish catalogue to all devices",
    catPublishConfirm:
      "Share this browser's catalogue changes (removed / backed-up / renamed photos) with every device? Nothing is deleted, and changes already online are kept.",
    catPublished: "Done — every device now shows the same catalogue.",
    lockOn: "One-device sign-in: on",
    lockError: "One-device sign-in NOT working ({why}) — publish the latest Firestore rules",
    syncLive: "Live — connected",
    syncLiveAt: "Live — last change received {time}",
    syncConnecting: "Connecting…",
    syncOffline: "Offline — showing the last data received",
    syncError: "Can't reach the server — data may be out of date",
    syncLocal: "Not connected — data on this device only",
    updateAvailable: "A new version of the site is available.",
    updateNow: "Update now",
    // one signed-in user at a time
    role_admin: "Admin",
    role_salesRep: "Sales Rep",
    role_customer: "Customer",
    sessionBlockedTitle: "Someone is already signed in",
    sessionBlockedText:
      "{who} is signed in on this device. They need to log out before {requested} can sign in.",
    sessionBlockedLogout: "Log out {who}",
    sessionLockedHint: "Log out first to switch user",
    // customer login / required details / banner
    customerLoginTitle: "Welcome",
    customerLoginSubtitle: "Tell us about your shop to browse and place orders.",
    customerLoginContinue: "Continue to catalogue",
    customerLoginNote: "Saved on this device, so you won't be asked again.",
    customerLoginStaff: "Staff?",
    fieldRequired: "This field is required.",
    mobileInvalid: "Enter a valid 10-digit mobile number.",
    customerDetailsTitle: "Customer details (required)",
    orderDetailsRequired: "Please fill in Shop Name, Location and Mobile before placing the order.",
    orderPlacedByCustomer: "Customer",
    orderPlacedByAdmin: "Admin",
    // dispatch: increase / decrease
    dispatchDecrease: "Decrease by {n} PC",
    dispatchIncrease: "Increase by {n} PC",
    dispatchAsOrdered: "as ordered",
    dispatchLess: "{n} less than ordered",
    dispatchMore: "{n} more than ordered",
    dispatchMaxLabel: "Max you can send",
    dispatchErrAvailable: "Only {n} PC(s) can be sent — the rest is reserved for other approved orders.",
    dispatchConfirmBase: "Dispatch {total} PC(s) and deduct them from stock.",
    dispatchConfirmReturned: "{returned} PC(s) not sent go back to available.",
    dispatchConfirmExtra: "{extra} PC(s) above the ordered quantity come from free stock.",
    dispatchConfirmFinal: "This can't be undone.",
    orderExtraLabel: "above ordered",
    orderErrAvailable: "{item}: only {max} PC(s) can be sent — the rest is reserved for other approved orders.",
    // order approval / reservation / dispatch workflow
    ordersTab: "🧾 Orders",
    dispatchTab: "🚚 Dispatch",
    ordersNote:
      "Orders from customers, sales reps and admin wait here. Approving reserves the quantities (physical stock is not touched); rejecting or cancelling changes no stock.",
    ordersPendingHeading: "Pending approval",
    ordersNonePending: "No orders waiting for approval.",
    ordersHistoryHeading: "History",
    approveBtn: "Approve & reserve",
    rejectBtn: "Reject",
    cancelOrderBtn: "Cancel order",
    orderApproved: "Order approved — the quantities are now reserved.",
    orderRejected: "Order rejected. No stock was changed.",
    orderCancelled: "Order cancelled.",
    orderCancelledReleased: "Order cancelled — its reservation was released.",
    orderedLabel: "Ordered",
    availableNowLabel: "Available now",
    onHandLabel: "On hand",
    orderNoShop: "(no shop name)",
    orderSalesRep: "Sales rep",
    orderStatus_pending: "Pending",
    orderStatus_approved: "Approved",
    orderStatus_dispatched: "Dispatched",
    orderStatus_rejected: "Rejected",
    orderStatus_cancelled: "Cancelled",
    orderDispatchedLabel: "dispatched",
    orderReturnedLabel: "returned to available",
    orderErrInsufficient: "Not enough available stock — {items}.",
    orderErrStatus: "This order has already been processed. The list was refreshed.",
    orderErrExceeds: "{item}: dispatch quantity can't exceed what was ordered.",
    orderErrQty: "Enter a whole number (0 or more) for every product.",
    orderErrPhysical: "{item}: not enough physical stock on hand.",
    orderErrNothing: "Enter at least one quantity above 0, or cancel the order instead.",
    orderErrGeneric: "Something went wrong. Nothing was changed.",
    dispatchNote:
      "Enter what was actually sent — less or more than ordered. You can also remove an ordered product or add one that wasn't ordered. Confirming deducts exactly what is sent from physical stock and releases the reservation, so anything approved but not sent becomes available again. Extra and added quantities come from free stock only.",
    dispatchHeading: "Approved — ready to dispatch",
    dispatchNone: "No approved orders waiting for dispatch.",
    dispatchedHeading: "Dispatched",
    dispatchQtyLabel: "Dispatch qty (PC)",
    dispatchErrWhole: "Whole number, 0 or more.",
    dispatchErrOrdered: "Can't exceed the ordered {n} PC(s).",
    dispatchErrPhysical: "Only {n} PC(s) on hand.",
    confirmDispatchBtn: "Confirm dispatch",
    dispatchConfirmText:
      "Dispatch {total} PC(s) and deduct them from stock? {returned} PC(s) not sent will go back to available. This can't be undone.",
    dispatchDone: "Dispatch confirmed — physical stock updated.",
    cancelApprovedConfirm:
      "Cancel this approved order? The reserved stock will be released. Nothing is deducted.",
    submitForApproval: "Submit for admin approval",
    orderSubmittedForApproval:
      "Order placed — it's been sent to the admin on WhatsApp and is now pending approval. No stock has been changed.",
    orderSubmitFailed: "The order couldn't be submitted. Please try again.",
    priceNotSet: "Price not set",
    priceNotSetBtn: "Price not set yet",
    cartNoPriceError: "Some items in your cart have no price yet. Please remove them to place the order.",
    salesRepMyOrders: "My orders",
    salesRepNoOrders: "You haven't submitted any orders yet.",
    reservedColumnLabel: "Reserved",
    availableColumnLabel: "Available",
    stockBelowReservedError:
      "{reserved} PC(s) are reserved for approved orders — stock can't go below that.",
    shopNameLabel: "Shop Name:",
    shopNamePlaceholder: "Enter shop name",
    locationLabel: "Location:",
    locationPlaceholder: "Enter location",
    mobileLabel: "Mobile:",
    mobilePlaceholder: "Enter mobile number",
    noExtraChargeLabel: "Miscellaneous",
    extraAmountLabel: "Extra amount (₹)",

    // pricing settings (admin only)
    priceSaved: "Price updated ✓",

    // bulk restore (backup folders, admin only)
    restoreSelectedBtn: "Restore Selected",
    confirmRestoreSelected_one:
      "Restore {n} selected photo back to its original folder?",
    confirmRestoreSelected_other:
      "Restore {n} selected photos back to their original folders?",
  },
  ta: {
    loginError_session_active: "இந்த கணக்கு வேறொரு சாதனத்தில் உள்நுழைந்ததால் நீங்கள் வெளியேற்றப்பட்டீர்கள். இங்கு பயன்படுத்த மீண்டும் உள்நுழையவும் (அது மற்ற சாதனத்தை வெளியேற்றும்).",
    billCaptionBtn: "Bill Caption",
    billCaptionCopied: "✓ நகலெடுக்கப்பட்டது",
    handoverTitle: "உங்கள் மற்ற டேபில் திறக்கப்பட்டது",
    handoverText: "நீங்கள் ஏற்கனவே உள்நுழைந்துள்ள டேபில் ஆர்டர் திறந்துள்ளது. இந்த டேபை மூடலாம்.",
    handoverHere: "இங்கேயே திறக்கவும்",
    openWhatsAppBtn: "வாட்ஸ்அப்பில் அனுப்பு",
    openWhatsAppHint: "வாட்ஸ்அப் தானாகத் திறக்கவில்லை எனில் இந்த பொத்தானை அழுத்தவும்.",
    notifyClose: "மூடு",
    pricesTab: "💰 விலைகள்",
    pr_title: "சில்லறை & மொத்த விலைகள்",
    pr_intro: "அடிப்படை விலையை (₹ / பீஸ்) உள்ளிடவும்; தேர்ந்தெடுத்த பொருட்களுக்கு சில்லறை, மொத்த விலைகள் தானாகக் கணக்கிடப்படும். சில்லறை விலையையே வாடிக்கையாளர்களும் விற்பனை பிரதிநிதிகளும் பார்த்து ஆர்டர் செய்வார்கள். மொத்த விலையும் அடிப்படை விலையும் ரகசியமாக இருக்கும் — பில் போடும்போது Dispatch தாவலில் மொத்த விலையைத் தேர்ந்தெடுக்கலாம். அந்த ஃபோல்டரின் காப்புப் பொருட்களும் இங்கே காட்டப்படும், இரண்டும் ஒன்றாகவே இருக்கும்.",
    pr_base: "ஒரு பீஸ் அடிப்படை விலை (₹)",
    pr_baseHint: "இதை மட்டும் உள்ளிடவும். சில்லறை, மொத்த விலைகள் லாப சூத்திரப்படி தானாகக் கணக்கிடப்படும்; சேமிக்கும் முன் கீழே உள்ள இரு பெட்டிகளையும் மாற்றலாம்.",
    pr_formulaTitle: "சூத்திர அமைப்புகள்",
    pr_formulaHint: "விலை = அடிப்படை × ஒரு செட் பீஸ், + போக்குவரத்து & வரி, + பிரிண்டிங் & பிட்டிங் (எண்ணிக்கை × தலா ₹), + லாபம், ÷ ஒரு செட் பீஸ். செலவு மாறும்போது மட்டும் இவற்றை மாற்றவும்.",
    pr_exact: "துல்லியம்: சில்லறை {retail}, மொத்தம் {wholesale} / பீஸ்",
    pr_colBase: "அடிப்படை",
    pr_folder: "ஃபோல்டர்",
    pr_includeBackup: "இந்த ஃபோல்டரின் காப்புப் பொருட்களையும் காட்டு ({n})",
    pr_retail: "சில்லறை விலை (₹ / pc)",
    pr_wholesale: "மொத்த விலை (₹ / pc)",
    pr_blankHint: "ஒரு பெட்டி காலியாக இருந்தால் அந்த விலை மாறாது.",
    pr_warnWhole: "மொத்த விலை சில்லறை விலையை விட அதிகம் — சரிபார்க்கவும்.",
    pr_pcs: "ஒரு செட்டில் பீஸ்",
    pr_tax: "போக்குவரத்து + வரி (%)",
    pr_printQty: "பிரிண்டிங் + பிட்டிங்: எண்ணிக்கை",
    pr_printRate: "பிரிண்டிங் + பிட்டிங்: தலா ₹",
    pr_retailMargin: "சில்லறை லாபம் (%)",
    pr_wholesaleMargin: "மொத்த லாபம் (%)",
    pr_round: "அருகிலுள்ள ரூபாய்க்கு முழுமையாக்கு",
    pr_search: "பொருட்களைத் தேடு",
    pr_selectAll: "காட்டப்பட்ட அனைத்தையும் தேர்வு ({n})",
    pr_clearSel: "அழி",
    pr_colProduct: "பொருள்",
    pr_colRetail: "சில்லறை",
    pr_colWholesale: "மொத்தம்",
    pr_backup: "காப்பு",
    pr_notSet: "அமைக்கப்படவில்லை",
    pr_noProducts: "காட்ட பொருட்கள் இல்லை.",
    pr_selected: "{n} தேர்வு",
    pr_apply: "{n} பொருட்களுக்குப் பயன்படுத்து",
    pr_applied: "முடிந்தது — {n} பொருட்களுக்கு ({b} காப்பில்) சில்லறை {retail}, மொத்தம் {wholesale} அமைக்கப்பட்டது.",
    pr_errEmpty: "சில்லறை விலை, மொத்த விலை அல்லது இரண்டையும் உள்ளிடவும்.",
    pr_errPrice: "0-க்கு மேல் ஒரு விலையை உள்ளிடவும், அல்லது பெட்டியை காலியாக விடவும்.",
    pr_errNone: "குறைந்தது ஒரு பொருளைத் தேர்ந்தெடுக்கவும்.",
    pr_errSave: "மொத்த விலைகளைச் சேமிக்க முடியவில்லை. இணைப்பையும் Firestore விதிகளையும் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.",
    priceListLabel: "விலைப் பட்டியல்",
    priceListRetail: "சில்லறை",
    priceListWholesale: "மொத்தம்",
    priceListMissing: "மொத்த விலை இல்லாததால் சில்லறை விலை பயன்படுத்தப்பட்டது: {names}",
    billPreviewBtn: "பில் முன்னோட்டம்",
    dispatchSharePicture: "🖼 பில் படம் + செய்தியை WhatsApp இல் பகிர்",
    billPreviewTitle: "பில் {ref}",
    billPreviewFailed: "பில் முன்னோட்டத்தை உருவாக்க முடியவில்லை.",
    orderFromLinkOpened: "ஆர்டர் {ref}",
    orderFromLinkGone: "ஆர்டர் {ref} இப்போது அங்கீகாரத்திற்காகக் காத்திருக்கவில்லை (ஏற்கனவே அங்கீகரிக்கப்பட்டிருக்கலாம், நிராகரிக்கப்பட்டிருக்கலாம் அல்லது அனுப்பப்பட்டிருக்கலாம்).",
    catUnpublished:
      "இந்த பிரவுசரில் உள்ள பட்டியல் மாற்றங்கள் மற்ற சாதனங்களுக்குத் தெரியாது: {hidden} படம் நீக்கப்பட்டது, {backedUp} பேக்கப்பில், {renamed} பெயர் மாற்றம். வாடிக்கையாளர்களும் விற்பனை பிரதிநிதிகளும் அதே பட்டியலைக் காண வெளியிடுங்கள்.",
    catPublishBtn: "எல்லா சாதனங்களுக்கும் பட்டியலை வெளியிடு",
    catPublishConfirm:
      "இந்த பிரவுசரின் பட்டியல் மாற்றங்களை (நீக்கிய / பேக்கப் / பெயர் மாற்றிய படங்கள்) எல்லா சாதனங்களுடனும் பகிரவா? எதுவும் அழிக்கப்படாது.",
    catPublished: "முடிந்தது — எல்லா சாதனங்களும் இப்போது ஒரே பட்டியலைக் காட்டும்.",
    lockOn: "ஒரு சாதன உள்நுழைவு: இயக்கத்தில்",
    lockError: "ஒரு சாதன உள்நுழைவு வேலை செய்யவில்லை ({why}) — சமீபத்திய Firestore விதிகளை வெளியிடவும்",
    syncLive: "நேரலை — இணைக்கப்பட்டது",
    syncLiveAt: "நேரலை — கடைசி மாற்றம் {time}",
    syncConnecting: "இணைக்கிறது…",
    syncOffline: "ஆஃப்லைன் — கடைசியாகப் பெற்ற தரவு காட்டப்படுகிறது",
    syncError: "சர்வரை அடைய முடியவில்லை — தரவு பழையதாக இருக்கலாம்",
    syncLocal: "இணைக்கப்படவில்லை — தரவு இந்த சாதனத்தில் மட்டும்",
    updateAvailable: "தளத்தின் புதிய பதிப்பு உள்ளது.",
    updateNow: "புதுப்பிக்கவும்",
    brandName: "யுனைடெட் ஜூவல் பேக்",
    brandPlace: "மேலப்பாளையம் · திருநெல்வேலி",
    call: "அழைக்க",
    whatsappUs: "வாட்ஸ்அப்",
    homeTitle: "நகை பெட்டிகள்",
    homeSubtitle: "புகைப்படங்களை பார்க்க ஒரு தொகுப்பைத் தேர்ந்தெடுக்கவும்.",
    slogan:
      "10 ஆண்டுகளுக்கும் மேலாக நகை பேக்கிங் பொருட்களுக்கான சிறந்த வாடிக்கையாளர் சேவையை வழங்கி வருகிறோம் — தலைமை அலுவலகம் கோழிக்கோடு.",
    photoCount_one: "{n} புகைப்படம்",
    photoCount_other: "{n} புகைப்படங்கள்",
    backToHome: "← நகை பெட்டிகளுக்குத் திரும்பு",
    noPhotosYet: "இந்த கோப்புறையில் இன்னும் புகைப்படங்கள் இல்லை — விரைவில் பாருங்கள்.",
    folderNotFound: "இந்த கோப்புறை இல்லை.",
    footerTagline: "நகைக்கடைகளுக்கான சில்லறை பேக்கேஜிங் பொருட்கள்",
    getInTouch: "தொடர்பு கொள்ள",
    messageOnWhatsApp: "வாட்ஸ்அப்பில் செய்தி அனுப்பவும்",
    adminLink: "நிர்வாகி",

    // admin
    adminLoginTitle: "நிர்வாகி உள்நுழைவு",
    adminLoginSubtitle: "கோப்புறைகள் மற்றும் புகைப்படங்களை நிர்வகிக்க உள்நுழையவும்.",
    email: "மின்னஞ்சல்",
    password: "கடவுச்சொல்",
    showPassword: "கடவுச்சொல்லைக் காட்டு",
    hidePassword: "கடவுச்சொல்லை மறை",
    signIn: "உள்நுழைக",
    invalidCredentials: "மின்னஞ்சல் அல்லது கடவுச்சொல் தவறு.",
    logout: "வெளியேறு",
    adminDashboard: "நிர்வாகி பலகை",
    adminDashboardSubtitle:
      "புகைப்படங்களைச் சேர்க்கவும், மறுபெயரிடவும், அலகு விலையை அமைக்கவும் அல்லது பேக்அப்பிற்கு நகர்த்தவும்.",
    backToSite: "← தளத்திற்குத் திரும்பு",

    // customer login / welcome / order confirmation (Tamil)
    customerLoginTitle: "வரவேற்கிறோம்",
    customerLoginSubtitle: "உலாவவும் ஆர்டர் செய்யவும் உங்கள் கடை விவரங்களைத் தெரிவிக்கவும்.",
    customerLoginContinue: "பட்டியலுக்குச் செல்லவும்",
    customerLoginNote: "இந்த சாதனத்தில் சேமிக்கப்படும்; மீண்டும் கேட்கப்பட மாட்டாது.",
    customerLoginStaff: "பணியாளரா?",
    fieldRequired: "இந்தப் புலம் அவசியம்.",
    mobileInvalid: "சரியான 10 இலக்க மொபைல் எண்ணை உள்ளிடவும்.",
    welcomeUser: "வரவேற்கிறோம் {name}",
    orderSuccessTitle: "உங்கள் ஆர்டர் வெற்றிகரமாகப் பதிவு செய்யப்பட்டது!",
    orderSuccessThanks: "நன்றி, {name}.",
    orderSuccessBody:
      "இருப்பைச் சரிபார்த்த பிறகு உங்கள் ஆர்டர் அனுப்பி வைக்கப்படும். உங்கள் ஆதரவுக்கு மனமார்ந்த நன்றி.",
    orderSuccessRef: "ஆர்டர் எண்: #{ref}",
    amountLabel: "தொகை",
    roundOffLabel: "ரவுண்ட் ஆஃப்",

    // WhatsApp messages (written in the shopper's language)
    waGenericMsg:
      "வணக்கம்! உங்கள் மோதிரப் பெட்டி தொகுப்பு மற்றும் மொத்த விலை பற்றி மேலும் அறிய விரும்புகிறேன்.",
    wa_greeting: "வணக்கம்! பின்வரும் பெட்டிகளுக்கு ஆர்டர் செய்ய விரும்புகிறேன்:",
    wa_orderRef: "ஆர்டர் எண்: #{ref}",
    wa_shopName: "கடை பெயர்: {value}",
    wa_location: "இடம்: {value}",
    wa_mobile: "மொபைல்: {value}",
    wa_salesRep: "விற்பனை பிரதிநிதி: {value}",
    wa_placedByAdmin: "ஆர்டர் செய்தவர்: நிர்வாகி",
    wa_untitled: "பெயரில்லாதது",
    wa_qty: "அளவு: {qty} {unit} ({pcs} pc)",
    wa_priceOnRequest: "விலை கேட்டுப் பெறவும்",
    wa_extraCharge: "கூடுதல் கட்டணம்: ₹{value}",
    wa_amount: "தொகை: ₹{value}",
    wa_roundOff: "ரவுண்ட் ஆஃப்: {sign}₹{value}",
    wa_total_one: "மொத்தம்: {count} பொருள், {pcs} pc — ₹{total}",
    wa_total_other: "மொத்தம்: {count} பொருட்கள், {pcs} pc — ₹{total}",
    wa_approveLink: "ஆர்டரை அங்கீகரிக்க: {url}",
    wa_closing: "இந்த ஆர்டரை பரிசீலித்து அங்கீகரிக்கவும். நன்றி!",
    wd_greeting: "வணக்கம் {shop},",
    wd_dispatched: "உங்கள் ஆர்டர் {ref} அனுப்பப்பட்டது ✅",
    wd_closing: "உங்கள் ஆர்டருக்கு நன்றி! — United Jewel Pack",
    priceNotSet: "விலை நிர்ணயிக்கப்படவில்லை",
    priceNotSetBtn: "விலை இன்னும் இல்லை",
    cartNoPriceError: "உங்கள் கார்ட்டில் உள்ள சில பொருட்களுக்கு இன்னும் விலை இல்லை. ஆர்டர் செய்ய அவற்றை நீக்கவும்.",
    dispatchNotifyBtn: "📲 அனுப்பிய விவரங்களை WhatsApp இல் அனுப்பு",
    dispatchShareBill: "📎 பில் PDF + செய்தியை WhatsApp இல் பகிர்",
    dispatchDownloadBill: "⬇ பில் PDF பதிவிறக்கு",
    dispatchCopiedHint: "செய்தியும் நகலெடுக்கப்பட்டது — WhatsApp இல் கேப்ஷன் காலியாக இருந்தால் ஒட்டவும்.",
    dispatchShareHint: "பட்டியலில் WhatsApp ஐத் தேர்ந்தெடுக்கவும் (தெரியவில்லை எனில் More ஐத் தட்டவும்), பிறகு வாடிக்கையாளரை — பில்லும் செய்தியும் ஒன்றாகச் செல்லும்.",
    dispatchAttachHint: "பில் {name} ஆக சேமிக்கப்பட்டது. திறந்த WhatsApp உரையாடலில் 📎 ஐத் தட்டி இணைக்கவும்.",
    oldBalanceLabel: "பழைய பாக்கி (₹) — பில்லிலும் WhatsApp செய்தியிலும் சேர்க்கப்படும்",
    oldBalanceError: "முழு எண்ணை உள்ளிடவும் (0 அல்லது அதிகம்).",
    dispatchNotifyHint: "வாடிக்கையாளர்: {shop} · {mobile}",
    dispatchNoMobile: "அனுப்பப்பட்டது. இந்த ஆர்டரில் சரியான வாடிக்கையாளர் மொபைல் எண் இல்லை, அதனால் WhatsApp செய்தி தயாரிக்கப்படவில்லை.",
    autofillNote: "இந்த சாதனத்தில் கடைசியாகப் பயன்படுத்திய விவரங்கள் நிரப்பப்பட்டுள்ளன — சரிபார்த்து தொடரவும்.",
    autofillClear: "நீங்கள் இல்லையா? அழிக்கவும்",
    // sales rep
    salesRepLink: "விற்பனை பிரதிநிதி",
    salesRepLoginTitle: "விற்பனை பிரதிநிதி உள்நுழைவு",
    salesRepLoginSubtitle: "உங்கள் பெயரில் ஆர்டர்களை செய்ய உள்நுழையவும்.",
    salesRepDashboardTitle: "விற்பனை பிரதிநிதி பலகை",
    salesRepWelcome: "வரவேற்கிறோம், {name}.",
    salesRepDashboardNote:
      "நீங்கள் உள்நுழைந்துள்ளீர்கள் — இங்கிருந்து செய்யும் எந்த வாட்ஸ்அப் ஆர்டரிலும் உங்கள் பெயர் சேர்க்கப்படும்.",
    salesRepBrowseSite: "பட்டியலை உலாவு",
    selectFolder: "நிர்வகிக்க ஒரு கோப்புறையைத் தேர்ந்தெடுக்கவும்",
    addPhoto: "புகைப்படங்கள் சேர்",
    uploadPhoto: "புகைப்படங்களை பதிவேற்றவும்",
    uploadPhotoHint: "ஒரே நேரத்தில் பல படங்களைத் தேர்ந்தெடுக்கலாம்.",
    uploadingPhotos: "பதிவேற்றுகிறது…",
    save: "சேமி",
    cancel: "ரத்துசெய்",
    backupBtn: "பேக்அப்",
    edit: "திருத்து",
    editPrice: "விலையை திருத்து",
    savePrice: "விலையை சேமி",
    unitPriceLabel: "அலகு விலை",
    unitPricePlaceholder: "ஒரு pc-க்கான விலை (₹)",
    clearPrice: "இயல்பு விலையை பயன்படுத்து",
    confirmDelete:
      "இந்த புகைப்படத்தை பேக்அப்பிற்கு நகர்த்தவா? எப்போது வேண்டுமானாலும் மீட்டெடுக்கலாம்.",
    photosInFolder: "இந்த கோப்புறையில் உள்ள புகைப்படங்கள்",
    noPhotosAdmin: "இன்னும் புகைப்படங்கள் இல்லை. கீழே ஒன்றைச் சேர்க்கவும்.",
    changesSavedNote:
      "மாற்றங்கள் இந்த உலாவியில் மட்டுமே சேமிக்கப்படுகின்றன (சர்வர் இணைக்கப்படவில்லை).",

    // backup / restore (admin only)
    backupFoldersLabel: "பேக்அப் (நிர்வாகி மட்டும்)",
    searchInFolderPlaceholder: "இந்த கோப்புறையில் புகைப்படங்களைத் தேடு…",
    clearSearch: "தேடலை அழி",
    searchNoResults: "\"{query}\" உடன் பொருந்தும் புகைப்படங்கள் இல்லை.",
    backupFolderNote:
      "பொருந்தும் கோப்புறையிலிருந்து நீக்கப்பட்ட புகைப்படங்கள் இங்கே வரும். அவற்றை மீட்டெடுக்கவும் அல்லது நிரந்தரமாக நீக்கவும்.",
    noPhotosBackup: "இப்போது இங்கே நீக்கப்பட்ட புகைப்படங்கள் இல்லை.",
    restorePhoto: "மீட்டெடு",
    deletePermanently: "நிரந்தரமாக நீக்கு",
    confirmPermanentDelete:
      "இந்த புகைப்படத்தை நிரந்தரமாக நீக்கவா? இதை மீட்க முடியாது.",
    selectMultiple: "பலவற்றைத் தேர்ந்தெடு",
    cancelSelectMultiple: "ரத்துசெய்",
    selectAllBtn: "அனைத்தையும் தேர்ந்தெடு",
    bulkSelectedCount_one: "{n} தேர்ந்தெடுக்கப்பட்டது",
    bulkSelectedCount_other: "{n} தேர்ந்தெடுக்கப்பட்டன",
    deleteSelectedBtn: "தேர்ந்தெடுத்தவற்றை நீக்கு",
    backupDeletedBtn: "நீக்கியவற்றை பேக்அப் செய்",
    confirmBulkDelete_one:
      "தேர்ந்தெடுக்கப்பட்ட {n} புகைப்படத்தை நிரந்தரமாக நீக்கவா? இதை மீட்க முடியாது.",
    confirmBulkDelete_other:
      "தேர்ந்தெடுக்கப்பட்ட {n} புகைப்படங்களை நிரந்தரமாக நீக்கவா? இதை மீட்க முடியாது.",
    confirmBulkDeleteNormal_one:
      "தேர்ந்தெடுக்கப்பட்ட {n} புகைப்படத்தை பேக்அப்பிற்கு நகர்த்தவா? எப்போது வேண்டுமானாலும் மீட்டெடுக்கலாம்.",
    confirmBulkDeleteNormal_other:
      "தேர்ந்தெடுக்கப்பட்ட {n} புகைப்படங்களை பேக்அப்பிற்கு நகர்த்தவா? எப்போது வேண்டுமானாலும் மீட்டெடுக்கலாம்.",

    // language switch
    language: "மொழி",

    // cart
    addToCart: "கார்ட்டில் சேர்",
    addMoreToCart: "மேலும் சேர்",
    addedToCart: "சேர்க்கப்பட்டது ✓",
    inCartBtn: "✓ கார்ட்டில் உள்ளது",
    inCartQtyGrPcLabel: "கார்ட்டில்: {qty} GR(s) அல்லது {pcs} PC(s)",
    inCartQtyGrLabel: "கார்ட்டில்: {qty} GR(s)",
    cartLineGr: "{qty} GR(s)",
    cartLineGrPc: "{qty} GR(s) அல்லது {pcs} PC(s)",
    qtyLabel: "அளவு (பேக்)",
    decreaseQty: "அளவைக் குறை",
    increaseQty: "அளவை அதிகரி",
    checkoutCart: "கார்ட் பார்வையிட",
    yourCart: "உங்கள் கார்ட்",
    closeCart: "கார்ட்டை மூடு",
    emptyCart: "உங்கள் கார்ட் காலியாக உள்ளது. சில பெட்டிகளைச் சேர்க்கவும்.",
    removeItem: "அகற்று",
    cartItemCount_one: "{n} பொருள்",
    cartItemCount_other: "{n} பொருட்கள்",
    totalQtyLabel: "மொத்த அளவு",
    clearCart: "கார்ட்டை காலி செய்",
    placeOrderWhatsApp: "வாட்ஸ்அப்பில் ஆர்டர்",
    rateLabel: "விலை",
    subtotalLabel: "கூட்டுத்தொகை",
    totalValueLabel: "மொத்த மதிப்பு",
    inStockLabel: "கையிருப்பில் உள்ளது",
    stockLimitError:
      "{available} {unit} மட்டுமே கையிருப்பில் உள்ளது ({inCart} ஏற்கனவே உங்கள் கார்ட்டில் உள்ளது).",

    // admin: inventory list view
    foldersTab: "📁 கோப்புறைகள்",
    inventoryTab: "📦 கையிருப்பு",
    inventoryTitle: "கையிருப்பு",
    inventoryNote:
      "ஒவ்வொரு பொருளுக்கும் கையிருப்பில் உள்ள PC எண்ணிக்கையை அமைக்கவும். GR(s) தானாக கணக்கிடப்படும் (PC ÷ 150), வாடிக்கையாளர்கள் இதற்கு மேல் கார்ட்டில் சேர்க்க முடியாது.",
    inventoryTotalCount_one: "கையிருப்பில் {n} பொருள்",
    inventoryTotalCount_other: "கையிருப்பில் {n} பொருட்கள்",
    inventoryFilteredCount: "{total} இல் {count} பொருட்கள் காட்டப்படுகின்றன",
    photoColumnLabel: "தயாரிப்புகள்",
    folderColumnLabel: "கோப்புறை",
    viewItemOnSite: "இந்த பொருளை தளத்தில் காண்க",
    pcsColumnLabel: "PC(s)",
    currentStockColumnLabel: "தற்போதைய கையிருப்பு",
    stockAdjustColumnLabel: "STOCK(+)/(-)",
    damageColumnLabel: "சேதம்",
    addStockTooltip: "கையிருப்பில் சேர்",
    subtractStockTooltip: "கையிருப்பிலிருந்து குறை",
    markDamageTooltip: "சேதமடைந்ததாக குறி",
    grColumnLabel: "GR(s)",
    clearStockColumnLabel: "கையிருப்பை காலி செய்",
    clearStockBtn: "காலி செய்",
    noStockSet: "வரம்பு இல்லை",
    okLabel: "சரி",
    stockAddConfirmTitle: "கையிருப்பைச் சேர்க்கவா?",
    stockSubtractConfirmTitle: "கையிருப்பைக் குறைக்கவா?",
    damageConfirmTitle: "சேதத்தை பதிவு செய்யவா?",
    stockAddConfirmMessage:
      "தற்போதைய கையிருப்பு {base} pc உடன் {delta} pc சேர்க்கவா? புதிய கையிருப்பு {next} pc ஆக இருக்கும்.",
    stockSubtractConfirmMessage:
      "தற்போதைய கையிருப்பு {base} pc இலிருந்து {delta} pc குறைக்கவா? புதிய கையிருப்பு {next} pc ஆக இருக்கும்.",
    damageConfirmMessage:
      "{delta} pc சேதமடைந்ததாக குறித்து தற்போதைய கையிருப்பு {base} pc இலிருந்து நீக்கவா? புதிய கையிருப்பு {next} pc ஆக இருக்கும்.",
    stockExceedsCurrentError:
      "{delta} pc குறைக்க முடியாது — தற்போதைய கையிருப்பில் {base} pc மட்டுமே உள்ளது.",
    shopNameLabel: "கடை பெயர்:",
    shopNamePlaceholder: "கடை பெயரை உள்ளிடவும்",
    locationLabel: "இடம்:",
    locationPlaceholder: "இடத்தை உள்ளிடவும்",
    mobileLabel: "மொபைல்:",
    mobilePlaceholder: "மொபைல் எண்ணை உள்ளிடவும்",
    noExtraChargeLabel: "இதர",
    extraAmountLabel: "கூடுதல் தொகை (₹)",

    // pricing settings (admin only)
    priceSaved: "விலை புதுப்பிக்கப்பட்டது ✓",

    // bulk restore (backup folders, admin only)
    restoreSelectedBtn: "தேர்ந்தெடுத்தவற்றை மீட்டெடு",
    confirmRestoreSelected_one:
      "தேர்ந்தெடுக்கப்பட்ட {n} புகைப்படத்தை அதன் அசல் கோப்புறைக்கு மீட்டெடுக்கவா?",
    confirmRestoreSelected_other:
      "தேர்ந்தெடுக்கப்பட்ட {n} புகைப்படங்களை அவற்றின் அசல் கோப்புறைகளுக்கு மீட்டெடுக்கவா?",
  },
};

const FOLDER_NAME_TA = {
  "ring-boxes": "மோதிர பெட்டிகள்",
  "kammal-boxes": "காதணி பெட்டிகள்",
  "jimiki-boxes": "ஜிமிக்கி பெட்டிகள்",
  "coin-boxes": "நாணய பெட்டிகள்",
  "chain-boxes": "சங்கிலி பெட்டிகள்",
  "bangle-boxes": "வளையல் பெட்டிகள்",
  "mini-round-boxes": "மினி வட்ட பெட்டிகள்",
  "no-5-boxes": "எண்.5 பெட்டிகள்",
  "set-boxes": "செட் பெட்டிகள்",
  "zip-calcutta": "ஜிப் & கல்கத்தா",
  "choker-boxes": "சோக்கர் பெட்டிகள்",
  "d-cut-shopper-bags": "டி-கட் & ஷாப்பர் பைகள்",
  "surukku-pouches": "சுருக்குப் பைகள்",
  "16x10-set": "16X10\" செட்",
  "backup-ring-boxes": "பேக்அப்-மோதிர பெட்டிகள்",
  "backup-kammal-boxes": "பேக்அப்-காதணி பெட்டிகள்",
  "backup-jimiki-boxes": "பேக்அப்-ஜிமிக்கி பெட்டிகள்",
  "backup-coin-boxes": "பேக்அப்-நாணய பெட்டிகள்",
  "backup-chain-boxes": "பேக்அப்-சங்கிலி பெட்டிகள்",
  "backup-bangle-boxes": "பேக்அப்-வளையல் பெட்டிகள்",
  "backup-mini-round-boxes": "பேக்அப்-மினி வட்ட பெட்டிகள்",
  "backup-no-5-boxes": "பேக்அப்-எண்.5 பெட்டிகள்",
  "backup-set-boxes": "பேக்அப்-செட் பெட்டிகள்",
  "backup-zip-calcutta": "பேக்அப்-ஜிப் & கல்கத்தா",
  "backup-choker-boxes": "பேக்அப்-சோக்கர் பெட்டிகள்",
  "backup-d-cut-shopper-bags": "பேக்அப்-டி-கட் & ஷாப்பர் பைகள்",
  "backup-surukku-pouches": "பேக்அப்-சுருக்குப் பைகள்",
  "backup-16x10-set": "பேக்அப்-16X10\" செட்",
};

// Translate a folder's display name given its slug + English fallback name.
export function translateFolderName(lang, slug, fallbackName) {
  if (lang === "ta" && FOLDER_NAME_TA[slug]) return FOLDER_NAME_TA[slug];
  return fallbackName;
}

const LanguageContext = createContext(null);
const STORAGE_KEY = "ujp_lang";

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "ta" ? "ta" : "en";
    } catch {
      return "en";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore (e.g. storage disabled) */
    }
    document.documentElement.lang = lang;
  }, [lang]);

  function t(key, vars) {
    const dict = STRINGS[lang] || STRINGS.en;
    let str = dict[key] ?? STRINGS.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replace(`{${k}}`, v);
      }
    }
    return str;
  }

  // Pluralization helper: t.count("photoCount", n)
  t.count = (baseKey, n) => {
    const dict = STRINGS[lang] || STRINGS.en;
    const key = n === 1 ? `${baseKey}_one` : `${baseKey}_other`;
    let str = dict[key] ?? STRINGS.en[key] ?? key;
    return str.replace("{n}", n);
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used inside a LanguageProvider");
  }
  return ctx;
}
