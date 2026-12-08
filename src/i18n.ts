// Every string the plugin shows or sends, in English, French and Japanese. The worker and the panel
// both read it, so it imports nothing: the panel loads modules without an extension, the worker with `.ts`.
import type { ItemStatus } from './protocol'

export type Language = 'en' | 'fr' | 'ja'

type Host = {
  document?: unknown
  navigator?: { language?: string }
  process?: { env?: Record<string, string | undefined> }
}

/** Maps a BCP-47 or POSIX locale tag to a supported language. */
export function languageFromLocale(locale: string): Language {
  const lower = locale.toLowerCase()
  if (lower.startsWith('fr')) return 'fr'
  if (lower.startsWith('ja')) return 'ja'
  return 'en'
}

/** The machine's language: the panel asks its page, the worker its runtime, then `LANG`. */
export function detectLanguage(): Language {
  const host = globalThis as Host
  let locale = ''
  if (host.document !== undefined) locale = host.navigator?.language ?? ''
  else {
    try {
      locale = Intl.DateTimeFormat().resolvedOptions().locale
    } catch {
      locale = ''
    }
    if (!locale || locale === 'und')
      locale = host.process?.env?.LC_ALL ?? host.process?.env?.LC_MESSAGES ?? host.process?.env?.LANG ?? ''
  }
  return languageFromLocale(locale)
}

let current: Language = detectLanguage()

export const language = (): Language => current

/** The language the person picked in the plugin's settings, or the machine's when they left it on auto. */
export function resolveLanguage(setting: unknown): Language {
  return setting === 'en' || setting === 'fr' || setting === 'ja' ? setting : detectLanguage()
}

/** Set from the plugin's Language setting, and by tests so they do not depend on the machine. */
export function setLanguage(next: Language): void {
  current = next
}

/** A day a relative word names, whatever language the bot wrote it in. */
export type RelativeDay = 'today' | 'tonight' | 'tomorrow' | 0 | 1 | 2 | 3 | 4 | 5 | 6

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

const enDate = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleDateString('en-US', options)
const enShortDate = (at: number) => enDate(at, { month: 'short', day: 'numeric' })

const en = {
  locale: 'en-US',
  status: {
    needs_you: 'Needs you',
    in_progress: 'In progress',
    waiting: 'Waiting',
    planned: 'Planned',
    done: 'Done',
    canceled: 'Canceled'
  } as Record<ItemStatus | 'done' | 'canceled', string>,
  updatesGroup: 'Updates',
  snoozedGroup: 'Snoozed',

  age: (count: number, unit: 'minute' | 'hour' | 'day') => `${count}${{ minute: 'm', hour: 'h', day: 'd' }[unit]}`,
  shortDate: enShortDate,
  dayLabel: (at: number) => enDate(at, { weekday: 'short', month: 'short', day: 'numeric' }),
  time: (at: number) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),

  deadlineOn: (_token: string, at: number) => enShortDate(at),
  overdueSince: (_token: string, at: number) => `Overdue since ${enShortDate(at)}`,
  dueToday: 'Today',
  relativeDay: (day: RelativeDay) =>
    typeof day === 'number'
      ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day]!
      : { today: 'Today', tonight: 'Tonight', tomorrow: 'Tomorrow' }[day],

  needYou: (count: number) => plural(count, '1 item needs you', `${count} items need you`),
  acrossBots: (count: number) => ` across ${count} bots`,
  forBot: (bot: string, text: string) => `${bot}: ${text}`,
  oldestFor: (age: string) => `Oldest one waiting for ${age}.`,
  oldestSince: (date: string) => `Oldest one waiting since ${date}.`,
  waitsOn: (note: string) => `Waiting on: ${note}`,
  more: (hidden: number) => `Show ${hidden} more`,
  pr: {
    failing: 'checks failing',
    running: 'checks running',
    passed: 'checks passed',
    open: 'open',
    draft: 'draft',
    merged: 'merged',
    closed: 'closed'
  },
  snooze: {
    tomorrow: 'tomorrow',
    monday: 'Monday',
    week: 'in a week',
    name: (day: number) => `Snooze until ${enDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}, 9 AM`,
    when: (day: number) => `${enDate(day, { weekday: 'short', month: 'short', day: 'numeric' })}, 9 AM`
  },

  cutAt: (count: number) => `cut off at ${count} items`,
  answerBody: (number: number, title: string, answers: readonly { question: string; reply: string }[]) =>
    [
      `Answer from your owner to item ${number} "${title}", sent from the Bot Inbox panel.`,
      '',
      ...answers.map((answer) =>
        answers.length > 1
          ? `- ${answer.question}\n  Answer: ${answer.reply}`
          : `Question: ${answer.question}\nAnswer: ${answer.reply}`
      ),
      '',
      `Carry on accordingly, then reply in this chat or update item ${number} with orca bot item comment or set.`
    ].join('\n'),
  answerSubject: (number: number) => `Your answer to item ${number}`,
  pickAnAnswer: 'Pick or write an answer',
  noLongerNeedsYou: 'This item no longer needs your answer',
  alreadyAnswered: (bot: string) => `You already answered; ${bot} has not read it yet`,
  chatGone: 'This chat is no longer open in Orca',
  readingYourAnswer: (bot: string, time: string) => `${bot} to read your answer, sent at ${time}`,
  unreadable: (bots: readonly string[]) =>
    bots.length === 1 ? `${bots[0]} unreadable` : `${bots.length} bots unreadable`,
  tooltipNothing: (missing: string) => `Bot Inbox: nothing needs you${missing}`,
  tooltipWaiting: (cards: string, bots: string, missing: string) => `Bot Inbox: ${cards}${bots}${missing}`,
  tooltipFailed: (reason: string) => `Bot Inbox: could not read the bots (${reason})`,
  notifyOne: (bot: string) => `${bot} needs you`,
  notifyMany: (count: number) => `${count} new items need you`,

  fields: { title: 'title', description: 'description', doneMeans: 'done criteria', status: 'status' } as Record<
    string,
    string
  >,
  movedAfterAnswer: (to: string) => `Moved to ${to} after your answer`,
  moved: (to: string) => `Moved to ${to}`,
  created: 'Item created',
  editedFields: (fields: string) => `Edited: ${fields}`,
  edited: 'Edited',

  panel: {
    title: 'Bot Inbox',
    filterByBot: 'Filter by bot or group',
    all: 'All',
    botTitle: (bot: string, needsYou: number, open: number, hasUnread = false) =>
      `${bot}: ${needsYou ? `${needsYou} ${plural(needsYou, 'needs', 'need')} you, ` : ''}${open} open${hasUnread ? ', unread' : ''}`,
    botLabel: (bot: string, needsYou: number, hasUnread = false) =>
      `${bot}${needsYou ? `, ${needsYou} ${plural(needsYou, 'needs', 'need')} you` : ''}${hasUnread ? ', unread' : ''}`,
    groupTitle: (group: string, members: readonly string[], needsYou: number, open: number) =>
      `${group} · ${members.join(', ')}\n${needsYou ? `${needsYou} ${plural(needsYou, 'needs', 'need')} you, ` : ''}${open} open`,
    groupLabel: (group: string, members: readonly string[], needsYou: number) =>
      `${group}, group of ${members.join(', ')}${needsYou ? `, ${needsYou} ${plural(needsYou, 'needs', 'need')} you` : ''}`,
    inGroup: (bot: string, group: string) => `${bot} in ${group}`,
    openGroupChat: (group: string) => `Open the ${group} conversation`,
    linkedPrs: 'Linked pull requests',
    prsHead: 'Pull requests',
    prsIn: (repo: string) => `Pull requests · ${repo}`,
    prNumber: (number: number) => `PR #${number}`,
    prNotRead: 'not read yet',
    morePrs: (count: number) => `${count} more pull request${count > 1 ? 's' : ''}`,
    openPr: (ref: string, state: string | null) => `Open pull request ${ref} on GitHub${state ? `, ${state}` : ''}`,
    snoozedBringBack: (day: string) => `Snoozed until ${day} · Bring back`,
    snoozedInOrca: (day: string) => `Snoozed in Orca until ${day}`,
    snoozedUntil: (day: string) => `Snoozed until ${day}`,
    snooze: 'Snooze',
    snoozeMenu: 'Snooze the item until',
    waitLine: {
      needsYou: 'needs your answer',
      update: 'shared an update',
      confirmWaiting: 'awaits your review',
      answered: 'has your answer, not read yet',
      waiting: 'is waiting',
      working: 'is working on it',
      planned: 'has it planned'
    },
    confirmWaiting: 'Needs review',
    confirmWaitingNote: 'Both bot and workers are stopped',
    notSent: 'The answer was not sent',
    send: (reply: string | null) => (reply ? `Send "${reply}"` : 'Send answer'),
    sending: 'Sending…',
    openChatOf: (bot: string) => `Open ${bot}'s chat`,
    openChat: 'Open chat',
    sentTo: (bot: string) => `Sent to ${bot}, who picks the item back up.`,
    loadingItem: 'Loading the item',
    unreadableContent: (reason: string) => `Could not read the item: ${reason}`,
    botAsks: 'What the bot asks you',
    itemStands: 'Where the item stands',
    suggested: 'Suggested answers',
    recommended: 'Suggested',
    moreReplies: (count: number) => `+ ${count} more ${plural(count, 'answer', 'answers')} in the chat`,
    ownAnswer: 'Other: your own answer',
    yourAnswer: 'Your answer',
    writeOwn: 'Other…',
    write: 'Write your answer…',
    freeAnswer: 'Free answer, in the chat',
    moreQuestions: (count: number) => `+ ${count} more ${plural(count, 'question', 'questions')} in the chat`,
    showLess: 'Show less',
    readMore: 'Read more',
    details: 'Details',
    history: 'History',
    older: (count: number) => `Show ${count} older`,
    you: 'You',
    unreadChat: 'Unread messages in chat',
    unreadPrefix: 'Unread, ',
    prOf: (ref: string, label: string) => `${ref}: ${label}`,
    undoTitle: (reply: string) => `Undo sending "${reply}" (4s)`,
    undoLabel: (reply: string) => `Undo sending ${reply}`,
    undo: 'Undo',
    change: 'Change',
    answersLeave: 'Your answers leave in a few seconds',
    sendNow: 'Send now',
    sendAgain: 'Send again',
    answeredMark: '(answered)',
    answerLeaves: (reply: string) => `"${reply}" leaves in a few seconds`,
    sendingNow: 'Sending',
    sentShort: (bot: string) => `Sent to ${bot}`,
    replyTip: (reply: string, bot: string) => `Reply "${reply}" to ${bot}`,
    replyLabel: (reply: string, bot: string) => `Reply ${reply} to ${bot}`,
    snoozeTomorrowKey: 'Snooze until tomorrow, 9 AM (R)',
    snoozeTomorrow: 'Snooze until tomorrow, 9 AM',
    quickSent: (reply: string, bot: string, number: number, group: string) =>
      `"${reply}" sent to ${bot}. Item ${number} moves to ${group}.`,
    chatNotOpened: 'The chat could not be opened',
    itemNotOpened: 'Could not open this item in Home',
    openInHome: 'Open in Home',
    refresh: 'Refresh',
    readFailed: 'The items could not be read.',
    reading: 'Reading the items…',
    cannotRead: 'Could not read',
    nothingFor: (bot: string) => `${bot}: nothing needs you`,
    nothing: 'Nothing needs you',
    unread: (count: number) => `${count} unread`,
    carryOn: 'The bots carry on; their next request lands here.',
    partial: 'Some bots could not be read',
    failure: (bot: string, reason: string) => `${bot}: ${reason}`,
    refreshFailed: 'Last refresh failed',
    noneFiltered: 'No items for this filter',
    pickOther: 'Pick another bot.',
    keysTitle: 'Keyboard shortcuts',
    keys: {
      move: 'next, previous item',
      send: 'send the recommended answer',
      pick: 'answer the open question',
      fold: 'expand, collapse',
      snooze: 'snooze until tomorrow, 9 AM',
      chat: "open the bot's chat",
      help: 'show or hide this help'
    }
  }
}

export type Strings = typeof en

const frDate = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleDateString('fr-FR', options)

const FRENCH_MONTH =
  /janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre/iu

const frShortDate = (at: number) => frDate(at, { day: '2-digit', month: '2-digit' })
/** A date the bot wrote in French is shown as written; one written in English as a French day. */
const frToken = (token: string, at: number) =>
  /\p{L}/u.test(token) && !FRENCH_MONTH.test(token) ? frShortDate(at) : token

const fr: Strings = {
  locale: 'fr-FR',
  status: {
    needs_you: 'Besoin de toi',
    in_progress: 'En cours',
    waiting: 'En attente',
    planned: 'Prévu',
    done: 'Terminée',
    canceled: 'Annulée'
  },
  updatesGroup: 'Mises à jour',
  snoozedGroup: 'Reportées',

  age: (count, unit) => `${count} ${{ minute: 'min', hour: 'h', day: 'j' }[unit]}`,
  shortDate: frShortDate,
  dayLabel: (at) => frDate(at, { weekday: 'short', day: '2-digit', month: '2-digit' }),
  time: (at) => new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),

  deadlineOn: (token, at) => `Le ${frToken(token, at)}`,
  overdueSince: (token, at) => `Dépassée le ${frToken(token, at)}`,
  dueToday: "Aujourd'hui",
  relativeDay: (day) =>
    typeof day === 'number'
      ? ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'][day]!
      : { today: "Aujourd'hui", tonight: 'Ce soir', tomorrow: 'Demain' }[day],

  needYou: (count) => plural(count, "1 carte t'attend", `${count} cartes t'attendent`),
  acrossBots: (count) => ` chez ${count} bots`,
  forBot: (bot, text) => `${bot} : ${text}`,
  oldestFor: (age) => `La plus ancienne depuis ${age}.`,
  oldestSince: (date) => `La plus ancienne depuis le ${date}.`,
  waitsOn: (note) => `Attend : ${note}`,
  more: (hidden) => (hidden === 1 ? "Voir l'autre carte" : `Voir les ${hidden} autres`),
  pr: {
    failing: 'checks en échec',
    running: 'checks en cours',
    passed: 'checks OK',
    open: 'ouverte',
    draft: 'brouillon',
    merged: 'mergée',
    closed: 'fermée'
  },
  snooze: {
    tomorrow: 'demain',
    monday: 'lundi',
    week: 'dans une semaine',
    name: (day) => `Reporter à ${frDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}, 9 h`,
    when: (day) => `${frDate(day, { weekday: 'short', day: 'numeric', month: 'short' })}, 9 h`
  },

  cutAt: (count) => `coupé à ${count} cartes`,
  answerBody: (number, title, answers) =>
    [
      `Réponse de ton propriétaire à la carte ${number} « ${title} », envoyée depuis le panneau Bot Inbox.`,
      '',
      ...answers.map((answer) =>
        answers.length > 1
          ? `- ${answer.question}\n  Réponse : ${answer.reply}`
          : `Question : ${answer.question}\nRéponse : ${answer.reply}`
      ),
      '',
      `Continue en conséquence, puis réponds dans ce chat ou mets la carte ${number} à jour avec orca bot item comment ou set.`
    ].join('\n'),
  answerSubject: (number) => `Ta réponse à la carte ${number}`,
  pickAnAnswer: 'Choisis ou écris une réponse',
  noLongerNeedsYou: "La carte n'attend plus ta réponse",
  alreadyAnswered: (bot) => `Tu as déjà répondu ; ${bot} ne l'a pas encore lu`,
  chatGone: "Ce chat n'est plus ouvert dans Orca",
  readingYourAnswer: (bot, time) => `que ${bot} lise ta réponse, envoyée à ${time}`,
  unreadable: (bots) => (bots.length === 1 ? `${bots[0]} illisible` : `${bots.length} bots illisibles`),
  tooltipNothing: (missing) => `Bot Inbox : rien ne t'attend${missing}`,
  tooltipWaiting: (cards, bots, missing) => `Bot Inbox : ${cards}${bots}${missing}`,
  tooltipFailed: (reason) => `Bot Inbox : lecture impossible (${reason})`,
  notifyOne: (bot) => `${bot} a besoin de toi`,
  notifyMany: (count) => `${count} nouvelles cartes t'attendent`,

  fields: { title: 'titre', description: 'description', doneMeans: 'critère de fin', status: 'statut' },
  movedAfterAnswer: (to) => `Passée en ${to} après ta réponse`,
  moved: (to) => `Passée en ${to}`,
  created: 'Carte créée',
  editedFields: (fields) => `Modifiée : ${fields}`,
  edited: 'Modifiée',

  panel: {
    title: 'Bot Inbox',
    filterByBot: 'Filtrer par bot ou groupe',
    all: 'Tous',
    botTitle: (bot, needsYou, open, hasUnread = false) =>
      `${bot} : ${needsYou ? `${needsYou} t'attendent, ` : ''}${open} ouvertes${hasUnread ? ', non lu' : ''}`,
    botLabel: (bot, needsYou, hasUnread = false) =>
      `${bot}${needsYou ? `, ${needsYou} t'attendent` : ''}${hasUnread ? ', non lu' : ''}`,
    groupTitle: (group, members, needsYou, open) =>
      `${group} · ${members.join(', ')}\n${needsYou ? `${needsYou} t'attendent, ` : ''}${open} ouvertes`,
    groupLabel: (group, members, needsYou) =>
      `${group}, groupe de ${members.join(', ')}${needsYou ? `, ${needsYou} t'attendent` : ''}`,
    inGroup: (bot, group) => `${bot} dans ${group}`,
    openGroupChat: (group) => `Ouvrir la conversation de ${group}`,
    linkedPrs: 'Pull requests liées',
    prsHead: 'Pull requests',
    prsIn: (repo) => `Pull requests · ${repo}`,
    prNumber: (number) => `PR #${number}`,
    prNotRead: 'pas encore lue',
    morePrs: (count) => `${count} autre${count > 1 ? 's' : ''} PR`,
    openPr: (ref, state) => `Ouvrir sur GitHub la PR ${ref}${state ? `, ${state}` : ''}`,
    snoozedBringBack: (day) => `Reportée au ${day} · Remettre`,
    snoozedInOrca: (day) => `Reportée dans Orca au ${day}`,
    snoozedUntil: (day) => `Reportée au ${day}`,
    snooze: 'Reporter',
    snoozeMenu: "Reporter la carte jusqu'à",
    waitLine: {
      needsYou: 'attend ta réponse',
      update: 'a partagé une mise à jour',
      confirmWaiting: 'attend ta vérification',
      answered: 'a ta réponse, pas encore lue',
      waiting: 'attend',
      working: 'y travaille',
      planned: "l'a prévue"
    },
    confirmWaiting: 'À vérifier',
    confirmWaitingNote: 'Bot et workers à l’arrêt',
    notSent: "La réponse n'est pas partie",
    send: (reply) => `Envoyer ${reply ? `« ${reply} »` : 'la réponse'}`,
    sending: 'Envoi…',
    openChatOf: (bot) => `Ouvrir le chat de ${bot}`,
    openChat: 'Ouvrir le chat',
    sentTo: (bot) => `Envoyée à ${bot}, qui reprend la carte.`,
    loadingItem: 'Lecture de la carte',
    unreadableContent: (reason) => `Contenu illisible : ${reason}`,
    botAsks: 'Ce que le bot te demande',
    itemStands: 'Où en est la carte',
    suggested: 'Réponses proposées',
    recommended: 'Suggérée',
    moreReplies: (count) => `+ ${count} autres réponses dans le chat`,
    ownAnswer: 'Autre : ta propre réponse',
    yourAnswer: 'Ta réponse',
    writeOwn: 'Autre…',
    write: 'Écris ta réponse…',
    freeAnswer: 'Réponse libre, dans le chat',
    moreQuestions: (count) => `+ ${count} autres questions dans le chat`,
    showLess: 'Réduire',
    readMore: 'Lire la suite',
    details: 'Détail',
    history: 'Historique',
    older: (count) => `Voir les ${count} plus anciens`,
    you: 'Toi',
    unreadChat: 'Messages non lus dans le chat',
    unreadPrefix: 'Non lu, ',
    prOf: (ref, label) => `${ref} : ${label}`,
    undoTitle: (reply) => `Annuler l'envoi de « ${reply} » (4 s)`,
    undoLabel: (reply) => `Annuler l'envoi de ${reply}`,
    undo: 'Annuler',
    change: 'Changer',
    answersLeave: 'Tes réponses partent dans quelques secondes',
    sendNow: 'Envoyer maintenant',
    sendAgain: 'Renvoyer',
    answeredMark: '(répondu)',
    answerLeaves: (reply) => `« ${reply} » part dans quelques secondes`,
    sendingNow: 'Envoi en cours',
    sentShort: (bot) => `Envoyée à ${bot}`,
    replyTip: (reply, bot) => `Répondre « ${reply} » à ${bot}`,
    replyLabel: (reply, bot) => `Répondre ${reply} à ${bot}`,
    snoozeTomorrowKey: 'Reporter à demain, 9 h (R)',
    snoozeTomorrow: 'Reporter à demain, 9 h',
    quickSent: (reply, bot, number, group) => `« ${reply} » envoyé à ${bot}. La carte ${number} passe ${group}.`,
    chatNotOpened: "Le chat n'a pas pu être ouvert",
    itemNotOpened: "La carte n'a pas pu être ouverte dans Accueil",
    openInHome: 'Ouvrir dans Accueil',
    refresh: 'Rafraîchir',
    readFailed: "Les cartes n'ont pas pu être lues.",
    reading: 'Lecture des cartes…',
    cannotRead: 'Lecture impossible',
    nothingFor: (bot) => `${bot} : rien ne t'attend`,
    nothing: "Rien ne t'attend",
    unread: (count) => (count === 1 ? '1 non lue' : `${count} non lues`),
    carryOn: 'Les bots continuent ; leur prochaine demande arrive ici.',
    partial: 'Lecture incomplète',
    failure: (bot, reason) => `${bot} : ${reason}`,
    refreshFailed: 'Dernier rafraîchissement en échec',
    noneFiltered: 'Aucune carte pour ce filtre',
    pickOther: 'Choisis un autre bot ou un autre projet.',
    keysTitle: 'Raccourcis clavier',
    keys: {
      move: 'carte suivante, précédente',
      send: 'envoyer la réponse conseillée',
      pick: 'répondre à la question ouverte',
      fold: 'déplier, replier',
      snooze: 'reporter à demain, 9 h',
      chat: 'ouvrir le chat du bot',
      help: 'afficher ou masquer cette aide'
    }
  }
}

/** The strings of the language in use, read at each call so a test can switch it. */
const jaDate = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleDateString('ja-JP', options)
const jaShortDate = (at: number) => jaDate(at, { month: 'numeric', day: 'numeric' })

const ja: Strings = {
  locale: 'ja-JP',
  status: {
    needs_you: '要対応',
    in_progress: '進行中',
    waiting: '待機中',
    planned: '予定',
    done: '完了',
    canceled: 'キャンセル'
  },
  updatesGroup: '確認・報告',
  snoozedGroup: 'スヌーズ中',

  age: (count, unit) => `${count}${{ minute: '分', hour: '時間', day: '日' }[unit]}`,
  shortDate: jaShortDate,
  dayLabel: (at) => jaDate(at, { month: 'numeric', day: 'numeric', weekday: 'short' }),
  time: (at) => new Date(at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),

  deadlineOn: (_token, at) => jaShortDate(at),
  overdueSince: (_token, at) => `期限超過 ${jaShortDate(at)}`,
  dueToday: '今日',
  relativeDay: (day) =>
    typeof day === 'number'
      ? ['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'][day]!
      : { today: '今日', tonight: '今夜', tomorrow: '明日' }[day],

  needYou: (count) => `要対応 ${count}件`,
  acrossBots: (count) => `（${count}つのBot）`,
  forBot: (bot, text) => `${bot}: ${text}`,
  oldestFor: (age) => `最も古い待機は${age}前から。`,
  oldestSince: (date) => `最も古い待機は${date}から。`,
  waitsOn: (note) => `待機中: ${note}`,
  more: (hidden) => `ほか ${hidden}件を表示`,
  pr: {
    failing: 'チェック失敗',
    running: 'チェック中',
    passed: 'チェック通過',
    open: 'オープン',
    draft: 'ドラフト',
    merged: 'マージ済み',
    closed: 'クローズ'
  },
  snooze: {
    tomorrow: '明日',
    monday: '月曜日',
    week: '1週間後',
    name: (day) => `${jaDate(day, { month: 'long', day: 'numeric', weekday: 'short' })} 9:00までスヌーズ`,
    when: (day) => `${jaDate(day, { month: 'numeric', day: 'numeric', weekday: 'short' })} 9:00`
  },

  cutAt: (count) => `${count}件で打ち切り`,
  answerBody: (number, title, answers) =>
    [
      `Bot Inboxパネルから送信された、項目 ${number}「${title}」に対するオーナーの回答です。`,
      '',
      ...answers.map((answer) =>
        answers.length > 1
          ? `- ${answer.question}\n  回答: ${answer.reply}`
          : `質問: ${answer.question}\n回答: ${answer.reply}`
      ),
      '',
      `この回答に沿って作業を続け、このチャットで返信するか、orca bot item comment または set で項目 ${number} を更新してください。`
    ].join('\n'),
  answerSubject: (number) => `項目 ${number} への回答`,
  pickAnAnswer: '回答を選択または入力してください',
  noLongerNeedsYou: 'この項目はすでに回答待ちではありません',
  alreadyAnswered: (bot) => `回答済みです（${bot}はまだ確認していません）`,
  chatGone: 'このチャットは現在 Orca で開かれていません',
  readingYourAnswer: (bot, time) => `${time}に送信した回答を${bot}が確認するのを待っています`,
  unreadable: (bots) => (bots.length === 1 ? `${bots[0]}を読み取れません` : `${bots.length}つのBotを読み取れません`),
  tooltipNothing: (missing) => `Bot Inbox: 対応待ちはありません${missing}`,
  tooltipWaiting: (cards, bots, missing) => `Bot Inbox: ${cards}${bots}${missing}`,
  tooltipFailed: (reason) => `Bot Inbox: Botを読み取れませんでした（${reason}）`,
  notifyOne: (bot) => `${bot}が回答を待っています`,
  notifyMany: (count) => `新しく${count}件の要対応があります`,

  fields: { title: 'タイトル', description: '説明', doneMeans: '完了条件', status: 'ステータス' },
  movedAfterAnswer: (to) => `回答後に「${to}」へ移動`,
  moved: (to) => `「${to}」へ移動`,
  created: '項目を作成',
  editedFields: (fields) => `編集: ${fields}`,
  edited: '編集',

  panel: {
    title: 'Bot Inbox',
    filterByBot: 'Botまたはグループで絞り込み',
    all: 'すべて',
    botTitle: (bot, needsYou, open, hasUnread = false) =>
      `${bot}: ${needsYou ? `要対応 ${needsYou}件、` : ''}オープン ${open}件${hasUnread ? '、未読あり' : ''}`,
    botLabel: (bot, needsYou, hasUnread = false) =>
      `${bot}${needsYou ? `、要対応 ${needsYou}件` : ''}${hasUnread ? '、未読あり' : ''}`,
    groupTitle: (group, members, needsYou, open) =>
      `${group} · ${members.join('、')}
${needsYou ? `要対応 ${needsYou}件、` : ''}オープン ${open}件`,
    groupLabel: (group, members, needsYou) =>
      `${group}（グループ: ${members.join('、')}）${needsYou ? `、要対応 ${needsYou}件` : ''}`,
    inGroup: (bot, group) => `${group}の${bot}`,
    openGroupChat: (group) => `${group}の会話を開く`,
    linkedPrs: '関連プルリクエスト',
    prsHead: 'プルリクエスト',
    prsIn: (repo) => `プルリクエスト · ${repo}`,
    prNumber: (number) => `PR #${number}`,
    prNotRead: '未取得',
    morePrs: (count) => `ほか${count}件のプルリクエスト`,
    openPr: (ref, state) => `GitHubでプルリクエスト ${ref} を開く${state ? `（${state}）` : ''}`,
    snoozedBringBack: (day) => `${day}までスヌーズ中 · 解除`,
    snoozedInOrca: (day) => `Orcaで${day}までスヌーズ中`,
    snoozedUntil: (day) => `${day}までスヌーズ`,
    snooze: 'スヌーズ',
    snoozeMenu: 'スヌーズ期限を選択',
    waitLine: {
      needsYou: 'が回答を待っています',
      update: 'から確認・報告があります',
      confirmWaiting: 'は確認待ちです',
      answered: 'は回答を受け取りましたが未読です',
      waiting: 'は待機中です',
      working: 'が作業中です',
      planned: 'が予定しています'
    },
    confirmWaiting: '確認待ち',
    confirmWaitingNote: 'Bot・ワーカーともに停止中',
    notSent: '回答を送信できませんでした',
    send: (reply) => (reply ? `「${reply}」を送信` : '回答を送信'),
    sending: '送信中…',
    openChatOf: (bot) => `${bot}のチャットを開く`,
    openChat: 'チャットを開く',
    sentTo: (bot) => `${bot}に送信しました。作業を再開します。`,
    loadingItem: '項目を読み込んでいます',
    unreadableContent: (reason) => `項目を読み取れませんでした: ${reason}`,
    botAsks: 'Botからの質問',
    itemStands: '項目の状況',
    suggested: '回答候補',
    recommended: 'おすすめ',
    moreReplies: (count) => `チャットにほか${count}件の候補があります`,
    ownAnswer: 'その他: 自由入力で回答',
    yourAnswer: 'あなたの回答',
    writeOwn: 'その他…',
    write: '回答を入力…',
    freeAnswer: '自由回答はチャットで行ってください',
    moreQuestions: (count) => `チャットにほか${count}件の質問があります`,
    showLess: '折りたたむ',
    readMore: '続きを読む',
    details: '詳細',
    history: '履歴',
    older: (count) => `さらに${count}件を表示`,
    you: 'あなた',
    unreadChat: 'チャットに未読メッセージあり',
    unreadPrefix: '未読、',
    prOf: (ref, label) => `${ref}: ${label}`,
    undoTitle: (reply) => `「${reply}」の送信を取り消す（4秒）`,
    undoLabel: (reply) => `「${reply}」の送信を取り消す`,
    undo: '取り消す',
    change: '変更',
    answersLeave: '数秒後に回答を送信します',
    sendNow: '今すぐ送信',
    sendAgain: '再送信',
    answeredMark: '（回答済み）',
    answerLeaves: (reply) => `数秒後に「${reply}」を送信します`,
    sendingNow: '送信中',
    sentShort: (bot) => `${bot}に送信済み`,
    replyTip: (reply, bot) => `${bot}に「${reply}」と返信`,
    replyLabel: (reply, bot) => `${bot}に「${reply}」と返信`,
    snoozeTomorrowKey: '明日 9:00までスヌーズ (R)',
    snoozeTomorrow: '明日 9:00までスヌーズ',
    quickSent: (reply, bot, number, group) =>
      `${bot}に「${reply}」を送信しました。項目 ${number} は「${group}」へ移動します。`,
    chatNotOpened: 'チャットを開けませんでした',
    itemNotOpened: 'ホームタブでこの項目を開けませんでした',
    openInHome: 'ホームで開く',
    refresh: '更新',
    readFailed: '項目を読み取れませんでした。',
    reading: '項目を読み込んでいます…',
    cannotRead: '読み取り失敗',
    nothingFor: (bot) => `${bot}: 対応待ちはありません`,
    nothing: '対応待ちはありません',
    unread: (count) => `未読 ${count}件`,
    carryOn: 'Botは作業を継続しています。次の依頼が届くとここに表示されます。',
    partial: '一部のBotを読み取れませんでした',
    failure: (bot, reason) => `${bot}: ${reason}`,
    refreshFailed: '最新の更新に失敗しました',
    noneFiltered: '条件に一致する項目がありません',
    pickOther: '別のBotを選択してください。',
    keysTitle: 'キーボードショートカット',
    keys: {
      move: '次・前の項目へ移動',
      send: '推奨の回答を送信',
      pick: '開いている質問に回答',
      fold: '展開・折りたたみ',
      snooze: '明日 9:00までスヌーズ',
      chat: 'Botのチャットを開く',
      help: 'このヘルプを表示・非表示'
    }
  }
}

const TABLES: Record<Language, Strings> = { en, fr, ja }

export const t = (): Strings => TABLES[current]
