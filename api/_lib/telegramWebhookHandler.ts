import { randomUUID, timingSafeEqual } from 'node:crypto';
import { formatAccountPublicId } from './crypto.js';
import {
  ensureSchema,
  ensureUserPublicId,
  getSql,
  isDbConfigured,
  isUniqueViolationError,
  type UserRow,
} from './db.js';
import { jsonResponse } from './session.js';
import { fetchAdminStatsSummary } from './admin.js';
import {
  clearTelegramInlineKeyboard,
  deactivatePromoCode,
  formatUzsAmount,
  grantSubscriptionByPublicId,
  isAuthorizedTelegramAdmin,
  listActivePromoCodes,
  listAllPromoCodes,
  listPendingSubscriptionRequests,
  reviewSubscriptionRequest,
  setPromoCodeActive,
  upsertPromoCode,
} from './subscription.js';
import {
  approveTelegramLoginSession,
  consumeTelegramLinkSessionOnWebhook,
  isTelegramAuthStoreConfigured,
} from './telegramAuthStore.js';
import {
  answerTelegramCallbackQuery,
  deriveTelegramWebhookSecret,
  generateSixDigitCode,
  hashTelegramAuthCode,
  hashTelegramLoginToken,
  isPublicHttpsOrigin,
  resolvePublicAppOrigin,
  resolveTelegramBotUsername,
  resolveTelegramBotUsernameAsync,
  sanitizeBotUsername,
  sendTelegramMessage,
  verifyTelegramLoginToken,
  type TelegramInlineButton,
} from './telegramBot.js';

interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramChat {
  id: number;
  type?: string;
}

interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

interface TelegramUpdate {
  update_id?: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseCommandAndArg(text: string): { command: string; arg: string } {
  const trimmed = text.trim();
  const match = /^(\/[a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]+))?$/.exec(trimmed);
  if (!match) return { command: '', arg: '' };
  return {
    command: (match[1] ?? '').toLowerCase(),
    arg: (match[2] ?? '').trim(),
  };
}

export function buildReminderConfirmationTextUz(
  childName?: string | null,
  botUsername?: string,
): string {
  const child = (childName || '').trim();
  const cleanBot = sanitizeBotUsername(botUsername) || resolveTelegramBotUsername();
  const statusLine = child
    ? `<b>${escapeHtml(child)}</b> uchun kunlik mashq bildirishnomalari muvaffaqiyatli yoqildi!`
    : 'Kunlik mashq bildirishnomalari muvaffaqiyatli yoqildi!';
  return (
    `✅ <b>@${escapeHtml(cleanBot)}</b> ulandi — ${statusLine}\n\n` +
    '⏰ Har kuni Toshkent vaqti bilan soat <b>19:00</b> da (agar o‘sha kuni mashq qilinmagan bo‘lsa) eslatma yuboraman.\n\n' +
    'Boshqarish: /eslatma · O‘chirish: /eslatma_off'
  );
}

async function handleDeepLinkLogin(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
  loginToken: string,
  appOrigin: string,
): Promise<void> {
  if (tgUser.is_bot) return;

  if (!isTelegramAuthStoreConfigured()) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Uzr, tizimda tasdiqlash xotirasi hali sozlanmagan. Keyinroq urinib ko‘ring.',
    );
    return;
  }

  if (!verifyTelegramLoginToken(loginToken, botToken)) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Havola noto‘g‘ri yoki eskirgan. Iltimos, saytdagi «Telegram orqali kirish» tugmasini qaytadan bosing.',
    );
    return;
  }

  const tokenHash = hashTelegramLoginToken(loginToken, botToken);
  const firstName = (tgUser.first_name || '').trim();
  const lastName = (tgUser.last_name || '').trim();
  const username = (tgUser.username || '').trim().replace(/^@+/, '') || null;

  const approved = await approveTelegramLoginSession({
    tokenHash,
    telegramId: String(tgUser.id),
    telegramUsername: username,
    firstName,
    lastName,
  });

  if (!approved) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Havolaning amal qilish muddati tugagan yoki u allaqachon ishlatilgan. Saytdan «Telegram orqali kirish» tugmasini qaytadan bosing.',
    );
    return;
  }

  const keyboard: TelegramInlineButton[][] = [
    [{ text: '🔕 Eslatmani o‘chirish', callback_data: 'rem_off' }],
  ];
  if (isPublicHttpsOrigin(appOrigin)) {
    const returnUrl = `${appOrigin}/?tg_auth=${encodeURIComponent(loginToken)}`;
    keyboard.unshift([{ text: '🌐 ZukkoKids saytiga qaytish', url: returnUrl }]);
  }

  await sendTelegramMessage(
    botToken,
    chatId,
    '✅ Kirish tasdiqlandi! Endi saytga qaytishingiz mumkin.\n\n⏰ Eslatma: Har kuni Toshkent vaqti bilan soat <b>19:00</b> da (agar o‘sha kuni mashq qilinmagan bo‘lsa) kunlik mashq eslatmasi yuboriladi.',
    keyboard,
  );
}

async function issueCodeForUser(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
  appOrigin: string,
): Promise<void> {
  if (tgUser.is_bot) return;

  if (!isDbConfigured()) {
    await sendTelegramMessage(
      botToken,
      chatId,
      "Uzr, ZukkoKids ma’lumotlar bazasi hali ulanmagan. Keyinroq urinib ko‘ring.",
    );
    return;
  }

  await ensureSchema();
  const sql = getSql();
  const tgId = String(tgUser.id);

  const countRows = (await sql`
    SELECT COUNT(*)::int AS cnt
    FROM telegram_auth_codes
    WHERE telegram_id = ${tgId}
      AND created_at > NOW() - INTERVAL '10 minutes'
  `) as Array<{ cnt: number }>;

  if ((countRows[0]?.cnt ?? 0) >= 10) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Juda ko‘p kod so‘raldi. Iltimos, bir necha daqiqadan so‘ng qaytadan urinib ko‘ring.',
    );
    return;
  }

  await sql`
    UPDATE telegram_auth_codes
    SET used_at = NOW()
    WHERE telegram_id = ${tgId} AND used_at IS NULL
  `;

  const firstName = (tgUser.first_name || '').trim();
  const lastName = (tgUser.last_name || '').trim();
  const username = (tgUser.username || '').trim().replace(/^@+/, '') || null;

  let issuedCode = '';
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateSixDigitCode();
    const codeHash = hashTelegramAuthCode(candidate, botToken);
    try {
      await sql`
        INSERT INTO telegram_auth_codes (
          code_hash, telegram_id, telegram_username, first_name, last_name, expires_at
        )
        VALUES (
          ${codeHash}, ${tgId}, ${username}, ${firstName}, ${lastName}, NOW() + INTERVAL '5 minutes'
        )
      `;
      issuedCode = candidate;
      break;
    } catch (err) {
      if (isUniqueViolationError(err) && attempt < 4) {
        continue;
      }
      throw err;
    }
  }

  if (!issuedCode) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Tasdiqlash kodi yaratishda xatolik yuz berdi. /kod buyrug‘i bilan qayta urinib ko‘ring.',
    );
    return;
  }

  const existingUsers = (await sql`
    SELECT * FROM users WHERE telegram_id = ${tgId} LIMIT 1
  `) as UserRow[];
  let accountIdLine = '';
  if (existingUsers[0]) {
    const ensured = await ensureUserPublicId(existingUsers[0]);
    if (ensured.public_id) {
      accountIdLine = `\n🆔 Hisob ID: <code>${escapeHtml(formatAccountPublicId(ensured.public_id))}</code>`;
    }
  }

  const greetingName = firstName ? escapeHtml(firstName) : 'do‘stim';
  const msg = [
    `Assalomu alaykum, <b>${greetingName}</b>!`,
    '',
    'ZukkoKids (Alifbo) ilovasiga kirish uchun bir martalik kodingiz:',
    `🔐 <code>${issuedCode}</code>`,
    '',
    'Ushbu 6 xonali kodni saytdagi Telegram maydoniga 5 daqiqa ichida kiriting.',
    accountIdLine,
  ]
    .filter((line, idx, arr) => !(line === '' && idx === arr.length - 1))
    .join('\n');

  const keyboard: TelegramInlineButton[][] = [
    [{ text: '🔄 Yangi kod olish', callback_data: 'new_code' }],
  ];
  if (isPublicHttpsOrigin(appOrigin)) {
    keyboard.push([{ text: '🌐 ZukkoKids saytiga qaytish', url: appOrigin }]);
  }

  await sendTelegramMessage(botToken, chatId, msg, keyboard);
}

async function handleIdCommand(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
): Promise<void> {
  if (!isDbConfigured()) {
    await sendTelegramMessage(
      botToken,
      chatId,
      "Ma’lumotlar bazasi hali ulanmagan.",
    );
    return;
  }

  await ensureSchema();
  const sql = getSql();
  const tgId = String(tgUser.id);
  const rows = (await sql`
    SELECT * FROM users WHERE telegram_id = ${tgId} LIMIT 1
  `) as UserRow[];

  if (!rows[0]) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Sizda hali ZukkoKids hisobi ulanmagan. Saytdan «Telegram orqali kirish» tugmasini bosing yoki /kod buyrug‘i bilan kiring.',
    );
    return;
  }

  const ensured = await ensureUserPublicId(rows[0]);
  await sendTelegramMessage(
    botToken,
    chatId,
    `Sizning ZukkoKids hisob ID raqamingiz:\n🆔 <code>${escapeHtml(formatAccountPublicId(ensured.public_id))}</code>`,
  );
}

async function syncPrivateTelegramChatId(tgUser: TelegramUser, chatId: number): Promise<void> {
  if (tgUser.is_bot || !isDbConfigured()) return;
  try {
    await ensureSchema();
    const sql = getSql();
    const tgId = String(tgUser.id);
    const username = (tgUser.username || '').trim().replace(/^@+/, '') || null;
    await sql`
      UPDATE users
      SET
        telegram_chat_id = ${String(chatId)},
        telegram_username = COALESCE(${username}, telegram_username),
        tg_bot_blocked = FALSE,
        updated_at = NOW()
      WHERE telegram_id = ${tgId}
    `;
  } catch {
    // Best-effort sync
  }
}

async function handleDeepLinkReminderConnect(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
  linkToken: string,
  appOrigin: string,
): Promise<void> {
  if (tgUser.is_bot) return;

  if (!isDbConfigured() || !isTelegramAuthStoreConfigured()) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Uzr, tizim bazasi hali sozlanmagan. Keyinroq urinib ko‘ring.',
    );
    return;
  }

  if (!verifyTelegramLoginToken(linkToken, botToken)) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Ulanish havolasi noto‘g‘ri yoki eskirgan. Saytdagi «Ota-ona → Bildirishnomalar» bo‘limidan yangi havola oling.',
    );
    return;
  }

  const tokenHash = hashTelegramLoginToken(linkToken, botToken);
  const consumed = await consumeTelegramLinkSessionOnWebhook({ tokenHash });
  if (!consumed.ok) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Havolaning amal qilish muddati tugagan yoki u allaqachon ishlatilgan. Saytdan qaytadan urinib ko‘ring.',
    );
    return;
  }

  await ensureSchema();
  const sql = getSql();
  const tgId = String(tgUser.id);
  const chatIdStr = String(chatId);
  const username = (tgUser.username || '').trim().replace(/^@+/, '') || null;

  const conflictRows = (await sql`
    SELECT id FROM users
    WHERE telegram_id = ${tgId} AND id <> ${consumed.userId}
    LIMIT 1
  `) as Array<{ id: string }>;

  if (conflictRows[0]) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Bu Telegram profili allaqachon boshqa ZukkoKids hisobiga ulangan. O‘sha hisobga Telegram orqali kirishingiz mumkin.',
    );
    return;
  }

  const updated = (await sql`
    UPDATE users
    SET
      telegram_id = COALESCE(telegram_id, ${tgId}),
      telegram_chat_id = ${chatIdStr},
      telegram_username = COALESCE(${username}, telegram_username),
      tg_reminder_enabled = TRUE,
      tg_bot_blocked = FALSE,
      consecutive_missed_reminders = 0,
      updated_at = NOW()
    WHERE id = ${consumed.userId}
    RETURNING *
  `) as UserRow[];

  if (!updated[0]) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Hisob topilmadi. Iltimos, saytga qaytib qaytadan kiring.',
    );
    return;
  }

  const botUsername = await resolveTelegramBotUsernameAsync(botToken);
  const notifBody = `@${botUsername} orqali kunlik mashq eslatmalari faollashtirildi.`;

  await sql`
    INSERT INTO parent_notifications (id, user_id, kind, title_uz, body_uz)
    VALUES (
      ${`notif_${randomUUID()}`},
      ${consumed.userId},
      'telegram_linked',
      'Telegram eslatmalari ulandi',
      ${notifBody}
    )
  `;

  const keyboard: TelegramInlineButton[][] = [
    [{ text: '🔕 Eslatmani o‘chirish', callback_data: 'rem_off' }],
  ];
  if (isPublicHttpsOrigin(appOrigin)) {
    keyboard.unshift([{ text: '🌐 ZukkoKids saytiga qaytish', url: appOrigin }]);
  }

  await sendTelegramMessage(
    botToken,
    chatId,
    buildReminderConfirmationTextUz(updated[0].child_name, botUsername),
    keyboard,
  );
}

function buildReminderControlKeyboard(enabled: boolean): TelegramInlineButton[][] {
  return [
    [
      enabled
        ? { text: '🔕 Eslatmani o‘chirish', callback_data: 'rem_off' }
        : { text: '🔔 Eslatmani yoqish', callback_data: 'rem_on' },
    ],
  ];
}

async function handleReminderCommandOrAction(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
  action: 'status' | 'on' | 'off' | 'hour',
  _hourValue?: number,
): Promise<void> {
  if (tgUser.is_bot) return;
  if (!isDbConfigured()) {
    await sendTelegramMessage(botToken, chatId, "Ma’lumotlar bazasi hali ulanmagan.");
    return;
  }

  await ensureSchema();
  const sql = getSql();
  const tgId = String(tgUser.id);
  const chatIdStr = String(chatId);

  const existing = (await sql`
    SELECT * FROM users
    WHERE telegram_id = ${tgId} OR telegram_chat_id = ${chatIdStr}
    LIMIT 1
  `) as UserRow[];

  const user = existing[0];
  if (!user) {
    const botUsername = await resolveTelegramBotUsernameAsync(botToken);
    await sendTelegramMessage(
      botToken,
      chatId,
      `Sizda hali ZukkoKids hisobi ulanmagan. Avval saytda «Telegram orqali kirish» yoki «Bildirishnomalar → @${escapeHtml(botUsername)} ni ulash» tugmasini bosing.`,
    );
    return;
  }

  const nextEnabled = Boolean(user.tg_reminder_enabled);

  if (action === 'off') {
    await sql`
      UPDATE users
      SET tg_reminder_enabled = FALSE, telegram_chat_id = ${chatIdStr}, updated_at = NOW()
      WHERE id = ${user.id}
    `;
    await sendTelegramMessage(
      botToken,
      chatId,
      '🔕 Kunlik mashq eslatmasi o‘chirildi. Istalgan payt /eslatma_on orqali qayta yoqishingiz mumkin.',
      [[{ text: '🔔 Qayta yoqish', callback_data: 'rem_on' }]],
    );
    return;
  }

  if (action === 'on') {
    await sql`
      UPDATE users
      SET
        tg_reminder_enabled = TRUE,
        tg_bot_blocked = FALSE,
        telegram_chat_id = ${chatIdStr},
        consecutive_missed_reminders = 0,
        updated_at = NOW()
      WHERE id = ${user.id}
    `;
    await sendTelegramMessage(
      botToken,
      chatId,
      '🔔 Kunlik mashq eslatmasi yoqildi!\n\n⏰ Har kuni Toshkent vaqti bilan soat <b>19:00</b> da (agar o‘sha kuni mashq qilinmagan bo‘lsa) eslatma yuboraman.',
      buildReminderControlKeyboard(true),
    );
    return;
  }

  if (action === 'hour') {
    await sendTelegramMessage(
      botToken,
      chatId,
      '⏰ Kunlik mashq eslatmalari har kuni Toshkent vaqti bilan soat <b>19:00</b> da (agar o‘sha kuni mashq qilinmagan bo‘lsa) yuboriladi.',
      buildReminderControlKeyboard(nextEnabled),
    );
    return;
  }

  const statusText = nextEnabled ? '🔔 Yoqilgan' : '🔕 O‘chirilgan';
  await sendTelegramMessage(
    botToken,
    chatId,
    `<b>Kunlik mashq eslatmasi</b>\nBola: <b>${escapeHtml(user.child_name)}</b>\nHolat: ${statusText}\n⏰ Vaqti: har kuni soat <b>19:00</b> (Toshkent vaqti, o‘sha kuni mashq qilinmagan bo‘lsa)\n\nQuyidan boshqarishingiz mumkin:`,
    buildReminderControlKeyboard(nextEnabled),
  );
}

async function handlePlainStartCommand(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
  appOrigin: string,
): Promise<void> {
  if (tgUser.is_bot) return;
  if (isDbConfigured()) {
    await ensureSchema();
    const sql = getSql();
    const tgId = String(tgUser.id);
    const chatIdStr = String(chatId);
    const linked = (await sql`
      SELECT id, child_name FROM users
      WHERE telegram_id = ${tgId} OR telegram_chat_id = ${chatIdStr}
      LIMIT 1
    `) as Array<{ id: string; child_name: string }>;
    if (linked[0]) {
      await sql`
        UPDATE users
        SET
          tg_reminder_enabled = TRUE,
          tg_bot_blocked = FALSE,
          telegram_chat_id = ${chatIdStr},
          consecutive_missed_reminders = 0,
          updated_at = NOW()
        WHERE id = ${linked[0].id}
      `;
      const botUsername = await resolveTelegramBotUsernameAsync(botToken);
      const keyboard: TelegramInlineButton[][] = [
        [{ text: '🔕 Eslatmani o‘chirish', callback_data: 'rem_off' }],
      ];
      if (isPublicHttpsOrigin(appOrigin)) {
        keyboard.unshift([{ text: '🌐 ZukkoKids saytiga qaytish', url: appOrigin }]);
      }
      await sendTelegramMessage(
        botToken,
        chatId,
        buildReminderConfirmationTextUz(linked[0].child_name, botUsername),
        keyboard,
      );
      return;
    }
  }
  await issueCodeForUser(botToken, chatId, tgUser, appOrigin);
}

async function handleAdminSubscriptionCallback(
  botToken: string,
  cb: TelegramCallbackQuery,
  decision: 'approved' | 'rejected',
  requestId: string,
): Promise<void> {
  const cbChatId = cb.message?.chat?.id;
  if (!isAuthorizedTelegramAdmin(cb.from.id, cbChatId)) {
    await answerTelegramCallbackQuery(botToken, cb.id, 'Ruxsat yo‘q.');
    return;
  }

  const res = await reviewSubscriptionRequest({
    requestId,
    decision,
    reviewerId: String(cb.from.id),
  });

  if (!res.ok) {
    const msg =
      res.reason === 'db_unconfigured'
        ? "Ma’lumotlar bazasi ulanmagan."
        : 'Bu so‘rov allaqachon ko‘rib chiqilgan yoki topilmadi.';
    await answerTelegramCallbackQuery(botToken, cb.id, msg);
    if (cbChatId !== undefined && cb.message?.message_id) {
      await clearTelegramInlineKeyboard(botToken, cbChatId, cb.message.message_id);
    }
    return;
  }

  if (cbChatId !== undefined && cb.message?.message_id) {
    await clearTelegramInlineKeyboard(botToken, cbChatId, cb.message.message_id);
  }

  const formattedId = res.user?.public_id
    ? formatAccountPublicId(res.user.public_id)
    : res.request.user_id;

  if (decision === 'approved') {
    await answerTelegramCallbackQuery(botToken, cb.id, '✅ Obuna tasdiqlandi!');
    if (cbChatId !== undefined) {
      const expStr = res.user?.subscription_expires_at
        ? new Date(String(res.user.subscription_expires_at)).toISOString().slice(0, 10)
        : '';
      await sendTelegramMessage(
        botToken,
        cbChatId,
        `✅ <b>Tasdiqlandi!</b>\n🆔 ID: <code>${escapeHtml(formattedId)}</code>\n📦 +${res.request.duration_days} kun (${formatUzsAmount(res.request.amount_uzs)} so‘m)${expStr ? `\n📅 Amal qilish muddati: <b>${escapeHtml(expStr)}</b>` : ''}`,
      );
    }
    if (res.user?.telegram_chat_id) {
      await sendTelegramMessage(
        botToken,
        res.user.telegram_chat_id,
        `🎉 <b>Tabriklaymiz! ZukkoKids obunangiz faollashtirildi!</b>\n\n📦 Muddat: <b>${res.request.duration_days} kun</b>\n🦊 Barcha 5 ta o‘qish olami va o‘yinlar endi to‘liq ochiq! Saytni yangilab mashqni davom ettirishingiz mumkin.`,
      );
    }
  } else {
    await answerTelegramCallbackQuery(botToken, cb.id, '❌ So‘rov rad etildi.');
    if (cbChatId !== undefined) {
      await sendTelegramMessage(
        botToken,
        cbChatId,
        `❌ <b>Rad etildi</b>\n🆔 ID: <code>${escapeHtml(formattedId)}</code>\n🔖 So‘rov: <code>${escapeHtml(requestId)}</code>`,
      );
    }
    if (res.user?.telegram_chat_id) {
      await sendTelegramMessage(
        botToken,
        res.user.telegram_chat_id,
        '⚠️ Yuborilgan to‘lov cheki tasdiqlanmadi. Iltimos, summa va sana aniq ko‘ringan chekni qayta yuklang yoki @dasturchiotabek ga yozing.',
      );
    }
  }
}

async function handleAdminPromoCommand(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
  command: string,
  arg: string,
): Promise<void> {
  if (!isAuthorizedTelegramAdmin(tgUser.id, chatId)) {
    await sendTelegramMessage(botToken, chatId, 'Bu buyruq faqat administrator uchun.');
    return;
  }

  if (command === '/promo_list') {
    const promos = await listActivePromoCodes();
    if (promos.length === 0) {
      await sendTelegramMessage(botToken, chatId, 'Hozircha faol promokodlar yo‘q.');
      return;
    }
    const lines = promos.map(
      (p) => `• <code>${escapeHtml(p.code)}</code> — <b>-${p.discount_percent}%</b> (${p.uses_count} marta ishlatilgan)`,
    );
    await sendTelegramMessage(
      botToken,
      chatId,
      `🏷 <b>Faol promokodlar:</b>\n\n${lines.join('\n')}`,
    );
    return;
  }

  if (command === '/promo_off') {
    const codeArg = arg.split(/\s+/)[0] || '';
    if (!codeArg) {
      await sendTelegramMessage(botToken, chatId, 'Foydalanish: <code>/promo_off KOD</code>');
      return;
    }
    const res = await deactivatePromoCode(codeArg);
    if (!res.ok) {
      await sendTelegramMessage(botToken, chatId, `⚠️ ${escapeHtml(res.errorUz)}`);
      return;
    }
    await sendTelegramMessage(
      botToken,
      chatId,
      res.found
        ? `🔕 Promokod o‘chirildi: <code>${escapeHtml(res.code)}</code>`
        : `ℹ️ <code>${escapeHtml(res.code)}</code> nomli promokod topilmadi.`,
    );
    return;
  }

  if (command === '/promo') {
    const parts = arg.split(/\s+/).filter(Boolean);
    const codeArg = parts[0] || '';
    const pctArg = Number((parts[1] ?? '').replace(/%+$/, ''));
    if (!codeArg || !Number.isFinite(pctArg)) {
      await sendTelegramMessage(
        botToken,
        chatId,
        'Foydalanish: <code>/promo KOD FOIZ</code>\nMasalan: <code>/promo ZUKKO20 20</code>',
      );
      return;
    }
    const res = await upsertPromoCode({
      rawCode: codeArg,
      discountPercent: pctArg,
      createdBy: String(tgUser.id),
    });
    if (!res.ok) {
      await sendTelegramMessage(botToken, chatId, `⚠️ ${escapeHtml(res.errorUz)}`);
      return;
    }
    await sendTelegramMessage(
      botToken,
      chatId,
      `✅ Promokod saqlandi va yoqildi:\n🏷 Kod: <code>${escapeHtml(res.code)}</code>\n💸 Chegirma: <b>-${res.discountPercent}%</b>\n\nO‘chirish: <code>/promo_off ${escapeHtml(res.code)}</code>`,
    );
    return;
  }

  if (command === '/obuna') {
    const parts = arg.split(/\s+/).filter(Boolean);
    const publicIdArg = parts[0] || '';
    const daysArg = Number(parts[1] ?? '30');
    if (!publicIdArg || !Number.isFinite(daysArg)) {
      await sendTelegramMessage(
        botToken,
        chatId,
        'Foydalanish: <code>/obuna 8_XONALI_ID KUN</code>\nMasalan: <code>/obuna 48291034 30</code>',
      );
      return;
    }
    const res = await grantSubscriptionByPublicId({
      publicIdRaw: publicIdArg,
      durationDays: daysArg,
      reviewerId: String(tgUser.id),
    });
    if (!res.ok) {
      await sendTelegramMessage(botToken, chatId, `⚠️ ${escapeHtml(res.errorUz)}`);
      return;
    }
    const expStr = res.user.subscription_expires_at
      ? new Date(String(res.user.subscription_expires_at)).toISOString().slice(0, 10)
      : '';
    await sendTelegramMessage(
      botToken,
      chatId,
      `✅ Obuna faollashtirildi!\n🆔 ID: <code>${escapeHtml(res.formattedPublicId)}</code>\n🦊 Bola: <b>${escapeHtml(res.user.child_name)}</b>\n📅 Muddat: <b>+${Math.round(daysArg)} kun</b> (${escapeHtml(expStr)})`,
    );
    if (res.user.telegram_chat_id) {
      await sendTelegramMessage(
        botToken,
        res.user.telegram_chat_id,
        `🎉 <b>ZukkoKids obunangiz faollashtirildi (+${Math.round(daysArg)} kun)!</b>\nBarcha 5 ta o‘qish olami endi ochiq!`,
      );
    }
  }
}

export function buildAdminMenuKeyboard(appOrigin: string): TelegramInlineButton[][] {
  const keyboard: TelegramInlineButton[][] = [
    [
      { text: '📊 Statistika', callback_data: 'adm_stats' },
      { text: '🏷 Promokodlar', callback_data: 'adm_promos' },
    ],
    [{ text: '⏳ Kutilayotgan cheklar', callback_data: 'adm_pending' }],
  ];
  if (isPublicHttpsOrigin(appOrigin)) {
    const cleanOrigin = appOrigin.replace(/\/+$/, '');
    keyboard.push([
      {
        text: '📝 Veb-Admin (Maqolalar & Promolar)',
        web_app: { url: `${cleanOrigin}/admin` },
      },
    ]);
  }
  return keyboard;
}

async function sendAdminMenuMessage(
  botToken: string,
  chatId: number,
  appOrigin: string,
): Promise<void> {
  const text = [
    '🛠 <b>ZukkoKids Admin Paneli</b>',
    '',
    'Quyidagi bo‘limlardan birini tanlang:',
    '',
    '⚡ <b>Tezkor buyruqlar:</b>',
    '• Promokod yaratish: <code>/promo YANGIYIL20 20</code>',
    '• Promokodni o‘chirish: <code>/promo_off YANGIYIL20</code>',
    '• Obuna berish: <code>/obuna 48291034 30</code>',
  ].join('\n');
  await sendTelegramMessage(botToken, chatId, text, buildAdminMenuKeyboard(appOrigin));
}

async function sendAdminPromosPanel(
  botToken: string,
  chatId: number,
  appOrigin: string,
): Promise<void> {
  const promos = await listAllPromoCodes();
  const keyboard: TelegramInlineButton[][] = [];

  if (promos.length === 0) {
    keyboard.push([{ text: '⬅️ Admin menyu', callback_data: 'adm_menu' }]);
    await sendTelegramMessage(
      botToken,
      chatId,
      '🏷 <b>Promokodlar</b>\n\nHozircha promokodlar yo‘q.\n\n⚡ Yangi yaratish:\n<code>/promo YANGIYIL20 20</code>',
      keyboard,
    );
    return;
  }

  const lines = promos.slice(0, 12).map((p) => {
    const badge = p.active ? '🟢 Faol' : '⚪️ O‘chiq';
    return `${badge} · <code>${escapeHtml(p.code)}</code> — <b>-${p.discount_percent}%</b> (${p.uses_count} marta)`;
  });

  for (const p of promos.slice(0, 8)) {
    keyboard.push([
      p.active
        ? { text: `🔕 ${p.code} (-${p.discount_percent}%) — O‘chirish`, callback_data: `adm_promo_off:${p.code}` }
        : { text: `✅ ${p.code} (-${p.discount_percent}%) — Yoqish`, callback_data: `adm_promo_on:${p.code}` },
    ]);
  }
  keyboard.push([{ text: '🔄 Yangilash', callback_data: 'adm_promos' }, { text: '⬅️ Menyu', callback_data: 'adm_menu' }]);
  if (isPublicHttpsOrigin(appOrigin)) {
    keyboard.push([
      { text: '📝 Veb-Adminda boshqarish', web_app: { url: `${appOrigin.replace(/\/+$/, '')}/admin` } },
    ]);
  }

  await sendTelegramMessage(
    botToken,
    chatId,
    `🏷 <b>Promokodlar (${promos.length} ta)</b>\n\n${lines.join('\n')}\n\n⚡ Yangi yaratish: <code>/promo KOD FOIZ</code>\nMasalan: <code>/promo YANGIYIL20 20</code>`,
    keyboard,
  );
}

async function handleAdminPanelCallback(
  botToken: string,
  cb: TelegramCallbackQuery,
  appOrigin: string,
): Promise<void> {
  const cbChatId = cb.message?.chat?.id;
  if (!isAuthorizedTelegramAdmin(cb.from.id, cbChatId)) {
    await answerTelegramCallbackQuery(botToken, cb.id, 'Ruxsat yo‘q.');
    return;
  }
  if (cbChatId === undefined) {
    await answerTelegramCallbackQuery(botToken, cb.id);
    return;
  }

  const data = cb.data || '';
  if (data === 'adm_menu') {
    await answerTelegramCallbackQuery(botToken, cb.id);
    await sendAdminMenuMessage(botToken, cbChatId, appOrigin);
    return;
  }

  if (data === 'adm_stats') {
    await answerTelegramCallbackQuery(botToken, cb.id);
    const stats = await fetchAdminStatsSummary();
    const text = [
      '📊 <b>ZukkoKids — Qisqa Statistika</b>',
      '',
      `👥 Jami hisoblar: <b>${stats.totalUsers}</b>`,
      `💎 Faol obunalar: <b>${stats.activeSubscriptions}</b>`,
      `⏳ Kutilayotgan cheklar: <b>${stats.pendingReceipts}</b>`,
      `🏷 Faol promokodlar: <b>${stats.activePromos}</b>`,
      `📰 DB maqolalar: <b>${stats.publishedDbArticles}</b> chop etilgan · <b>${stats.draftDbArticles}</b> qoralama`,
    ].join('\n');
    await sendTelegramMessage(botToken, cbChatId, text, [
      [{ text: '🔄 Yangilash', callback_data: 'adm_stats' }, { text: '⬅️ Menyu', callback_data: 'adm_menu' }],
    ]);
    return;
  }

  if (data === 'adm_promos') {
    await answerTelegramCallbackQuery(botToken, cb.id);
    await sendAdminPromosPanel(botToken, cbChatId, appOrigin);
    return;
  }

  if (data.startsWith('adm_promo_off:') || data.startsWith('adm_promo_on:')) {
    const nextActive = data.startsWith('adm_promo_on:');
    const code = data.slice(nextActive ? 13 : 14).trim();
    const res = await setPromoCodeActive(code, nextActive);
    await answerTelegramCallbackQuery(
      botToken,
      cb.id,
      res.ok ? (nextActive ? `✅ ${res.code} yoqildi` : `🔕 ${res.code} o‘chirildi`) : res.errorUz,
    );
    await sendAdminPromosPanel(botToken, cbChatId, appOrigin);
    return;
  }

  if (data === 'adm_pending') {
    await answerTelegramCallbackQuery(botToken, cb.id);
    const pending = await listPendingSubscriptionRequests(8);
    if (pending.length === 0) {
      await sendTelegramMessage(
        botToken,
        cbChatId,
        '✅ Kutilayotgan to‘lov cheklari yo‘q!',
        [[{ text: '⬅️ Admin menyu', callback_data: 'adm_menu' }]],
      );
      return;
    }
    const lines = pending.map((r) => {
      const idStr = r.public_id ? formatAccountPublicId(r.public_id) : 'ID yo‘q';
      const promoPart = r.promo_code ? ` · 🏷 ${escapeHtml(r.promo_code)}` : '';
      return `• 🆔 <code>${escapeHtml(idStr)}</code> (${escapeHtml(r.child_name || 'Bolajon')}) — <b>${formatUzsAmount(r.amount_uzs)} so‘m</b> (+${r.duration_days} kun${promoPart})`;
    });
    const keyboard: TelegramInlineButton[][] = pending.slice(0, 5).map((r) => [
      { text: `✅ +${r.duration_days}k (${r.public_id ?? r.id.slice(-4)})`, callback_data: `sub_ok:${r.id}` },
      { text: '❌ Rad', callback_data: `sub_no:${r.id}` },
    ]);
    keyboard.push([{ text: '⬅️ Admin menyu', callback_data: 'adm_menu' }]);
    await sendTelegramMessage(
      botToken,
      cbChatId,
      `⏳ <b>Kutilayotgan cheklar (${pending.length} ta):</b>\n\n${lines.join('\n')}`,
      keyboard,
    );
  }
}

async function handleWeeklyReportToggleCallback(
  botToken: string,
  chatId: number,
  tgUser: TelegramUser,
  enabled: boolean,
): Promise<void> {
  if (tgUser.is_bot) return;
  if (!isDbConfigured()) {
    await sendTelegramMessage(botToken, chatId, "Ma’lumotlar bazasi hali ulanmagan.");
    return;
  }

  await ensureSchema();
  const sql = getSql();
  const tgId = String(tgUser.id);
  const chatIdStr = String(chatId);

  const existing = (await sql`
    SELECT id FROM users
    WHERE telegram_id = ${tgId} OR telegram_chat_id = ${chatIdStr}
    LIMIT 1
  `) as Array<{ id: string }>;

  if (!existing[0]) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Sizda hali ZukkoKids hisobi ulanmagan. Avval saytdan Telegram hisobingizni ulang.',
    );
    return;
  }

  await sql`
    UPDATE users
    SET
      tg_weekly_report_enabled = ${enabled},
      tg_bot_blocked = FALSE,
      telegram_chat_id = ${chatIdStr},
      consecutive_idle_weekly_reports = CASE WHEN ${enabled} THEN 0 ELSE consecutive_idle_weekly_reports END,
      updated_at = NOW()
    WHERE id = ${existing[0].id}
  `;

  if (enabled) {
    await sendTelegramMessage(
      botToken,
      chatId,
      '🔔 Haftalik 3 jumlali hisobot yoqildi! Har yakshanba soat <b>20:00</b> da (Toshkent vaqti) yuboriladi.',
      [[{ text: '🔕 Haftalik hisobotni o‘chirish', callback_data: 'weekly_off' }]],
    );
  } else {
    await sendTelegramMessage(
      botToken,
      chatId,
      '🔕 Haftalik Telegram hisoboti o‘chirildi. Istalgan payt quyidagi tugma yoki saytdagi Ota-ona bo‘limidan qayta yoqishingiz mumkin.',
      [[{ text: '🔔 Qayta yoqish', callback_data: 'weekly_on' }]],
    );
  }
}

export async function handleTelegramWebhook(request: Request): Promise<Response> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (!botToken) {
    return jsonResponse({ ok: false, error: 'TELEGRAM_BOT_TOKEN is not configured' }, 503);
  }

  const expectedSecret = deriveTelegramWebhookSecret(botToken);
  const receivedSecret = request.headers.get('x-telegram-bot-api-secret-token') || '';
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  const receivedBuf = Buffer.from(receivedSecret, 'utf8');
  if (
    expectedBuf.length !== receivedBuf.length ||
    !timingSafeEqual(expectedBuf, receivedBuf)
  ) {
    return jsonResponse({ ok: false }, 403);
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return jsonResponse({ ok: false }, 400);
  }

  const appOrigin = resolvePublicAppOrigin(request);

  try {
    if (update.callback_query) {
      const cb = update.callback_query;
      if (cb.data?.startsWith('sub_ok:')) {
        const requestId = cb.data.slice(7).trim();
        await handleAdminSubscriptionCallback(botToken, cb, 'approved', requestId);
        return jsonResponse({ ok: true });
      }
      if (cb.data?.startsWith('sub_no:')) {
        const requestId = cb.data.slice(7).trim();
        await handleAdminSubscriptionCallback(botToken, cb, 'rejected', requestId);
        return jsonResponse({ ok: true });
      }
      if (cb.data?.startsWith('adm_')) {
        await handleAdminPanelCallback(botToken, cb, appOrigin);
        return jsonResponse({ ok: true });
      }
      await answerTelegramCallbackQuery(botToken, cb.id);
      const cbChatId = cb.message?.chat?.id;
      if (cbChatId !== undefined) {
        if (cb.data === 'new_code') {
          await issueCodeForUser(botToken, cbChatId, cb.from, appOrigin);
        } else if (cb.data === 'rem_off') {
          await handleReminderCommandOrAction(botToken, cbChatId, cb.from, 'off');
        } else if (cb.data === 'rem_on') {
          await handleReminderCommandOrAction(botToken, cbChatId, cb.from, 'on');
        } else if (cb.data === 'weekly_off') {
          await handleWeeklyReportToggleCallback(botToken, cbChatId, cb.from, false);
        } else if (cb.data === 'weekly_on') {
          await handleWeeklyReportToggleCallback(botToken, cbChatId, cb.from, true);
        } else if (cb.data && /^rem_hr_(18|19|20|21)$/.test(cb.data)) {
          const hourVal = Number(cb.data.slice(-2));
          await handleReminderCommandOrAction(botToken, cbChatId, cb.from, 'hour', hourVal);
        }
      }
      return jsonResponse({ ok: true });
    }

    const msg = update.message;
    if (msg?.from && msg.chat && typeof msg.text === 'string') {
      if (msg.chat.type === 'private' || msg.chat.id > 0) {
        await syncPrivateTelegramChatId(msg.from, msg.chat.id);
      }
      const { command, arg } = parseCommandAndArg(msg.text);
      if (command === '/start' && arg.startsWith('auth_')) {
        const loginToken = arg.slice(5).trim();
        await handleDeepLinkLogin(botToken, msg.chat.id, msg.from, loginToken, appOrigin);
      } else if (command === '/start' && arg.startsWith('link_')) {
        const linkToken = arg.slice(5).trim();
        await handleDeepLinkReminderConnect(botToken, msg.chat.id, msg.from, linkToken, appOrigin);
      } else if (command === '/start') {
        await handlePlainStartCommand(botToken, msg.chat.id, msg.from, appOrigin);
      } else if (
        command === '/kod' ||
        command === '/code' ||
        command === '/login'
      ) {
        await issueCodeForUser(botToken, msg.chat.id, msg.from, appOrigin);
      } else if (command === '/id') {
        await handleIdCommand(botToken, msg.chat.id, msg.from);
      } else if (command === '/eslatma') {
        await handleReminderCommandOrAction(botToken, msg.chat.id, msg.from, 'status');
      } else if (command === '/eslatma_on') {
        await handleReminderCommandOrAction(botToken, msg.chat.id, msg.from, 'on');
      } else if (command === '/eslatma_off') {
        await handleReminderCommandOrAction(botToken, msg.chat.id, msg.from, 'off');
      } else if (command === '/admin') {
        if (!isAuthorizedTelegramAdmin(msg.from.id, msg.chat.id)) {
          await sendTelegramMessage(botToken, msg.chat.id, 'Bu buyruq faqat administrator uchun.');
        } else {
          await sendAdminMenuMessage(botToken, msg.chat.id, appOrigin);
        }
      } else if (
        command === '/promo' ||
        command === '/promo_off' ||
        command === '/promo_list' ||
        command === '/obuna'
      ) {
        await handleAdminPromoCommand(botToken, msg.chat.id, msg.from, command, arg);
      } else {
        await sendTelegramMessage(
          botToken,
          msg.chat.id,
          'ZukkoKids boti buyruqlari:\n• Saytdagi «Telegram orqali kirish» tugmasini bosing\n• /kod — bir martalik 6 xonali kod olish\n• /id — ZukkoKids hisob ID raqamini ko‘rish\n• /eslatma — kunlik mashq eslatmasini sozlash',
        );
      }
    }
  } catch (err) {
    console.error('Telegram webhook processing failed:', err instanceof Error ? err.message : 'err');
  }

  return jsonResponse({ ok: true });
}
