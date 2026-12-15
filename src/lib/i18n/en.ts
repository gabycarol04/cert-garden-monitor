import type { Dictionary } from './es';

/** English texts (Requirement 13). Must have the same keys as es.ts. */
export const en: Dictionary = {
  locale: 'en',
  appName: 'Cert Garden Monitor',
  skipToContent: 'Skip to content',

  nav: {
    label: 'Main menu',
    garden: 'Garden',
    list: 'List',
    domains: 'My domains',
    radar: 'Radar',
    radarTitle: 'Garden radar',
    radarUnreviewed: (n: number) => (n === 1 ? '1 sprout not reviewed' : `${n} sprouts not reviewed`),
    guide: 'Guide',
    collapse: 'Collapse menu',
    expand: 'Expand menu',
    open: 'Open menu',
    close: 'Close menu',
  },

  topBar: {
    lastCheck: 'Last check:',
    never: 'not yet',
    checking: 'Checking…',
    checkNow: 'Check now',
  },

  theme: {
    toDark: 'Switch to dark mode',
    toLight: 'Switch to light mode',
  },

  language: {
    label: 'Language',
    es: 'Español',
    en: 'English',
  },

  status: {
    HEALTHY: 'Healthy',
    WILTING: 'Wilting',
    DRY: 'Dry',
    ROTTEN: 'Rotten',
    ERROR: 'Error',
  },

  statusDescription: {
    HEALTHY: 'More than 30 days until it expires.',
    WILTING: 'Expires in 8 to 30 days.',
    DRY: 'Expires in 7 days or less.',
    ROTTEN: 'The certificate has expired.',
    ERROR: 'The certificate could not be read.',
  },

  errors: {
    timeout: 'Connection timed out',
    dns_error: 'The domain does not exist or does not resolve in DNS',
    connection_refused: 'The server refused the connection',
    connection_error: 'Could not connect to the server',
    tls_error: 'The secure connection (TLS) failed',
    address_not_allowed: 'Address not allowed',
    no_certificate: 'The server did not send a certificate',
    internal_error: 'Unexpected error while checking the domain',
  },

  errorsShort: {
    timeout: 'Timeout',
    dns_error: 'DNS',
    connection_refused: 'Refused',
    connection_error: 'No connection',
    tls_error: 'TLS',
    address_not_allowed: 'IP not allowed',
    no_certificate: 'No certificate',
    internal_error: 'Internal',
  },

  issues: {
    expired: 'Expired',
    not_yet_valid: 'Not valid yet',
    self_signed: 'Self-signed',
    hostname_mismatch: 'Does not match the domain',
    untrusted: 'Unknown issuer',
  },

  days: (n: number) => (n === 1 ? '1 day' : `${n} days`),
  expiredAgo: (n: number) => (n === 0 ? 'Expired today' : n === 1 ? 'Expired 1 day ago' : `Expired ${n} days ago`),

  garden: {
    label: 'Certificate garden',
    loading: 'Checking…',
    seeDetail: 'See details',
    expiresIn: 'Expires in',
    expiredCaption: 'Expired',
    expiredTodayCaption: 'Expired',
    today: 'today',
    expiredDaysValue: (n: number) => (n === 1 ? '1 day ago' : `${n} days ago`),
    errorCaption: 'Error',
    noValue: '—',
    legend: 'Legend',
    exampleNotice: 'You are looking at an example list.',
    exampleCta: 'Add your own domains',
    exampleSuffix: 'to grow your garden, or',
    guideCta: 'see the guide with every state',
  },

  guide: {
    intro:
      'Each domain is a plant. How it looks depends on how many days are left before its HTTPS certificate expires. This guide shows every possible state.',
    statesTitle: 'Plant states',
    advice: {
      HEALTHY: 'Nothing to do.',
      WILTING: 'Renew the certificate soon.',
      DRY: 'Renew the certificate as soon as possible: it is about to expire.',
      ROTTEN: 'Browsers already show a warning to visitors. Renew it right away.',
      ERROR: 'Check that the domain is spelled correctly and that the site works over HTTPS.',
    },
    sampleTitle: 'Sample garden',
    sampleNote: 'Example with simulated data: this is what a garden with plants in every state looks like.',
    sampleBadge: 'Example',
  },

  detail: {
    close: 'Close details',
    issuer: 'Issuer',
    commonName: 'Common name (CN)',
    validFrom: 'Valid from',
    validTo: 'Valid until',
    san: 'Alternative names (SAN)',
    issues: 'Problems',
    reason: 'Reason',
    lastCheck: 'Last check',
    cached: '(saved result from the last hour)',
  },

  table: {
    domain: 'Domain',
    issuer: 'Issuer',
    expires: 'Expires',
    days: 'Days left',
    status: 'Status',
  },

  domains: {
    addLabel: 'Add domain',
    placeholder: 'example.com, https://github.com/user, other.com:8443',
    hint: (count: number, max: number) =>
      `You can paste several, separated by commas, spaces or line breaks. You have ${count} of ${max}.`,
    add: 'Add',
    empty: 'Type at least one domain.',
    summaryAdded: (n: number) =>
      n === 0 ? 'No domains were added.' : n === 1 ? '1 domain was added.' : `${n} domains were added.`,
    summaryOmitted: (n: number) => (n === 1 ? '1 was skipped.' : `${n} were skipped.`),
    groupDuplicates: (n: number) => `Duplicates (${n})`,
    groupInvalid: (n: number) => `Not valid (${n})`,
    groupOverLimit: (n: number) => `No room in My list (${n})`,
    overLimitError: (n: number, max: number) =>
      n === 1
        ? `1 domain was not added because My list reached the limit of ${max}.`
        : `${n} domains were not added because My list reached the limit of ${max}.`,
    fullInfo: (count: number, max: number) =>
      `My list is full (${count} of ${max}). To add or import domains, remove one from the list.`,
    previewTitle: (name: string) => `Preview of ${name}`,
    previewWillAdd: (n: number) => (n === 1 ? '1 domain will be added.' : `${n} domains will be added.`),
    importConfirm: (n: number) => (n === 1 ? 'Import 1 domain' : `Import ${n} domains`),
    cancel: 'Cancel',
    previewNothing: 'This file has no domains to add.',
    previewEmpty: 'The file is empty.',
    myList: 'My list',
    noDomains: 'You have not added any domains yet.',
    remove: 'Remove',
    removeLabel: (d: string) => `Remove ${d}`,
    exampleIntro: (list: string) =>
      `Your list is empty, so the garden shows an example list (${list}). Add your own domains to get started.`,
    importTitle: 'Import',
    import: 'Import .txt file',
    importHint:
      'Accepts a text file (.txt) with one domain per line. Commas or spaces also work. It is the same format that "Export list (.txt)" downloads.',
    wrongFileType: (name: string) =>
      `"${name}" is not a .txt file. Only text files (.txt) with one domain per line are accepted.`,
    fileTooLarge: 'The file is too large.',
    exportTitle: 'Export',
    exportList: 'Export list (.txt)',
  },

  report: {
    csv: 'CSV report',
    pdf: 'PDF report',
    title: 'Certificate report',
    generatedAt: 'Generated on',
    fileName: 'certificate-report',
    columns: {
      domain: 'Domain',
      status: 'Status',
      days: 'Days left',
      validFrom: 'Valid from',
      validTo: 'Valid until',
      issuer: 'Issuer',
      issues: 'Problems',
      lastCheck: 'Last check',
    },
    pending: 'Not checked yet',
  },

  api: {
    unreachable: 'Could not reach the API.',
    failed: (status: number) => `The API returned an error (${status}).`,
    invalidJson: 'The request body is not valid JSON.',
    tooLarge: 'The request is too large.',
    mustBeList: 'Send an object with a "domains" list.',
    empty: 'The domain list is empty.',
    tooMany: (max: number) => `No more than ${max} domains can be checked per request.`,
    invalidDomain: (d: string) => `Invalid domain: ${d}`,
  },
  radar: {
    responsible: 'Findings are automatic and may be false positives. Do not visit suspicious domains.',
    demoNotice:
      'No Certificate Transparency source is configured, so the radar replays recorded certificates. To see real ones, start the server with the CT_SOURCE_URL variable (see the README).',
    intro: {
      title: 'What the radar shows',
      body: 'Every time an authority issues an HTTPS certificate, it publishes it in a public log called Certificate Transparency. The radar shows those certificates as they are published.',
      colorsTitle: 'What each color means:',
      seed: 'grey: a normal certificate.',
      weed: 'amber, with a solid border: a domain that looks like one of your brands.',
      sprout: 'light blue, with a dotted border: a new certificate for one of your domains.',
      guide: 'Open the guide',
      close: 'Got it',
    },
    status: {
      label: 'Connection status',
      connecting: 'Connecting…',
      live: 'Live',
      reconnecting: 'Reconnecting',
      demo: 'Greenhouse (demo mode)',
      failed: 'The radar could not be opened. Reload the page to try again.',
      lastLive: (time: string) => `Last real certificate: ${time}`,
    },
    lostFindings: 'The connection is back. Findings from the time without connection cannot be recovered.',
    dismiss: 'Close notice',
    counters: {
      label: 'Counters',
      last60s: 'in the last 60 s',
      total: 'since you opened the radar',
      weeds: 'detected for you',
      sprouts: 'detected for you',
      discarded: 'Certificates discarded for invalid format:',
    },
    terms: {
      seeds: 'Seeds',
      weeds: 'Look-alike weeds',
      sprouts: 'Sprouts on your plot',
      seed: 'Seed',
      weed: 'Look-alike weed',
      sprout: 'Sprout on your plot',
      greenhouse: 'Greenhouse',
      seedHelp: 'Seed: a TLS certificate just published in the Certificate Transparency logs.',
      weedHelp: 'Look-alike weed: a domain that looks like a brand on your list.',
      sproutHelp: 'Sprout on your plot: a new certificate for one of your domains.',
      greenhouseHelp: 'Greenhouse: demo mode. The radar replays recorded certificates instead of real ones.',
    },
    feed: {
      label: 'Certificate feed',
      pause: 'Pause',
      resume: 'Resume',
      paused: 'Feed paused',
      empty: 'Waiting for the first certificates…',
      more: (n: number) => `+${n}`,
      moreLabel: (n: number) => `and ${n} more domains`,
      issuer: 'Issuer:',
      keyboardHint: 'Use the up and down arrows to move through the rows.',
    },
    finding: {
      looksLike: (brand: string) => `Looks like ${brand}`,
      announceWeed: (domain: string, brand: string) => `New look-alike weed: ${domain}, looks like ${brand}`,
      announceSprout: (domain: string) => `New sprout on your plot: ${domain}`,
      forDomain: (watched: string) => `on ${watched}`,
    },
    toast: {
      label: 'New sprouts',
      issuer: 'Issuer:',
      grouped: (n: number) => `${n} new sprouts on your plot`,
      close: 'Close notification',
    },
    history: {
      title: 'Recent sprouts',
      hint: 'The last 50 are kept in this browser, even if you close the app.',
      empty: 'No sprouts on your plot yet. They show up here when someone issues a certificate for one of your domains.',
      unreviewed: 'Not reviewed',
      expectedBadge: 'Expected',
      markExpected: 'Expected',
      markExpectedLabel: (domain: string) => `Mark ${domain} as expected`,
      markAll: 'Mark all as reviewed',
      issuer: 'Issuer:',
    },
    filters: {
      label: 'Filters',
      onlyFindings: 'Findings only',
      issuer: 'Issuer',
      issuerSelected: (n: number) => `Issuer (${n})`,
      noIssuers: 'No certificate has arrived yet.',
      active: (n: number) => (n === 1 ? '1 active filter' : `${n} active filters`),
      clear: 'Clear filters',
      noMatches: 'No certificate in the feed matches the filters.',
    },
  },
};
