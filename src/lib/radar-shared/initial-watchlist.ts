import type { WatchlistEntry } from '@/types/radar';

/**
 * Lista de vigilancia inicial (cert-radar, Requirements 6.1 y 7.4), con los Dominios oficiales de la
 * tabla del diseño. Todos están "por verificar": la tarea 9 los confirma con RDAP y con un documento
 * oficial de cada empresa, y quita los que no se confirmen.
 */
export const INITIAL_WATCHLIST: readonly WatchlistEntry[] = [
  { brand: 'paypal', officials: ['paypal.com', 'paypal.me', 'paypalobjects.com', 'paypal-community.com'] },
  { brand: 'apple', officials: ['apple.com', 'apple.co', 'apple.news', 'applemusic.com', 'apple-cloudkit.com', 'apple-dns.net'] },
  { brand: 'microsoft', officials: ['microsoft.com', 'microsoftonline.com', 'microsoft365.com', 'microsoftstore.com'] },
  {
    brand: 'google',
    officials: [
      'google.com',
      'google.com.pa',
      'google.com.mx',
      'google.es',
      'google.co.uk',
      'googleapis.com',
      'googleusercontent.com',
      'googlevideo.com',
      'google-analytics.com',
      'googletagmanager.com',
      'googlesyndication.com',
      'googleadservices.com',
    ],
  },
  {
    brand: 'amazon',
    officials: [
      'amazon.com',
      'amazon.com.mx',
      'amazon.es',
      'amazon.co.uk',
      'amazon.de',
      'amazon.co.jp',
      'amazonaws.com',
      'amazon.dev',
      'amazontrust.com',
      'amazon-adsystem.com',
    ],
  },
  { brand: 'netflix', officials: ['netflix.com', 'netflix.net'] },
  { brand: 'facebook', officials: ['facebook.com', 'facebook.net', 'facebookmail.com'] },
  { brand: 'instagram', officials: ['instagram.com', 'cdninstagram.com'] },
  { brand: 'whatsapp', officials: ['whatsapp.com', 'whatsapp.net'] },
];
