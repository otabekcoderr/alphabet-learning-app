import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { handleAdminArticlesMutation } from '../../../api/_lib/admin';
import { isAuthorizedAdminTelegramUserId } from '../../../api/_lib/subscription';
import { buildAdminMenuKeyboard } from '../../../api/_lib/telegramWebhookHandler';
import { isAdminPath, slugifyUzbekTitle } from '../admin';

const ROOT = path.resolve(__dirname, '../../..');

describe('Admin authorization, CSRF protection & Telegram /admin menu', () => {
  it('strictly authorizes only positive admin Telegram user IDs', () => {
    expect(isAuthorizedAdminTelegramUserId('7746735371')).toBe(true);
    expect(isAuthorizedAdminTelegramUserId(7746735371)).toBe(true);
    expect(isAuthorizedAdminTelegramUserId('123456789')).toBe(false);
    expect(isAuthorizedAdminTelegramUserId('-100123456789')).toBe(false);
    expect(isAuthorizedAdminTelegramUserId(null)).toBe(false);
    expect(isAuthorizedAdminTelegramUserId('')).toBe(false);
  });

  it('builds Telegram /admin inline keyboard with stats, promos, pending receipts, and WebApp button', () => {
    const kb = buildAdminMenuKeyboard('https://www.zukkokids.uz');
    const flat = kb.flat();
    expect(flat.some((b) => b.callback_data === 'adm_stats')).toBe(true);
    expect(flat.some((b) => b.callback_data === 'adm_promos')).toBe(true);
    expect(flat.some((b) => b.callback_data === 'adm_pending')).toBe(true);
    expect(flat.some((b) => b.web_app?.url === 'https://www.zukkokids.uz/admin')).toBe(true);
  });

  it('blocks cross-origin mutating requests to /api/admin/articles with 403', async () => {
    const req = new Request('https://www.zukkokids.uz/api/state?action=admin-articles', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: 'Test' }),
    });
    const res = await handleAdminArticlesMutation(req);
    expect(res.status).toBe(403);
  });

  it('detects /admin route and slugifies Uzbek titles cleanly', () => {
    expect(isAdminPath('/admin')).toBe(true);
    expect(isAdminPath('/admin/')).toBe(true);
    expect(isAdminPath('/maqolalar')).toBe(false);
    expect(slugifyUzbekTitle('O‘qishni 5 qadamda o‘rganamiz!')).toBe('oqishni-5-qadamda-organamiz');
  });

  it('keeps ChildHome.tsx completely free of /maqolalar and /admin links', () => {
    const childHomeSrc = fs.readFileSync(path.join(ROOT, 'src/components/ChildHome.tsx'), 'utf8');
    expect(childHomeSrc).not.toContain('/maqolalar');
    expect(childHomeSrc).not.toContain('/admin');
    expect(childHomeSrc).not.toContain('ArticlesScreen');
    expect(childHomeSrc).not.toContain('AdminScreen');
  });
});
