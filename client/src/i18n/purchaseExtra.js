// Strings for: lesson-level purchases + "Add new lessons" (B), token gifts (C), the compact dashboard / header / token card (D),
// course card pictures (E) and minimum payment amounts (F). Merged on top of en.js / am.js by i18n/index.jsx.
export const en = {
  lang: { short: 'አማ' },
  nav: { gifts: 'Gifts' },

  tokenCard: {
    title: 'Your tokens', aria: 'Your tokens: {n}. Open the tokens page', unit: 'tokens',
    hint: 'Unlock lessons and courses in the catalog', buy: 'Buy tokens',
  },

  dashx: {
    catalogButton: 'Course catalog', updates: 'Updates',
    pendingChip: '{n} payment(s) waiting for review', sessionChip: 'Next session · {when}', upgradeChip: '{n} new lessons to add',
    hours: '{n} h studied', paidHours: '{n} h in paid courses',
    coverAlt: 'Picture from the course "{title}"', lessonsShort: '{done}/{total} lessons',
  },

  gift: {
    badge: 'Gift for you', tap: 'Tap to open your gift', opening: 'Opening your gift…',
    congrats: 'Congratulations!', plus: '+{n} tokens', balance: 'Your balance is now {n} tokens.', thanks: 'Thank you!',
    retryText: 'The gift could not be opened. Check your connection and try again.', retry: 'Try again',
  },

  giftAdmin: {
    title: 'Gifts',
    hint: 'Give tokens to every student for an occasion (Christmas, a holiday, an artist\'s birthday). Each student opens it once from the Dashboard — also students who join later — until it ends or you switch it off. 1 token = 1 ETB.',
    new: 'New gift', edit: 'Edit gift', titleEn: 'Occasion title (English)', titleAm: 'Occasion title (Amharic)',
    descEn: 'Short description (English, 2–4 lines)', descAm: 'Short description (Amharic, 2–4 lines)', image: 'Picture',
    amount: 'Tokens for each student', amountLocked: 'Students already opened this gift, so the amount is fixed.',
    endsAt: 'End date (optional)', endsHint: 'Students can open it until the end of this day. Empty = no end.',
    active: 'Active (students can open it)', notifyHint: 'When an active gift is published, every student gets the notification "You have a gift" once.',
    save: 'Save changes', publish: 'Publish gift', saved: 'Saved.', published: 'Published. Students were notified.',
    list: 'All gifts', empty: 'No gifts yet.', claims: '{n} opened', given: '{n} tokens given',
    status: { active: 'Active', off: 'Switched off', ended: 'Ended' }, until: 'until {d}',
    switchOff: 'Switch off', switchOn: 'Switch on', confirmDelete: 'Delete this gift? Nobody has opened it yet.',
  },

  upgrade: {
    eyebrow: 'Add new lessons', title: 'New lessons',
    explain: 'Your purchase covers the lessons that existed when you bought it. These lessons were added later — add the ones you want.',
    nothing: 'You already have every lesson here.', newLessons: '{n} new lessons', selectAll: 'Select all', selectNone: 'Clear',
    selected: '{n} selected', pickOne: 'Select at least one lesson.',
    cardTitle: 'Add new lessons', cardLine: '{n} new lessons · {price}', fromGroup: 'From your group "{name}"',
    lockedNote: '{n} lessons were added after your purchase. Open one to unlock it with tokens.', newTag: 'New',
    lessonAdded: 'This lesson was added after your purchase. Add it to what you own, or unlock just this lesson with tokens.',
    coversToday: 'Covers every lesson in this group today. Lessons added later can be added for their own price.',
    pill: '{n} new lessons',
    adminFuture: 'Include future lessons for existing buyers',
    adminFutureHint: 'OFF (default): a purchase covers the lessons that existed when it was bought; buyers pay only for lessons added later. ON: buyers of this group get every future lesson free.',
  },

  payx: {
    payTokensTitle: 'Pay with my tokens', payTokensNote: '{n} tokens · you have {have}', payTokensShort: 'You need {n} more tokens',
    payTokensButton: 'Pay {n} tokens', tokenPage: 'Tokens: balance, history and buying →',
    receiptTitle: 'Pay by receipt (CBE / Telebirr)', receiptSelectedTitle: 'Pay for the selected lessons (receipt)',
    receiptNote: 'Send {amount} and upload the receipt', receiptMin: 'Minimum receipt payment: {min}',
    receiptMinLong: 'A receipt payment must be at least {min}; this one is {amount}. Pay it with tokens instead (no minimum), or buy tokens.',
    selectMoreHint: 'Or select more lessons.',
    buyTokensTitle: 'Buy tokens', buyTokensNote: 'Minimum {min} tokens',
    tokenTip: 'With tokens you can unlock any lesson, course or group, any time you want — one, two or more, no limit. No minimum when you spend them.',
    topupMin: 'Minimum {min} tokens.', topupSend: 'You get {n} tokens · send exactly {amount}.',
    tokensYouGet: 'Tokens you receive:',
    warnContent: 'Important: the amount you send must be at least {min} ETB. If you send less than the minimum, the payment will not be approved, the money will not be refunded, and nothing will be unlocked.',
    warnTopup: 'Important: the amount you send must be at least {min} ETB ({min} tokens) and match the token amount above. If you send less than the minimum, the payment will not be approved, the money will not be refunded, and no tokens will be added.',
    understand: 'I understand: below the minimum the payment is not approved and not refunded.',
    mustAgree: 'Please tick "I understand" first.',
  },

  payAdmin: {
    tokensRequested: 'Tokens requested: {n}', receiptMustShow: 'Receipt must show exactly {amount}',
    lessons: '{n} lessons · total {total}', belowMin: 'Below the minimum ({min}). It cannot be approved — reject it with the ready-made reason.',
    rejectMin: 'Reject: below the minimum, not refundable', rejectMinConfirm: 'Reject this payment as below the minimum (not refundable)? The student is notified.',
  },

  minAdmin: {
    title: 'Minimum receipt payments',
    text: 'Small receipts are too much work to check by hand. Below these amounts students cannot pay by receipt — they pay with tokens instead (spending tokens has no minimum). Sessions, assignment reviews and monthly plans are not affected.',
    content: 'Minimum receipt for a course, group or "Add new lessons" (ETB)', topup: 'Minimum token purchase (ETB = tokens)',
  },

  enrolled: { purpose: { group_upgrade: 'New lessons (group)', course_upgrade: 'New lessons (course)' } },
  rewards: { reasons: { upgrade_lessons: 'Added new lessons', gift: 'Gift' } },
  notif: {
    payment_approved: { group_upgrade: 'The new lessons are now unlocked.', course_upgrade: 'The new lessons are now unlocked.' },
    payment_rejected: { belowMin: 'Your payment of {amount} ETB is below the minimum of {min} ETB. It cannot be approved and is not refundable.' },
    gift_new: { title: 'You have a gift', body: '{title} · {n} tokens are waiting for you on your Dashboard.' },
  },
};

export const am = {
  lang: { short: 'EN' },
  nav: { gifts: 'ስጦታዎች' },

  tokenCard: {
    title: 'የእርስዎ ቶክኖች', aria: 'ቶክኖችዎ፦ {n}። የቶክን ገጹን ይክፈቱ', unit: 'ቶከን',
    hint: 'በካታሎግ ትምህርቶችንና ኮርሶችን ይክፈቱ', buy: 'ቶከን ይግዙ',
  },

  dashx: {
    catalogButton: 'ኮርስ ካታሎግ', updates: 'ማሳወቂያዎች',
    pendingChip: '{n} ክፍያ ማረጋገጫ እየጠበቀ', sessionChip: 'ቀጣይ ክፍለ ጊዜ · {when}', upgradeChip: '{n} አዲስ ትምህርቶች ለመጨመር',
    hours: '{n} ሰዓት ተምረዋል', paidHours: '{n} ሰዓት በክፍያ ኮርሶች',
    coverAlt: 'ከ"{title}" ኮርስ የተወሰደ ምስል', lessonsShort: '{done}/{total} ትምህርቶች',
  },

  gift: {
    badge: 'ስጦታ ለእርስዎ', tap: 'ስጦታዎን ለመክፈት ይንኩ', opening: 'ስጦታዎ እየተከፈተ ነው…',
    congrats: 'እንኳን ደስ አለዎት!', plus: '+{n} ቶከን', balance: 'አሁን ያለዎት ቀሪ፦ {n} ቶከን።', thanks: 'አመሰግናለሁ!',
    retryText: 'ስጦታውን መክፈት አልተቻለም። ኢንተርኔትዎን አረጋግጠው እንደገና ይሞክሩ።', retry: 'እንደገና ሞክር',
  },

  giftAdmin: {
    title: 'ስጦታዎች',
    hint: 'ለአንድ በዓል ወይም አጋጣሚ (ገና፣ በዓል፣ የአርቲስት ልደት) ለሁሉም ተማሪዎች ቶከን ይስጡ። እያንዳንዱ ተማሪ ከዳሽቦርዱ አንድ ጊዜ ይከፍተዋል — በኋላ የሚመዘገቡትም ጭምር — ጊዜው እስኪያልቅ ወይም እስኪያጠፉት ድረስ። 1 ቶከን = 1 ብር።',
    new: 'አዲስ ስጦታ', edit: 'ስጦታውን አስተካክል', titleEn: 'የአጋጣሚው ርዕስ (እንግሊዝኛ)', titleAm: 'የአጋጣሚው ርዕስ (አማርኛ)',
    descEn: 'አጭር መግለጫ (እንግሊዝኛ፣ 2–4 መስመር)', descAm: 'አጭር መግለጫ (አማርኛ፣ 2–4 መስመር)', image: 'ምስል',
    amount: 'ለእያንዳንዱ ተማሪ የሚሰጥ ቶከን', amountLocked: 'ተማሪዎች ይህን ስጦታ ስለከፈቱ መጠኑ አይቀየርም።',
    endsAt: 'የሚያበቃበት ቀን (አማራጭ)', endsHint: 'ተማሪዎች እስከዚህ ቀን መጨረሻ ድረስ መክፈት ይችላሉ። ባዶ = ማብቂያ የለውም።',
    active: 'ንቁ (ተማሪዎች መክፈት ይችላሉ)', notifyHint: 'ንቁ ስጦታ ሲታተም ሁሉም ተማሪዎች "ስጦታ አለዎት" የሚል ማሳወቂያ አንድ ጊዜ ይደርሳቸዋል።',
    save: 'ለውጦቹን አስቀምጥ', publish: 'ስጦታውን አትም', saved: 'ተቀምጧል።', published: 'ታትሟል። ተማሪዎች ተነግሯቸዋል።',
    list: 'ሁሉም ስጦታዎች', empty: 'እስካሁን ስጦታ የለም።', claims: '{n} ከፍተዋል', given: '{n} ቶከን ተሰጥቷል',
    status: { active: 'ንቁ', off: 'ጠፍቷል', ended: 'አብቅቷል' }, until: 'እስከ {d}',
    switchOff: 'አጥፋ', switchOn: 'አብራ', confirmDelete: 'ይህ ስጦታ ይሰረዝ? እስካሁን ማንም አልከፈተውም።',
  },

  upgrade: {
    eyebrow: 'አዲስ ትምህርቶችን ጨምር', title: 'አዲስ ትምህርቶች',
    explain: 'ግዢዎ ሲገዙ የነበሩትን ትምህርቶች ይሸፍናል። እነዚህ ትምህርቶች በኋላ የተጨመሩ ናቸው — የሚፈልጉትን ይጨምሩ።',
    nothing: 'እዚህ ያሉት ሁሉም ትምህርቶች አሉዎት።', newLessons: '{n} አዲስ ትምህርቶች', selectAll: 'ሁሉንም ምረጥ', selectNone: 'አጽዳ',
    selected: '{n} ተመርጠዋል', pickOne: 'ቢያንስ አንድ ትምህርት ይምረጡ።',
    cardTitle: 'አዲስ ትምህርቶችን ጨምር', cardLine: '{n} አዲስ ትምህርቶች · {price}', fromGroup: 'ከገዙት ቡድን "{name}"',
    lockedNote: '{n} ትምህርቶች ከግዢዎ በኋላ ተጨምረዋል። በቶከን ለመክፈት አንዱን ይክፈቱ።', newTag: 'አዲስ',
    lessonAdded: 'ይህ ትምህርት ከግዢዎ በኋላ የተጨመረ ነው። ወደ ግዢዎ ይጨምሩት፣ ወይም ይህን ትምህርት ብቻ በቶከን ይክፈቱ።',
    coversToday: 'ዛሬ በዚህ ቡድን ያሉትን ሁሉንም ትምህርቶች ይሸፍናል። በኋላ የሚጨመሩ ትምህርቶች በራሳቸው ዋጋ መጨመር ይችላሉ።',
    pill: '{n} አዲስ ትምህርቶች',
    adminFuture: 'ለቀድሞ ገዢዎች የወደፊት ትምህርቶችንም አካትት',
    adminFutureHint: 'ጠፍቶ (መደበኛ)፦ ግዢ ሲገዛ የነበሩትን ትምህርቶች ይሸፍናል፤ ገዢዎች የሚከፍሉት በኋላ ለሚጨመሩት ብቻ ነው። በርቶ፦ የዚህ ቡድን ገዢዎች የወደፊት ትምህርቶችን በነፃ ያገኛሉ።',
  },

  payx: {
    payTokensTitle: 'በቶከኔ ክፈል', payTokensNote: '{n} ቶከን · ያለዎት {have}', payTokensShort: '{n} ተጨማሪ ቶከን ያስፈልግዎታል',
    payTokensButton: '{n} ቶከን ክፈል', tokenPage: 'ቶከን፦ ቀሪ ሂሳብ፣ ታሪክ እና ግዢ →',
    receiptTitle: 'በደረሰኝ ክፈል (ንግድ ባንክ / ቴሌብር)', receiptSelectedTitle: 'ለተመረጡት ትምህርቶች በደረሰኝ ክፈል',
    receiptNote: '{amount} ይላኩና ደረሰኙን ይጫኑ', receiptMin: 'ዝቅተኛው የደረሰኝ ክፍያ፦ {min}',
    receiptMinLong: 'የደረሰኝ ክፍያ ቢያንስ {min} መሆን አለበት፤ ይህኛው {amount} ነው። በቶከን ይክፈሉ (ዝቅተኛ ገደብ የለውም)፣ ወይም ቶከን ይግዙ።',
    selectMoreHint: 'ወይም ተጨማሪ ትምህርቶችን ይምረጡ።',
    buyTokensTitle: 'ቶከን ይግዙ', buyTokensNote: 'ዝቅተኛው {min} ቶከን',
    tokenTip: 'ቶከን ካለዎት የፈለጉትን ትምህርት፣ ኮርስ ወይም ቡድን በፈለጉት ጊዜ መክፈት ይችላሉ — አንድ፣ ሁለት ወይም ከዚያ በላይ፣ ገደብ የለውም። ሲጠቀሙባቸው ዝቅተኛ ገደብ የለም።',
    topupMin: 'ዝቅተኛው {min} ቶከን።', topupSend: '{n} ቶከን ያገኛሉ · በትክክል {amount} ይላኩ።',
    tokensYouGet: 'የሚያገኙት ቶከን፦',
    warnContent: 'ማሳሰቢያ፦ የሚልኩት መጠን ቢያንስ {min} ብር መሆን አለበት። ከዝቅተኛው በታች ከላኩ ክፍያው አይጸድቅም፣ ገንዘቡ አይመለስም፣ ምንም ነገር አይከፈትም።',
    warnTopup: 'ማሳሰቢያ፦ የሚልኩት መጠን ቢያንስ {min} ብር ({min} ቶከን) መሆን እና ከላይ ካለው የቶከን መጠን ጋር መመሳሰል አለበት። ከዝቅተኛው በታች ከላኩ ክፍያው አይጸድቅም፣ ገንዘቡ አይመለስም፣ ቶከንም አይጨመርም።',
    understand: 'ተረድቻለሁ፦ ከዝቅተኛው በታች የሆነ ክፍያ አይጸድቅም፣ አይመለስምም።',
    mustAgree: 'እባክዎ መጀመሪያ "ተረድቻለሁ" የሚለውን ይምረጡ።',
  },

  payAdmin: {
    tokensRequested: 'የተጠየቀ ቶከን፦ {n}', receiptMustShow: 'ደረሰኙ በትክክል {amount} ማሳየት አለበት',
    lessons: '{n} ትምህርቶች · ድምር {total}', belowMin: 'ከዝቅተኛው ({min}) በታች ነው። ሊጸድቅ አይችልም — በተዘጋጀው ምክንያት ውድቅ ያድርጉት።',
    rejectMin: 'ውድቅ፦ ከዝቅተኛው በታች፣ አይመለስም', rejectMinConfirm: 'ይህ ክፍያ ከዝቅተኛው በታች (የማይመለስ) ተብሎ ውድቅ ይደረግ? ተማሪው ይነገረዋል።',
  },

  minAdmin: {
    title: 'ዝቅተኛ የደረሰኝ ክፍያዎች',
    text: 'ትንንሽ ደረሰኞችን በእጅ ማረጋገጥ ብዙ ሥራ ነው። ከእነዚህ መጠኖች በታች ተማሪዎች በደረሰኝ መክፈል አይችሉም — በምትኩ በቶከን ይከፍላሉ (ቶከን ሲጠቀሙ ዝቅተኛ ገደብ የለም)። ክፍለ ጊዜዎች፣ የአሳይንመንት ግምገማ እና ወርሃዊ እቅዶች አይነኩም።',
    content: 'ለኮርስ፣ ለቡድን ወይም ለ"አዲስ ትምህርቶች" ዝቅተኛ ደረሰኝ (ብር)', topup: 'ዝቅተኛ የቶከን ግዢ (ብር = ቶከን)',
  },

  enrolled: { purpose: { group_upgrade: 'አዲስ ትምህርቶች (ቡድን)', course_upgrade: 'አዲስ ትምህርቶች (ኮርስ)' } },
  rewards: { reasons: { upgrade_lessons: 'አዲስ ትምህርቶችን ጨመሩ', gift: 'ስጦታ' } },
  notif: {
    payment_approved: { group_upgrade: 'አዲሶቹ ትምህርቶች አሁን ተከፍተዋል።', course_upgrade: 'አዲሶቹ ትምህርቶች አሁን ተከፍተዋል።' },
    payment_rejected: { belowMin: 'የላኩት {amount} ብር ክፍያ ከዝቅተኛው {min} ብር በታች ነው። ሊጸድቅ አይችልም፣ አይመለስምም።' },
    gift_new: { title: 'ስጦታ አለዎት', body: '{title} · {n} ቶከን በዳሽቦርድዎ ላይ እየጠበቀዎት ነው።' },
  },
};
