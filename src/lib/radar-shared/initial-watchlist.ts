import type { WatchlistEntry } from '@/types/radar';

/**
 * Lista de vigilancia inicial (cert-radar, Requirements 6.1 y 7.4).
 *
 * Los Dominios oficiales se verificaron el 2026-12-13 (tarea 9) con dos fuentes: RDAP y un documento
 * oficial de la empresa que menciona el dominio. La tabla completa, con las fuentes y los 17 dominios
 * que se quitaron por no poder confirmarlos, está en la sección "Dominios oficiales" del diseño.
 */
export const INITIAL_WATCHLIST: readonly WatchlistEntry[] = [
  { brand: 'paypal', officials: ['paypal.com', 'paypalobjects.com'] },
  { brand: 'apple', officials: ['apple.com', 'apple.news', 'apple-cloudkit.com', 'apple-dns.net'] },
  { brand: 'microsoft', officials: ['microsoft.com', 'microsoftonline.com', 'microsoft365.com', 'microsoftstore.com'] },
  {
    brand: 'google',
    officials: [
      'google.com',
      'google.co.uk',
      'googleapis.com',
      'googleusercontent.com',
      'google-analytics.com',
      'googletagmanager.com',
      'googlesyndication.com',
      'googleadservices.com',
    ],
  },
  { brand: 'amazon', officials: ['amazon.com', 'amazon.co.uk', 'amazonaws.com', 'amazontrust.com', 'amazon-adsystem.com'] },
  { brand: 'netflix', officials: ['netflix.com'] },
  { brand: 'facebook', officials: ['facebook.com'] },
  { brand: 'instagram', officials: ['instagram.com', 'cdninstagram.com'] },
  { brand: 'whatsapp', officials: ['whatsapp.com'] },
];
