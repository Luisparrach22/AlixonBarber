import { env } from './env';

export function whatsappUrl(number = env.VITE_WHATSAPP_NUMBER): string {
  return `https://wa.me/${number}`;
}
