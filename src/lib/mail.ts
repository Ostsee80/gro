import { site } from '../data/site';

/**
 * E-Mail-Adresse gegen automatisches Einsammeln (Spam-Roboter) schützen.
 * Im HTML steht die Adresse nur rückwärts in Datenattributen; ein kleines Skript in Base.astro setzt
 * daraus den mailto-Link zusammen. Ohne JavaScript bleibt der lesbare Text „name [at] domain [dot] tld“
 * und der Link führt zum Kontaktformular. Das Impressum zeigt die Adresse bewusst im Klartext.
 */
const rev = (s: string) => [...s].reverse().join('');
const [user, domain] = site.email.split('@');

export const mailAttrs = { 'data-mail': '', 'data-u': rev(user), 'data-d': rev(domain) };
export const mailFallback = `${user} [at] ${domain.replace(/\./g, ' [dot] ')}`;
