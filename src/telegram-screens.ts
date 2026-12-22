import type { AuthManager } from './auth';
import type { FileRepository } from './db/files';
import { InputError } from './store';

type ButtonStyle = 'primary' | 'success' | 'danger';
type Button = { text: string; style?: ButtonStyle } & (
  { callback_data: string } | { copy_text: { text: string } }
);
const button = (text: string, callback_data: string, style?: ButtonStyle): Button => ({
  text,
  callback_data,
  style,
});
const presetAmounts = ['0', '10', '50', '100', '500', '1000'];
const filters = ['all', 'active', 'pending', 'disabled'] as const;
export type Filter = (typeof filters)[number];
const labels = { all: 'All', active: 'Active', pending: 'Pending', disabled: 'Disabled' };
const filterSuffix = (filter: Filter) => (filter === 'all' ? '' : '|' + filter);
export const html = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function dateTime(ms: number) {
  const fallback = new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  return `<tg-time unix="${Math.floor(ms / 1000)}" format="Dt">${fallback}</tg-time>`;
}
type Account = ReturnType<AuthManager['list']>[number];
function accountStatus(account: Account, now: number) {
  if (account.status === 'active') return '🟢 Active';
  if (account.status === 'disabled') return '⛔ Disabled';
  if (!account.expiresAt) return '⚪ Invite revoked';
  if (account.expiresAt <= now) return '⌛ Invite expired';
  return '🟡 Invited';
}

export type LimitPrompt = { action: 'quota' | 'filelimit'; userId: string; filter: Filter };
export type Reply = {
  text: string;
  buttons?: Button[][];
  confirmation?: string;
  backup?: boolean;
  prompt?: LimitPrompt;
};

export function customAmount(prompt: LimitPrompt, error?: string): Reply {
  const title = prompt.action === 'quota' ? 'Custom file quota' : 'Custom file size limit';
  return {
    prompt,
    text: [
      `<b>${title}</b>\n<code>${prompt.userId}</code>`,
      error
        ? html(error)
        : 'Reply with a whole number of MB' + (prompt.action === 'filelimit' ? ' (0–1,000).' : '.'),
      'Zero pauses new uploads.',
    ].join('\n\n'),
  };
}

export function navigation(list = 'list:0'): Button[][] {
  return [[button('Accounts', list), button('Main menu', 'home')]];
}

export function receiptButtons(userId?: string): Button[][] {
  return [
    ...(userId ? [[button('Account details', 'open:account:' + userId)]] : []),
    [button('Accounts', 'open:list:0'), button('Main menu', 'open:home')],
  ];
}

export function helpScreen(): Reply {
  return {
    text: [
      '<b>Taskpath admin · Help</b>',
      '',
      '<b>Accounts</b>',
      '/start — dashboard',
      '/list — browse accounts',
      '/invite — create a setup link',
      '',
      '<b>Account actions</b>',
      '<code>/reinvite USER_ID</code> — replace a link',
      '<code>/revoke USER_ID</code> — revoke a link',
      '<code>/disable USER_ID</code> — review and confirm',
      '',
      '<b>Storage</b>',
      '<code>/quota USER_ID</code> — total quota',
      '<code>/filelimit USER_ID</code> — per-file limit',
      'Append a whole MB amount or <code>default</code> to change it.',
      '/backup — download the database',
    ].join('\n'),
    buttons: navigation(),
  };
}

export function invitationReceipt(userId: string, url: string, expiresAt: number): Reply {
  const buttons = receiptButtons(userId);
  if (url.length <= 256)
    buttons.unshift([{ text: 'Copy setup link', copy_text: { text: url }, style: 'primary' }]);
  return {
    text: `<b>Invitation ready</b>\n<code>${userId}</code>\n\nShare this link with the recipient (one use, 24 hours).\n<code>${html(url)}</code>\n\nExpires · ${dateTime(expiresAt)}`,
    buttons,
  };
}

export function disablePrompt(userId: string, nonce: string): Reply {
  return {
    text: `<b>Disable this account?</b>\n<code>${userId}</code>\n\nAll sessions will close. Encrypted data is retained.\nConfirm within five minutes.`,
    confirmation: nonce,
    buttons: [
      [
        button('Confirm disable', `confirm:${nonce}`, 'danger'),
        { text: 'Cancel', callback_data: `cancel:${nonce}` },
      ],
    ],
  };
}

export class AdminScreens {
  constructor(
    private auth: Pick<AuthManager, 'list'>,
    private files: Pick<FileRepository, 'quota' | 'quotaInfo' | 'fileLimitInfo'>,
    private now: () => number,
  ) {}

  menu(): Reply {
    const counts = { active: 0, pending: 0, disabled: 0 };
    const rows = this.auth.list();
    for (const row of rows) counts[row.status]++;
    const summary = rows.length
      ? `<b>${rows.length}</b> ${rows.length === 1 ? 'account' : 'accounts'}\n🟢 ${counts.active} active  ·  🟡 ${counts.pending} pending  ·  ⛔ ${counts.disabled} disabled`
      : 'Invite someone to create the first account.';
    return {
      text: `<b>Taskpath admin</b>\n\n${summary}`,
      buttons: [
        [button('Invite', 'invite', 'success'), button('Accounts', 'list:0', 'primary')],
        [button('Database backup', 'backup'), button('Help', 'help')],
      ],
    };
  }

  accounts(page: number, filter: Filter): Reply {
    const rows = this.auth.list().filter((r) => filter === 'all' || r.status === filter);
    const pages = Math.max(1, Math.ceil(rows.length / 10));
    page = Math.min(page, pages - 1);
    const suffix = filterSuffix(filter);
    const buttons: Button[][] = [
      filters.map((f) =>
        button(
          (f === filter ? '✓ ' : '') + labels[f],
          'list:0' + filterSuffix(f),
          f === filter ? 'primary' : undefined,
        ),
      ),
    ];
    for (const row of rows.slice(page * 10, page * 10 + 10)) {
      buttons.push([
        button(
          `${accountStatus(row, this.now())} · …${row.userId.slice(-10)}`,
          `account:${row.userId}${suffix}`,
        ),
      ]);
    }
    const nav: Button[] = [];
    if (page > 0) nav.push(button('‹ Previous', `list:${page - 1}${suffix}`));
    if (page + 1 < pages) nav.push(button('Next ›', `list:${page + 1}${suffix}`));
    if (nav.length) buttons.push(nav);
    buttons.push([button('Invite', 'invite', 'success'), button('Main menu', 'home')]);
    const empty = filter === 'all' ? 'No accounts.' : `No ${filter} accounts.`;
    const summary = rows.length
      ? `${labels[filter]} · ${rows.length} ${rows.length === 1 ? 'account' : 'accounts'} · Page ${page + 1} of ${pages}`
      : empty;
    return {
      text: `<b>Accounts</b>\n${summary}`,
      buttons,
    };
  }

  account(userId: string, filter: Filter): Reply {
    const rows = this.auth.list();
    const row = rows.find((account) => account.userId === userId);
    if (!row) throw new InputError('Account not found.');
    const visible = rows.filter((r) => filter === 'all' || r.status === filter);
    const page = Math.floor(Math.max(0, visible.indexOf(row)) / 10);
    const suffix = filterSuffix(filter);
    const buttons: Button[][] = [];
    if (row.status === 'pending') {
      const actions = [button('New setup link', `reinvite:${userId}`, 'success')];
      if (row.expiresAt && row.expiresAt > this.now())
        actions.push(button('Revoke invite', `revoke:${userId}`));
      buttons.push(actions);
    }
    buttons.push([
      button('File quota', `quota:${userId}${suffix}`),
      button('File size limit', `filelimit:${userId}${suffix}`),
    ]);
    if (row.status !== 'disabled') buttons.push([button('Disable account', `disable:${userId}`)]);
    buttons.push(...navigation(`list:${page}${suffix}`));
    return {
      text: [
        `<b>Account details</b>\n${accountStatus(row, this.now())}\n<code>${userId}</code>`,
        `Created · ${dateTime(row.createdAt)}` +
          (row.expiresAt ? `\nInvite expiry · ${dateTime(row.expiresAt)}` : ''),
        '<b>Storage</b>\n' + this.storage(userId).text,
      ].join('\n\n'),
      buttons,
    };
  }

  private storage(userId: string) {
    const quota = this.files.quotaInfo(userId),
      limit = this.files.fileLimitInfo(userId);
    const used = (quota.usedBytes / 1_000_000).toLocaleString('en', { maximumFractionDigits: 6 });
    return {
      quota,
      limit,
      text: `Files: ${used} / ${quota.quotaBytes / 1_000_000} MB (${quota.inherited ? 'server default' : 'custom quota'})\nPer file: ${limit.fileLimitBytes / 1_000_000} MB (${limit.inherited ? 'default' : 'custom limit'})`,
    };
  }

  storageLimit({ userId, action, filter }: LimitPrompt, saved = false): Reply {
    if (!this.auth.list().some((row) => row.userId === userId))
      throw new InputError('Account not found.');
    const perFile = action === 'filelimit';
    const { quota, limit, text } = this.storage(userId);
    const inherited = perFile ? limit.inherited : quota.inherited;
    const amount = String((perFile ? limit.fileLimitBytes : quota.quotaBytes) / 1_000_000);
    const selected = inherited ? 'default' : presetAmounts.includes(amount) ? amount : 'custom';
    const suffix = filterSuffix(filter);
    const preset = (value: string, label: string) =>
      button(
        selected === value ? '✓ ' + label : label,
        `${action}:${userId}:${value}${suffix}`,
        selected === value ? 'primary' : undefined,
      );
    return {
      text: `<b>${perFile ? 'File size limit' : 'File quota'}</b>\n<code>${userId}</code>\n\n${text}\n\n${saved ? '✓ Setting saved.\n' : ''}Zero pauses new uploads. Existing files stay available.`,
      buttons: [
        presetAmounts.slice(0, 3).map((v) => preset(v, v + ' MB')),
        presetAmounts.slice(3).map((v) => preset(v, v + ' MB')),
        [
          preset('default', `Default · ${perFile ? '10' : this.files.quota / 1_000_000} MB`),
          preset('custom', selected === 'custom' ? `Custom · ${amount} MB` : 'Custom amount…'),
        ],
        [button('‹ Account details', `account:${userId}${suffix}`), button('Main menu', 'home')],
      ],
    };
  }
}
